-- Requires the reviewed server economy from PR #48. Does not enable issuance or import saves.
begin;

create table fraktum_econ.player_listings (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references fraktum_econ.card_instances(id),
  seller uuid not null references fraktum_econ.accounts(user_id),
  buyer uuid references fraktum_econ.accounts(user_id),
  price integer not null check (price between 1 and 100000000),
  status text not null default 'active' check (status in ('active','sold','cancelled')),
  created_at timestamptz not null default now(),
  check ((status = 'sold') = (buyer is not null)),
  check (buyer is distinct from seller)
);
create unique index player_listing_active_card on fraktum_econ.player_listings(card_id) where status = 'active';

create table fraktum_econ.trade_visibility (
  user_id uuid primary key references fraktum_econ.accounts(user_id)
);

create table fraktum_econ.trade_offers (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references fraktum_econ.accounts(user_id),
  recipient uuid not null references fraktum_econ.accounts(user_id),
  offered_card uuid not null references fraktum_econ.card_instances(id),
  wanted_card uuid not null references fraktum_econ.card_instances(id),
  status text not null default 'pending' check (status in ('pending','accepted','rejected','cancelled','unavailable')),
  created_at timestamptz not null default now(),
  check (sender <> recipient and offered_card <> wanted_card)
);
create unique index trade_offer_pending on fraktum_econ.trade_offers(sender,recipient,offered_card,wanted_card) where status = 'pending';
create index trade_offer_by_recipient on fraktum_econ.trade_offers(recipient,created_at desc);
create index trade_offer_by_sender on fraktum_econ.trade_offers(sender,created_at desc);

alter table fraktum_econ.player_listings enable row level security;
alter table fraktum_econ.trade_visibility enable row level security;
alter table fraktum_econ.trade_offers enable row level security;
revoke all on fraktum_econ.player_listings, fraktum_econ.trade_visibility, fraktum_econ.trade_offers from public, anon, authenticated;

create function fraktum_econ.trade_collection(p_owner uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'base_id', c.base_id,
    'title', d.title, 'serial', c.serial_label, 'foil', c.foil) order by d.title,c.serial), '[]'::jsonb)
  from fraktum_econ.card_instances c join fraktum_econ.catalog d on d.id = c.base_id
  where c.owner_id = p_owner and not exists (
    select 1 from fraktum_econ.player_listings l where l.card_id = c.id and l.status = 'active'
  );
$$;

create function public.fraktum_player_trading(p_action text, p_id uuid default null,
  p_peer uuid default null, p_card uuid default null, p_wanted uuid default null,
  p_price integer default null, p_expected_user uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  partner uuid;
  listing fraktum_econ.player_listings;
  offer fraktum_econ.trade_offers;
  fee integer;
  balance bigint;
begin
  if actor is null or p_expected_user is distinct from actor then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;
  perform fraktum_econ.require_enabled();
  select a.premium into balance from fraktum_econ.accounts a where a.user_id = actor;
  if not found then raise exception 'PLAYER_ACCOUNT_NOT_READY'; end if;

  case p_action
  when 'market' then
    return jsonb_build_object('premium', balance, 'cards', fraktum_econ.trade_collection(actor), 'listings', (
      select coalesce(jsonb_agg(to_jsonb(row)), '[]'::jsonb) from (
        select l.id, l.seller, coalesce(nullif(p.display_name,''), nullif(p.username,''), 'Игрок') as nickname,
          l.price, c.base_id, d.title, c.serial_label as serial, c.foil
        from fraktum_econ.player_listings l join fraktum_econ.card_instances c on c.id=l.card_id and c.owner_id=l.seller
        join fraktum_econ.catalog d on c.base_id=d.id left join public.profiles p on p.id=l.seller
        where l.status='active' order by (l.seller=actor) desc,l.created_at desc,l.id limit 200
      ) row
    ));
  when 'mail' then
    return jsonb_build_object('visible', exists(select 1 from fraktum_econ.trade_visibility where user_id=actor), 'offers', (
      select coalesce(jsonb_agg(to_jsonb(row)), '[]'::jsonb) from (
        select t.id,t.sender,t.recipient,t.status,
          coalesce(nullif(s.display_name,''),nullif(s.username,''),'Игрок') as sender_name,
          coalesce(nullif(r.display_name,''),nullif(r.username,''),'Игрок') as recipient_name,
          a.serial_label as offered_serial,b.serial_label as wanted_serial, ad.title as offered_title,bd.title as wanted_title
        from fraktum_econ.trade_offers t join fraktum_econ.card_instances a on a.id=t.offered_card
        join fraktum_econ.card_instances b on b.id=t.wanted_card join fraktum_econ.catalog ad on ad.id=a.base_id
        join fraktum_econ.catalog bd on bd.id=b.base_id left join public.profiles s on s.id=t.sender
        left join public.profiles r on r.id=t.recipient where actor in(t.sender,t.recipient)
        order by (t.status='pending') desc, t.created_at desc,t.id limit 100
      ) row
    ));
  when 'peer' then
    if p_peer is null or actor=p_peer then raise exception 'INVALID_TRADE_PLAYER'; end if;
    if not exists(select 1 from fraktum_econ.trade_visibility where user_id=p_peer) then
      raise exception 'TRADE_COLLECTION_PRIVATE';
    end if;
    return jsonb_build_object('mine',fraktum_econ.trade_collection(actor),'peer',fraktum_econ.trade_collection(p_peer));
  when 'share', 'hide', 'list' then
    partner := actor;
  when 'buy', 'cancel_listing' then
    select l.seller into partner from fraktum_econ.player_listings l where l.id=p_id;
  when 'offer' then
    partner := p_peer;
    if actor = partner then raise exception 'INVALID_TRADE_PLAYER'; end if;
  when 'accept', 'reject', 'cancel_offer' then
    select case when t.sender=actor then t.recipient else t.sender end into partner
    from fraktum_econ.trade_offers t where t.id=p_id and actor in(t.sender,t.recipient);
  else raise exception 'INVALID_TRADE_ACTION';
  end case;

  if partner is null then raise exception 'PLAYER_OFFER_NOT_FOUND'; end if;
  -- Other economy writers already lock the account. All transfers lock the same accounts in UUID order.
  perform a.user_id from fraktum_econ.accounts a where a.user_id in (actor,partner) order by a.user_id for update;
  if not exists(select 1 from fraktum_econ.accounts where user_id=partner) then raise exception 'PLAYER_ACCOUNT_NOT_READY'; end if;

  if p_action = 'share' then
    insert into fraktum_econ.trade_visibility values (actor) on conflict do nothing;
  elsif p_action = 'hide' then
    delete from fraktum_econ.trade_visibility where user_id=actor;
  elsif p_action = 'list' then
    if not exists(select 1 from fraktum_econ.card_instances where id=p_card and owner_id=actor) then
      raise exception 'CARD_NOT_AVAILABLE';
    end if;
    insert into fraktum_econ.player_listings(card_id,seller,price) values (p_card,actor,p_price);
  elsif p_action in ('buy','cancel_listing') then
    select * into strict listing from fraktum_econ.player_listings where id=p_id;
    if p_action = 'cancel_listing' then
      if listing.seller <> actor then raise exception 'NOT_LISTING_OWNER'; end if;
      update fraktum_econ.player_listings set status='cancelled' where id=p_id and status='active';
    else
      if listing.status='sold' and listing.buyer=actor then return jsonb_build_object('ok',true); end if;
      if listing.status <> 'active' or listing.seller=actor or p_price is distinct from listing.price then
        raise exception 'LISTING_NOT_AVAILABLE';
      end if;
      fee := (listing.price+19)/20;
      update fraktum_econ.accounts set premium=premium-listing.price,revision=revision+1
      where user_id=actor and premium >= listing.price;
      if not found then raise exception 'INSUFFICIENT_PREMIUM'; end if;
      update fraktum_econ.card_instances set owner_id=actor where id=listing.card_id and owner_id=listing.seller;
      if not found then raise exception 'CARD_NOT_AVAILABLE'; end if;
      update fraktum_econ.accounts set premium=premium+listing.price-fee,revision=revision+1 where user_id=listing.seller;
      update fraktum_econ.player_listings set status='sold',buyer=actor where id=p_id;
      insert into fraktum_econ.ledger(owner_id,operation,reason,operation_key,resource_delta,subject,receipt) values
        (actor,'market_buy','player listing','market:buy:'||p_id,jsonb_build_object('premium',-listing.price),listing.card_id::text,'{}'),
        (listing.seller,'market_sell','player listing','market:sell:'||p_id,jsonb_build_object('premium',listing.price-fee),listing.card_id::text,jsonb_build_object('fee',fee));
    end if;
  else
    if p_action = 'offer' then
      if not exists(select 1 from fraktum_econ.trade_visibility where user_id=partner) then raise exception 'TRADE_COLLECTION_PRIVATE'; end if;
      offer.sender := actor; offer.recipient := partner; offer.offered_card := p_card; offer.wanted_card := p_wanted;
    else
      select * into strict offer from fraktum_econ.trade_offers where id=p_id;
      if (p_action='cancel_offer' and offer.sender <> actor)
        or (p_action <> 'cancel_offer' and offer.recipient <> actor) then raise exception 'NOT_TRADE_PARTICIPANT'; end if;
      if offer.status <> 'pending' then return jsonb_build_object('ok',true,'status',offer.status); end if;
      if p_action in ('reject','cancel_offer') then
        update fraktum_econ.trade_offers set status=case when p_action='reject' then 'rejected' else 'cancelled' end where id=p_id;
        return jsonb_build_object('ok',true);
      end if;
    end if;
    if (select count(*) from fraktum_econ.card_instances c where
        ((c.id=offer.offered_card and c.owner_id=offer.sender) or (c.id=offer.wanted_card and c.owner_id=offer.recipient))
        and not exists(select 1 from fraktum_econ.player_listings l where l.card_id=c.id and l.status='active')) <> 2 then
      if p_action='offer' then raise exception 'CARD_NOT_AVAILABLE'; end if;
      update fraktum_econ.trade_offers set status='unavailable' where id=p_id;
      return jsonb_build_object('ok',false,'status','unavailable');
    end if;
    if p_action='offer' then
      insert into fraktum_econ.trade_offers(sender,recipient,offered_card,wanted_card)
      values(offer.sender,offer.recipient,offer.offered_card,offer.wanted_card) on conflict do nothing;
    else
      update fraktum_econ.card_instances set owner_id=case when id=offer.offered_card then offer.recipient else offer.sender end
      where id in (offer.offered_card,offer.wanted_card);
      update fraktum_econ.accounts set revision=revision+1 where user_id in (actor,partner);
      update fraktum_econ.trade_offers set status='accepted' where id=p_id;
      insert into fraktum_econ.ledger(owner_id,operation,reason,operation_key,resource_delta,subject,receipt) values
        (offer.sender,'trade','player exchange','trade:'||p_id,'{}',offer.offered_card::text,jsonb_build_object('received',offer.wanted_card)),
        (offer.recipient,'trade','player exchange','trade:'||p_id,'{}',offer.wanted_card::text,jsonb_build_object('received',offer.offered_card));
    end if;
  end if;
  return jsonb_build_object('ok',true);
end;
$$;

revoke all on function public.fraktum_player_trading(text,uuid,uuid,uuid,uuid,integer,uuid) from public, anon, authenticated;
grant execute on function public.fraktum_player_trading(text,uuid,uuid,uuid,uuid,integer,uuid) to authenticated;
commit;
