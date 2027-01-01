-- Run as the database operator, not from a browser. No user data or secrets are returned.
-- Do not call read_shop here: it can create a window. Inspect the active window without modifying it.
begin read only;
select now() as server_now, now() at time zone 'Europe/Moscow' as local_time,
  current_setting('lc_ctype',true) as locale, lower('ПРИВЕТ')='привет' as cyrillic_casefold;
with expected(name) as (values
  ('public.profiles'),('public.friends'),('public.friend_requests'),('public.fraktum_profile_frames'),
  ('public.fraktum_profile_cosmetics'),('public.online_match_rooms'),('fraktum_social_private.catalog'),
  ('fraktum_social_private.shop_schedule'),('fraktum_social_private.shop_windows'),
  ('fraktum_social_private.entitlements'),('fraktum_social_private.presence'),('fraktum_social_private.showcase'),
  ('fraktum_social_private.verified_duels'),('fraktum_social_private.tcg_players'),
  ('fraktum_social_private.cosmetic_testers'),('fraktum_social_private.active_decks'),
  ('fraktum_social_private.rarity_formula'),('fraktum_social_private.deck_rules'),
  ('fraktum_econ.accounts'),('fraktum_econ.card_instances'),('fraktum_econ.catalog'))
select name, c.oid is not null as installed, c.relrowsecurity as rls,
  has_table_privilege('authenticated',c.oid,'select') as client_read,
  has_table_privilege('authenticated',c.oid,'insert,update,delete') as client_write,
  (select count(*) from pg_policy where polrelid=c.oid) policy_count
from expected left join pg_class c on c.oid=to_regclass(name) order by name;
with expected(signature) as (values
 ('public.fraktum_daily_shop()'),('public.fraktum_social(text,uuid,text,integer,uuid[],uuid)'),
 ('public.fraktum_test_buy_cosmetic(text)'),('public.fraktum_record_verified_duel(uuid,text,text)'),
 ('public.fraktum_equip_profile_frame(text)'),('public.accept_friend_request(uuid)'),
 ('fraktum_social_private.act(text,uuid,text,integer,uuid[],uuid)'),('fraktum_social_private.daily_shop()'))
select signature, p.oid is not null as installed, p.prosecdef as security_definer,
 has_function_privilege('anon',p.oid,'execute') as anonymous,
 has_function_privilege('authenticated',p.oid,'execute') as logged_in,
 has_function_privilege('service_role',p.oid,'execute') as server
from expected left join pg_proc p on p.oid=to_regprocedure(signature);
select n.nspname, c.relname, t.tgname, t.tgenabled from pg_trigger t join pg_class c on c.oid=t.tgrelid
  join pg_namespace n on n.oid=c.relnamespace
  where not t.tgisinternal and t.tgname like 'fraktum_%' order by 1,2,3;
select table_name,column_name,data_type from information_schema.columns
  where table_schema='fraktum_econ' and table_name in ('card_instances','catalog','accounts') order by 1,2;
do $$
declare report jsonb;
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    execute 'select jsonb_agg(version order by version) from supabase_migrations.schema_migrations
      where version in (''20261228130000'',''20270101134137'',''20270102100000'',''20270102101000'',''20270102102000'')' into report;
    raise notice 'Applied migration IDs: %',report;
  end if;
  if to_regclass('fraktum_social_private.shop_schedule') is not null then
    select to_jsonb(s) into report from fraktum_social_private.shop_schedule s;
    raise notice 'Schedule: %',report;
  end if;
  if to_regclass('fraktum_social_private.catalog') is not null then
    select jsonb_agg(to_jsonb(c) order by kind,id) into report from fraktum_social_private.catalog c;
    raise notice 'Catalog: %',report;
  end if;
  if to_regclass('fraktum_social_private.catalog') is not null and to_regclass('fraktum_social_private.shop_windows') is not null then
    select jsonb_agg(jsonb_build_object('starts_at',w.starts_at,'ends_at',w.ends_at,'offers',w.offers,
      'mismatches',(select count(*) from jsonb_array_elements(w.offers) o
        left join fraktum_social_private.catalog c on c.id=o->>'id'
        where c.id is null or c.kind is distinct from o->>'kind' or to_jsonb(c.price_kop) is distinct from o->'price_kop'
          or not c.for_sale or c.is_free or c.available_from>w.starts_at))) into report
      from fraktum_social_private.shop_windows w where w.starts_at<=now() and now()<w.ends_at;
    raise notice 'Active window (null before first request): %',report;
  end if;
  if to_regclass('fraktum_social_private.rarity_formula') is not null then
    select jsonb_agg(to_jsonb(f)) into report from fraktum_social_private.rarity_formula f;
    raise notice 'Formula: %',report;
  end if;
  if to_regclass('fraktum_social_private.tcg_players') is not null then
    raise notice 'Registered TCG players: %',(select count(*) from fraktum_social_private.tcg_players);
  end if;
  if to_regclass('fraktum_social_private.verified_duels') is not null then
    raise notice 'Verified duels: %',(select count(*) from fraktum_social_private.verified_duels);
  end if;
end $$;
rollback;
