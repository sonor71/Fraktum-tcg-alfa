begin;
create schema fraktum_social_private;
revoke all on schema fraktum_social_private from public, anon, authenticated;
grant usage on schema fraktum_social_private to anon, authenticated, service_role;

create table fraktum_social_private.catalog (
  id text primary key,
  kind text not null check (kind in ('avatar','frame','back')),
  label text not null,
  for_sale boolean not null default true,
  is_free boolean generated always as (id in ('launcher-avatar','default-back','pixel-frame-01')) stored,
  price_kop integer generated always as (
    case when id in ('launcher-avatar','default-back','pixel-frame-01') then 0 when kind = 'back' then 10000 else 5000 end
  ) stored,
  available_from timestamptz not null default '-infinity'
);
insert into fraktum_social_private.catalog(id,kind,label,for_sale) values
  ('launcher-avatar','avatar','Аватар лаунчера',false),
  ('default-back','back','Стандартная рубашка',false),
  ('black-sun','back','Чёрное солнце',true),
  ('crimson-dragon','back','Багровый дракон',true),
  ('curse-of-the-abyss','back','Проклятие Бездны',true),
  ('energy-core','back','Энергетическое ядро',true),
  ('eternal-frost','back','Вечный мороз',true),
  ('fracture-of-creation','back','Разлом мироздания',true),
  ('heart-of-the-volcano','back','Сердце вулкана',true),
  ('pharaohs-seal','back','Печать фараона',true),
  ('royal-relic','back','Королевская реликвия',true),
  ('tree-of-eternity','back','Древо вечности',true);
insert into fraktum_social_private.catalog(id,kind,label,for_sale)
select 'pixel-avatar-'||lpad(i::text,2,'0'), 'avatar', 'Аватар '||lpad(i::text,2,'0'), true
from generate_series(1,15) i
union all
select 'pixel-frame-'||lpad(i::text,2,'0'), 'frame', 'Рамка '||lpad(i::text,2,'0'), i>1
from generate_series(1,16) i;

create table fraktum_social_private.shop_schedule (
  singleton boolean primary key default true check(singleton),
  refresh_hour integer not null default 0 check(refresh_hour between 0 and 23),
  timezone_name text not null default 'Europe/Moscow'
);
insert into fraktum_social_private.shop_schedule default values;
create table fraktum_social_private.shop_windows (
  starts_at timestamptz primary key,
  ends_at timestamptz not null check(ends_at>starts_at),
  offers jsonb not null
);
create table fraktum_social_private.entitlements (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id text not null references fraktum_social_private.catalog(id) check(item_id !~ '^pixel-frame-'),
  granted_at timestamptz not null default now(),
  primary key(user_id,item_id)
);
alter table public.fraktum_profile_cosmetics
  add column avatar_id text,
  add column back_id text,
  add column public_bio text not null default '' check(char_length(public_bio)<=140),
  add foreign key (user_id,avatar_id) references fraktum_social_private.entitlements(user_id,item_id),
  add foreign key (user_id,back_id) references fraktum_social_private.entitlements(user_id,item_id);

create table fraktum_social_private.presence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  seen_at timestamptz not null
);
create table fraktum_social_private.showcase (
  user_id uuid not null references auth.users(id) on delete cascade,
  slot integer not null check(slot between 1 and 3),
  card_id uuid not null,
  primary key(user_id,slot),
  unique(user_id,card_id)
);
create table fraktum_social_private.verified_duels (
  -- Preserve the receipt after normal cleanup of transient duel rooms.
  room_id uuid primary key,
  player_a uuid not null references auth.users(id) on delete cascade,
  player_b uuid not null references auth.users(id) on delete cascade,
  outcome text not null check(outcome in ('a','b','draw')),
  verification_ref text not null unique check(char_length(btrim(verification_ref)) between 1 and 160),
  verified_at timestamptz not null default now(),
  check(player_a<>player_b)
);
alter table fraktum_social_private.catalog enable row level security;
alter table fraktum_social_private.shop_schedule enable row level security;
alter table fraktum_social_private.shop_windows enable row level security;
alter table fraktum_social_private.entitlements enable row level security;
alter table fraktum_social_private.presence enable row level security;
alter table fraktum_social_private.showcase enable row level security;
alter table fraktum_social_private.verified_duels enable row level security;
revoke all on all tables in schema fraktum_social_private from public, anon, authenticated;
grant select,insert,delete on fraktum_social_private.entitlements to service_role;
grant select,update on fraktum_social_private.shop_schedule to service_role;

-- The launcher reads these named columns and gets its own email from its Auth session.
revoke select on public.profiles from public,anon,authenticated;
revoke select(email) on public.profiles from public,anon,authenticated;
grant select(id,display_name,avatar_url,username,created_at,last_seen,updated_at) on public.profiles to authenticated;

create function fraktum_social_private.read_shop(moment timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  config fraktum_social_private.shop_schedule;
  window_row fraktum_social_private.shop_windows;
  day_local date;
  start_at timestamptz;
  end_at timestamptz;
  product_list jsonb;
begin
  -- Keep an already-issued window even when operations change the configured hour.
  select w.* into window_row from fraktum_social_private.shop_windows w
    where moment>=w.starts_at and moment<w.ends_at order by w.starts_at desc limit 1;
  if not found then
    select s.* into strict config from fraktum_social_private.shop_schedule s where singleton for share;
    day_local := ((moment at time zone config.timezone_name) - make_interval(hours=>config.refresh_hour))::date;
    start_at := (day_local::timestamp + make_interval(hours=>config.refresh_hour)) at time zone config.timezone_name;
    end_at := ((day_local+1)::timestamp + make_interval(hours=>config.refresh_hour)) at time zone config.timezone_name;
    -- A schedule change must not overlap any offer already issued under the old schedule.
    start_at := greatest(start_at,(select max(w.ends_at) from fraktum_social_private.shop_windows w where w.ends_at<=moment));
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'price_kop',price_kop,'label',label)
        order by kind, slot),'[]'::jsonb) into product_list
      from (
        select c.*, mod(row_number() over(partition by kind order by id)-1 - (day_local - date '2000-01-01')
          + 10000000::bigint*count(*) over(partition by kind),count(*) over(partition by kind)) as slot
        from fraktum_social_private.catalog c where for_sale and available_from<=start_at
      ) chosen where slot < 2;
    insert into fraktum_social_private.shop_windows(starts_at,ends_at,offers)
      values(start_at,end_at,product_list) on conflict(starts_at) do nothing;
    select w.* into strict window_row from fraktum_social_private.shop_windows w where w.starts_at=start_at;
  end if;
  return jsonb_build_object('server_now',moment,'starts_at',window_row.starts_at,'ends_at',window_row.ends_at,'offers',window_row.offers,
    'catalog',(select jsonb_agg(to_jsonb(c)-'available_from' order by c.kind,c.id) from fraktum_social_private.catalog c));
end $$;
create function fraktum_social_private.daily_shop() returns jsonb
language sql security definer set search_path = '' as $$ select fraktum_social_private.read_shop(statement_timestamp()) $$;
create function public.fraktum_daily_shop() returns jsonb
language sql set search_path = '' as $$ select fraktum_social_private.daily_shop() $$;

create function fraktum_social_private.public_faces(p_ids uuid[]) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'nickname',coalesce(nullif(btrim(p.display_name),''),nullif(btrim(p.username),''),'Игрок'),
    'avatar_url',p.avatar_url,'rank_id',coalesce(c.rank_id,'player'),
    'avatar_id',c.avatar_id,'frame_id',c.frame_id,'back_id',c.back_id)),'[]'::jsonb)
  from public.profiles p left join public.fraktum_profile_cosmetics c on c.user_id=p.id
  where p.id=any(p_ids)
$$;

create function fraktum_social_private.people_state(p_me uuid) returns jsonb
language sql stable set search_path = '' as $$
  with links as (
    select f.friend_id id, 'friend'::text relation, null::uuid request_id
    from public.friends f where f.user_id=p_me
    union all
    select case when r.from_id=p_me then r.to_id else r.from_id end,
      case when r.from_id=p_me then 'outgoing' else 'incoming' end,r.id
    from public.friend_requests r where r.status='pending' and p_me in (r.from_id,r.to_id)
  ), faces as (
    select value face from jsonb_array_elements(fraktum_social_private.public_faces(array(select id from links)))
  )
  select coalesce(jsonb_agg(face||jsonb_build_object('relation',l.relation,'request_id',l.request_id,
    'presence',case when l.relation<>'friend' or s.seen_at is null then 'unknown'
      when s.seen_at>statement_timestamp()-interval '130 seconds' then 'online' else 'offline' end)
    order by coalesce(s.seen_at>statement_timestamp()-interval '130 seconds',false) desc, face->>'nickname', l.id),'[]'::jsonb)
  from links l join faces f on (face->>'id')::uuid=l.id
  left join fraktum_social_private.presence s on s.user_id=l.id
$$;

create function fraktum_social_private.duel_ranking() returns table(player uuid,wins int,losses int,games int,place bigint)
language sql stable set search_path = '' as $$
  with participation as (
    select player_a id,outcome='a' won,outcome='b' lost from fraktum_social_private.verified_duels
    union all
    select player_b id,outcome='b' won,outcome='a' lost from fraktum_social_private.verified_duels
  ), counts as (
    select p.id, count(*) filter (where won)::int w,count(*) filter (where lost)::int l,count(*)::int g
    from participation j join public.profiles p on p.id=j.id group by p.id
  )
  select id,w,l,g,row_number() over(order by w desc,id) from counts
$$;

-- Trusted verification is deliberately separate from finish_online_match, which stores a client claim.
create function fraktum_social_private.record_verified_duel(p_room uuid,p_outcome text,p_reference text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare changed integer;
begin
  insert into fraktum_social_private.verified_duels(room_id,player_a,player_b,outcome,verification_ref)
    select r.id,r.player_a_user_id,r.player_b_user_id,p_outcome,btrim(p_reference)
    from public.online_match_rooms r where r.id=p_room and r.status='finished'
      and r.player_a_user_id is not null and r.player_b_user_id is not null
    on conflict(room_id) do nothing;
  get diagnostics changed = row_count;
  return changed=1;
end $$;

create function fraktum_social_private.act(p_action text,p_target uuid,p_text text,p_offset integer,p_ids uuid[],p_expected_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  item fraktum_social_private.catalog;
  other uuid;
  request record;
  faces jsonb;
  cards jsonb := '[]'::jsonb;
  changed integer;
  start_row int := greatest(least(coalesce(p_offset,0),100000),0);
begin
  if me is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' or me is distinct from p_expected_user then
    raise insufficient_privilege using message='Сеанс TatNet недействителен';
  end if;
  case p_action
  when 'cosmetics' then
    return jsonb_build_object('owned',coalesce((select jsonb_agg(item_id order by item_id) from (
      select item_id from fraktum_social_private.entitlements where user_id=me
      union all select frame_id from public.fraktum_profile_frames where user_id=me
    ) as owned_items),'[]'::jsonb),
      'avatar_id',(select avatar_id from public.fraktum_profile_cosmetics where user_id=me),
      'back_id',(select back_id from public.fraktum_profile_cosmetics where user_id=me),
      'bio',coalesce((select public_bio from public.fraktum_profile_cosmetics where user_id=me),''));
  when 'equip' then
    select c.* into item from fraktum_social_private.catalog c where c.id=p_text;
    if not found or (not item.is_free and not exists(select 1 from fraktum_social_private.entitlements e where e.user_id=me and e.item_id=p_text)
      and not (item.kind='frame' and exists(select 1 from public.fraktum_profile_frames f where f.user_id=me and f.frame_id=p_text))) then
      raise insufficient_privilege using message='Предмет не принадлежит игроку';
    end if;
    if item.kind='frame' then
      perform public.fraktum_equip_profile_frame(item.id);
    elsif item.kind='avatar' then
      insert into public.fraktum_profile_cosmetics(user_id,avatar_id) values(me,nullif(item.id,'launcher-avatar'))
        on conflict(user_id) do update set avatar_id=excluded.avatar_id;
    else
      insert into public.fraktum_profile_cosmetics(user_id,back_id) values(me,nullif(item.id,'default-back'))
        on conflict(user_id) do update set back_id=excluded.back_id;
    end if;
    return to_jsonb(item.id);
  when 'bio' then
    if p_text is null or char_length(p_text)>140 then raise invalid_parameter_value; end if;
    insert into public.fraktum_profile_cosmetics(user_id,public_bio) values(me,btrim(p_text))
      on conflict(user_id) do update set public_bio=excluded.public_bio;
    return to_jsonb(btrim(p_text));
  when 'faces' then
    if coalesce(cardinality(p_ids),0)>120 then raise invalid_parameter_value; end if;
    return fraktum_social_private.public_faces(p_ids);
  when 'friends' then
    return fraktum_social_private.people_state(me);
  when 'presence' then
    insert into fraktum_social_private.presence(user_id,seen_at) values(me,statement_timestamp())
      on conflict(user_id) do update set seen_at=excluded.seen_at
      where presence.seen_at < excluded.seen_at - interval '20 seconds';
    return 'true'::jsonb;
  when 'search' then
    if p_text is null or char_length(btrim(p_text)) not between 2 and 28 then raise invalid_parameter_value; end if;
    return fraktum_social_private.public_faces(array(select id from public.profiles
      where id<>me and (strpos(lower(coalesce(display_name,'')),lower(btrim(p_text)))>0
        or strpos(lower(coalesce(username,'')),lower(btrim(p_text)))>0)
      order by lower(coalesce(display_name,username,'')),id limit 15));
  when 'leaderboard' then
    if p_text='power' then return jsonb_build_object('status','awaiting_formula','rows','[]'::jsonb); end if;
    return (
      with ranked as materialized (select * from fraktum_social_private.duel_ranking()),
      selected as (select * from ranked order by place limit 25 offset start_row)
      select jsonb_build_object('status',case when exists(select 1 from ranked) then 'ready' else 'awaiting_results' end,
        'total',(select count(*) from ranked),'me',(select to_jsonb(r) from ranked r where player=me),
        'rows',coalesce((select jsonb_agg(to_jsonb(r)||f.value order by r.place) from selected r join
          jsonb_array_elements(fraktum_social_private.public_faces(array(select player from selected))) f
            on (f.value->>'id')::uuid=r.player),'[]'::jsonb))
    );
  when 'player' then
    select v into faces from jsonb_array_elements(fraktum_social_private.public_faces(array[p_target])) v;
    if faces is null then return null; end if;
    if to_regclass('fraktum_econ.card_instances') is not null then
      execute 'select coalesce(jsonb_agg(jsonb_build_object(''base_id'', c.base_id, ''serial'',c.serial_label,''foil'',c.foil)
        order by s.slot),''[]''::jsonb) from fraktum_social_private.showcase s join fraktum_econ.card_instances c
        on c.id=s.card_id and c.owner_id=s.user_id where s.user_id=$1' into cards using p_target;
    end if;
    return faces||jsonb_build_object('bio',coalesce((select public_bio from public.fraktum_profile_cosmetics where user_id=p_target),''),
      'stats',(select to_jsonb(r) from fraktum_social_private.duel_ranking() r where r.player=p_target),'showcase',cards);
  when 'showcase_choices' then
    if to_regclass('fraktum_econ.card_instances') is null then return jsonb_build_object('available',false); end if;
    execute 'select jsonb_build_object(''available'',true,''selected'',coalesce((select jsonb_agg(card_id order by slot) from fraktum_social_private.showcase s
      join fraktum_econ.card_instances c on c.id=s.card_id and c.owner_id=s.user_id where s.user_id=$1),''[]''::jsonb),
      ''cards'',coalesce((select jsonb_agg(q order by q.serial) from (select id,base_id,serial_label as serial
        from fraktum_econ.card_instances owned where owner_id=$1
        order by exists(select 1 from fraktum_social_private.showcase s where s.user_id=$1 and s.card_id=owned.id) desc,
          obtained_at desc,id limit 100) q),''[]''::jsonb))' into cards using me;
    return cards;
  when 'showcase' then
    if to_regclass('fraktum_econ.card_instances') is null then raise insufficient_privilege; end if;
    if p_ids is null or cardinality(p_ids)>3 or cardinality(p_ids)<>(select count(distinct v) from unnest(p_ids) v) then raise invalid_parameter_value; end if;
    perform 1 from public.profiles where id=me for update;
    execute 'select count(*) from fraktum_econ.card_instances where owner_id=$1 and id=any($2)' into changed using me,p_ids;
    if changed<>cardinality(p_ids) then raise insufficient_privilege; end if;
    delete from fraktum_social_private.showcase where user_id=me;
    insert into fraktum_social_private.showcase select me,n,card_id from unnest(p_ids) with ordinality u(card_id,n);
    return 'true'::jsonb;
  when 'request','remove','accept','reject','cancel' then
    if p_action in ('request','remove') then other:=p_target;
    else
      select r.* into request from public.friend_requests r where id=p_target and status='pending' and me in (from_id,to_id);
      if not found then raise insufficient_privilege; end if;
      other:=case when request.from_id=me then request.to_id else request.from_id end;
    end if;
    if other is null or other=me or not exists(select 1 from public.profiles where id=other) then raise invalid_parameter_value; end if;
    perform pg_advisory_xact_lock(hashtextextended(least(me,other)::text||greatest(me,other)::text,403));
    case p_action
    when 'request' then
      if exists(select 1 from public.friends where user_id=me and friend_id=other)
        or exists(select 1 from public.friend_requests where status='pending' and
          ((from_id=me and to_id=other) or (from_id=other and to_id=me))) then return 'false'::jsonb; end if;
      insert into public.friend_requests(from_id,to_id,status) values(me,other,'pending')
        on conflict(from_id,to_id) do update set status='pending',responded_at=null,created_at=now();
    when 'remove' then
      delete from public.friends where (user_id=me and friend_id=other) or (user_id=other and friend_id=me);
    when 'accept' then
      return to_jsonb(public.accept_friend_request(p_target));
    when 'reject' then
      update public.friend_requests set status='rejected',responded_at=now()
        where id=p_target and to_id=me and status='pending';
      if not found then raise insufficient_privilege; end if;
    when 'cancel' then
      delete from public.friend_requests where id=p_target and from_id=me and status='pending';
      if not found then raise insufficient_privilege; end if;
    end case;
    return 'true'::jsonb;
  else raise invalid_parameter_value;
  end case;
end $$;

create function fraktum_social_private.guard_friend_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.from_id=new.to_id then raise invalid_parameter_value; end if;
  if new.status<>'pending' then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(least(new.from_id,new.to_id)::text||greatest(new.from_id,new.to_id)::text,403));
  if exists(select 1 from public.friends where user_id=new.from_id and friend_id=new.to_id)
     or exists(select 1 from public.friend_requests where from_id=new.to_id and to_id=new.from_id and status='pending') then
    raise unique_violation using message='Заявка или дружба уже существует';
  end if;
  return new;
end $$;
create trigger fraktum_social_request_guard before insert or update of status on public.friend_requests
for each row execute function fraktum_social_private.guard_friend_request();

-- Normalize presentation metadata without changing player decks, permissions or rule evaluation.
create function fraktum_social_private.room_cosmetics(p_user uuid,p_snapshot jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select case when p_snapshot is null then null else
    p_snapshot||jsonb_build_object(
      'cardBackId',coalesce(c.back_id,'default-back'),'cosmeticAvatarId',c.avatar_id,'cosmeticFrameId',c.frame_id,
      'avatar',p.avatar_url,'userId',p_user,'cosmeticRankId',coalesce(c.rank_id,'player'))
  end from (select p_user id) i left join public.profiles p using(id)
    left join public.fraktum_profile_cosmetics c on c.user_id=i.id
$$;
create function fraktum_social_private.stamp_room_cosmetics() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.player_a_snapshot := fraktum_social_private.room_cosmetics(new.player_a_user_id,new.player_a_snapshot);
  new.player_b_snapshot := fraktum_social_private.room_cosmetics(new.player_b_user_id,new.player_b_snapshot);
  return new;
end $$;
create trigger fraktum_social_room_cosmetics before insert or update of player_a_snapshot,player_b_snapshot on public.online_match_rooms
for each row execute function fraktum_social_private.stamp_room_cosmetics();

create function public.fraktum_social(p_action text,p_target uuid default null,p_text text default null,
    p_offset integer default 0,p_ids uuid[] default null,p_expected_user uuid default null) returns jsonb
language sql set search_path = '' as $$ select fraktum_social_private.act(p_action,p_target,p_text,p_offset,p_ids,p_expected_user) $$;
create function public.fraktum_record_verified_duel(p_room uuid,p_outcome text,p_reference text) returns boolean
language sql set search_path = '' as $$ select fraktum_social_private.record_verified_duel(p_room,p_outcome,p_reference) $$;

revoke all on all functions in schema fraktum_social_private from public,anon,authenticated,service_role;
revoke all on function public.fraktum_daily_shop(),public.fraktum_social(text,uuid,text,integer,uuid[],uuid),
  public.fraktum_record_verified_duel(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.fraktum_daily_shop(),fraktum_social_private.daily_shop() to anon,authenticated;
grant execute on function public.fraktum_social(text,uuid,text,integer,uuid[],uuid),
  fraktum_social_private.act(text,uuid,text,integer,uuid[],uuid) to authenticated;
grant execute on function public.fraktum_record_verified_duel(uuid,text,text),
  fraktum_social_private.record_verified_duel(uuid,text,text) to service_role;
notify pgrst, 'reload schema';
commit;
