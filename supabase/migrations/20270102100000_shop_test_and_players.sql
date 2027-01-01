begin;

-- Deliberately empty. Only a trusted operator can enable a specific account.
create table fraktum_social_private.cosmetic_testers (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table fraktum_social_private.tcg_players (
  user_id uuid primary key references auth.users(id) on delete cascade,
  registered_at timestamptz not null default now(),
  searchable boolean not null default true,
  last_search timestamptz
);
alter table fraktum_social_private.cosmetic_testers enable row level security;
alter table fraktum_social_private.tcg_players enable row level security;
revoke all on fraktum_social_private.cosmetic_testers, fraktum_social_private.tcg_players
  from public, anon, authenticated;
grant select,insert,delete on fraktum_social_private.cosmetic_testers to service_role;
grant select,update(searchable) on fraktum_social_private.tcg_players to service_role;

-- Profiles are shared by the launcher. Backfill only evidence of TCG activity.
insert into fraktum_social_private.tcg_players(user_id)
select id from public.profiles where id in (
  select user_id from fraktum_social_private.presence
  union select user_id from public.fraktum_profile_cosmetics
  union select user_id from public.fraktum_profile_frames
  union select user_id from fraktum_social_private.entitlements
  union select player_a from fraktum_social_private.verified_duels
  union select player_b from fraktum_social_private.verified_duels
  union select player_a_user_id from public.online_match_rooms
  union select player_b_user_id from public.online_match_rooms
) on conflict do nothing;
do $$
begin
  if to_regclass('fraktum_econ.accounts') is not null then
    insert into fraktum_social_private.tcg_players(user_id)
      select a.user_id from fraktum_econ.accounts a join public.profiles p on p.id=a.user_id
      on conflict do nothing;
  end if;
  if to_regclass('fraktum_econ.card_instances') is not null then
    insert into fraktum_social_private.tcg_players(user_id)
      select distinct c.owner_id from fraktum_econ.card_instances c join public.profiles p on p.id=c.owner_id
      on conflict do nothing;
  end if;
end $$;

create or replace function fraktum_social_private.duel_ranking()
returns table(player uuid,wins int,losses int,games int,place bigint)
language sql stable set search_path = '' as $$
  with participation as (
    select player_a id,outcome='a' won,outcome='b' lost from fraktum_social_private.verified_duels
    union all
    select player_b id,outcome='b' won,outcome='a' lost from fraktum_social_private.verified_duels
  ), counts as (
    select t.user_id, count(*) filter (where j.won)::int w, count(*) filter (where j.lost)::int l,
           count(j.id)::int g
    from fraktum_social_private.tcg_players t join public.profiles p on p.id=t.user_id
    left join participation j on j.id=t.user_id group by t.user_id
  )
  select user_id,w,l,g,row_number() over(order by w desc,user_id) from counts
$$;

-- The server owns the price, the recipient and the current window.
create or replace function public.fraktum_test_buy_cosmetic(p_item_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  item fraktum_social_private.catalog;
  shop jsonb;
  changed int;
begin
  if me is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' or not exists (
    select 1 from fraktum_social_private.cosmetic_testers where user_id=me
  ) then raise insufficient_privilege using message='TEST_PURCHASE_DISABLED'; end if;
  shop := fraktum_social_private.read_shop(statement_timestamp());
  select * into item from fraktum_social_private.catalog
    where id=p_item_id and for_sale and not is_free
      and available_from <= (shop->>'starts_at')::timestamptz for share;
  if not found or not exists (
    select 1 from jsonb_array_elements(shop->'offers') offer
    where offer->>'id'=item.id and offer->>'kind'=item.kind
      and offer->'price_kop'=to_jsonb(item.price_kop)
  ) then raise invalid_parameter_value using message='OFFER_UNAVAILABLE'; end if;
  if item.kind='frame' and item.id ~ '^pixel-frame-(0[2-9]|1[0-6])$' then
    insert into public.fraktum_profile_frames(user_id,frame_id) values(me,item.id) on conflict do nothing;
  elsif (item.kind='avatar' and item.id ~ '^pixel-avatar-(0[1-9]|1[0-5])$')
      or (item.kind='back' and item.id in ('black-sun','crimson-dragon','curse-of-the-abyss','energy-core',
        'eternal-frost','fracture-of-creation','heart-of-the-volcano','pharaohs-seal','royal-relic','tree-of-eternity')) then
    insert into fraktum_social_private.entitlements(user_id,item_id) values(me,item.id) on conflict do nothing;
  else raise invalid_parameter_value using message='OFFER_UNAVAILABLE';
  end if;
  get diagnostics changed = row_count;
  return jsonb_build_object('user_id',me,'id',item.id,'kind',item.kind,'price_kop',item.price_kop,'granted',changed=1);
end $$;
revoke all on function public.fraktum_test_buy_cosmetic(text) from public,anon,authenticated;
grant execute on function public.fraktum_test_buy_cosmetic(text) to authenticated;
notify pgrst, 'reload schema';
commit;
