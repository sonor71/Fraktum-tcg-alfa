\set ON_ERROR_STOP on
begin;

create function pg_temp.check_result(result boolean, label text) returns void language plpgsql as $$
begin
  if result is distinct from true then raise exception 'FAILED: %',label; end if;
end $$;
create function pg_temp.denied(command text) returns void language plpgsql as $$
begin
  execute command;
  raise exception 'Permission unexpectedly granted: %',command;
exception when insufficient_privilege then null;
end $$;
create function pg_temp.social(action text, target uuid default null, value text default null, ids uuid[] default null)
returns jsonb language sql as $$
  select public.fraktum_social(action,target,value,null,ids,auth.uid())
$$;

insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222'),('33333333-3333-4333-8333-333333333333');
insert into public.profiles(id,display_name,email) values
 ('11111111-1111-4111-8111-111111111111','Первый','alice@example.invalid'),
 ('22222222-2222-4222-8222-222222222222','Второй','bob@example.invalid'),
 ('33333333-3333-4333-8333-333333333333','Третий','charlie@example.invalid');
select pg_temp.check_result(
  (fraktum_social_private.read_shop('2027-01-01 20:59:59+00')->>'ends_at')::timestamptz = '2027-01-01 21:00:00+00',
  'Moscow midnight');
select pg_temp.check_result(
  fraktum_social_private.read_shop('2027-01-01 20:59:59+00')->'offers' <>
  fraktum_social_private.read_shop('2027-01-01 21:00:00+00')->'offers', 'assortment rotates at the exact boundary');
select pg_temp.check_result(
  fraktum_social_private.read_shop('2027-01-01 21:00:00+00')->'offers' =
  fraktum_social_private.read_shop('2027-01-02 20:59:59+00')->'offers', 'same recorded assortment all day');
with grouped as (
  select x->>'kind' kind, count(*) items,count(distinct x->>'id') unique_ids,
    min((x->>'price_kop')::int) low, max((x->>'price_kop')::int) high
  from jsonb_array_elements(fraktum_social_private.read_shop('2027-01-01 21:00:00+00')->'offers') x group by 1
)
select pg_temp.check_result(count(*)=3 and bool_and(items=2 and unique_ids=2 and low=high and
  low=case when kind='back' then 10000 else 5000 end), 'two distinct items at the approved price in each category') from grouped;
update fraktum_social_private.shop_schedule set refresh_hour=3;
select pg_temp.check_result(
  (fraktum_social_private.read_shop('2027-01-02 20:00:00+00')->>'ends_at')::timestamptz = '2027-01-02 21:00:00+00',
  'changing configuration preserves the active window');
select pg_temp.check_result(
  (fraktum_social_private.read_shop('2027-01-03 02:00:00+00')->>'ends_at')::timestamptz = '2027-01-04 00:00:00+00',
  'later windows apply the configured boundary');

set local role anon;
select pg_temp.check_result(jsonb_array_length(public.fraktum_daily_shop()->'offers')=6,'guest may read the showroom');
select pg_temp.denied('select public.fraktum_social(''friends'')');
reset role;

insert into fraktum_social_private.entitlements(user_id,item_id) values
 ('11111111-1111-4111-8111-111111111111','black-sun'),('11111111-1111-4111-8111-111111111111','pixel-avatar-01');
insert into public.fraktum_profile_frames(user_id,frame_id) values ('11111111-1111-4111-8111-111111111111','pixel-frame-02');
insert into fraktum_econ.card_instances(id,owner_id,base_id,serial_label,foil) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','energy_sword','QA-1',false),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222','ray_of_creation','QA-2',true);

set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
select pg_temp.denied('select email from public.profiles');
select pg_temp.denied('select item_id from fraktum_social_private.entitlements');
select pg_temp.denied('insert into fraktum_social_private.entitlements values (auth.uid(),''energy-core'')');
select pg_temp.denied('update fraktum_social_private.shop_schedule set refresh_hour=1');
select pg_temp.denied('update public.fraktum_profile_cosmetics set rank_id=''owner''');
select pg_temp.denied('select public.fraktum_social(''friends'',p_expected_user:=''22222222-2222-4222-8222-222222222222'')');
select pg_temp.denied('select public.fraktum_record_verified_duel(auth.uid(),''a'',''fake'')');
select pg_temp.denied('select pg_temp.social(''equip'',value:=''energy-core'')');
select pg_temp.check_result(jsonb_array_length(pg_temp.social('cosmetics')->'owned')=3,'ownership includes previous server-issued frames');
select pg_temp.check_result(pg_temp.social('equip',value:='black-sun')='"black-sun"','equip owned back');
select pg_temp.check_result(pg_temp.social('equip',value:='pixel-avatar-01')='"pixel-avatar-01"','equip owned avatar');
select pg_temp.check_result(pg_temp.social('equip',value:='pixel-frame-02')='"pixel-frame-02"','equip existing paid frame');
select pg_temp.check_result(pg_temp.social('bio',value:='   Открытое описание  ')='"Открытое описание"','publish trimmed bio');
select pg_temp.denied('select pg_temp.social(''showcase'',ids:=array[''bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb''::uuid])');
select pg_temp.check_result(pg_temp.social('showcase',ids:=array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid])='true','publish owned card');
select pg_temp.check_result(pg_temp.social('request','22222222-2222-4222-8222-222222222222')='true','send request');
select (pg_temp.social('friends')->0->>'request_id') as request_id \gset
select pg_temp.check_result(pg_temp.social('friends')->0->>'relation'='outgoing','sender sees outgoing');
select pg_temp.check_result(pg_temp.social('presence')='true','heartbeat is bound to the session');

set local request.jwt.claim.sub='33333333-3333-4333-8333-333333333333';
select pg_temp.denied(format('select pg_temp.social(''accept'',%L)',:'request_id'));
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
select pg_temp.check_result(pg_temp.social('request','11111111-1111-4111-8111-111111111111')='false','mirror request suppressed');
select pg_temp.check_result(pg_temp.social('friends')->0->>'relation'='incoming','receiver sees incoming');
select pg_temp.check_result(pg_temp.social('accept',:'request_id')='true','receiver accepts request');
select pg_temp.check_result(pg_temp.social('friends')->0->>'relation'='friend' and pg_temp.social('friends')->0->>'presence'='online','friendship and real presence');
select pg_temp.check_result(pg_temp.social('player','11111111-1111-4111-8111-111111111111')->>'back_id'='black-sun','other session reads equipped back');
select pg_temp.check_result(pg_temp.social('player','11111111-1111-4111-8111-111111111111')#>>'{showcase,0,serial}'='QA-1','only explicit card appears');
select pg_temp.check_result(not (pg_temp.social('player','11111111-1111-4111-8111-111111111111') ?| array['email','balance','inventory']),'public profile excludes private fields');
select pg_temp.check_result(pg_temp.social('remove','11111111-1111-4111-8111-111111111111')='true','remove both friendship rows');
select pg_temp.check_result(pg_temp.social('request','11111111-1111-4111-8111-111111111111')='true','new request after removal');
select (pg_temp.social('friends')->0->>'request_id') as request_id \gset
select pg_temp.check_result(pg_temp.social('cancel',:'request_id')='true','sender may cancel');
select pg_temp.check_result(pg_temp.social('request','11111111-1111-4111-8111-111111111111')='true','send again');
select (pg_temp.social('friends')->0->>'request_id') as request_id \gset
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
select pg_temp.check_result(pg_temp.social('reject',:'request_id')='true' and pg_temp.social('friends')='[]','receiver rejects');

reset role;
update fraktum_econ.card_instances set owner_id='22222222-2222-4222-8222-222222222222' where serial_label='QA-1';
insert into public.online_match_rooms values
 ('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee','finished','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',
  '{"cardBackId":"untrusted-path","userId":"fake"}','{"cardBackId":"black-sun"}');
select pg_temp.check_result(player_a_snapshot->>'cardBackId'='black-sun' and player_b_snapshot->>'cardBackId'='default-back'
  and player_a_snapshot->>'userId'=player_a_user_id::text,'room stamps trusted identities and each owner’s own back')
from public.online_match_rooms;

set local role authenticated;
select pg_temp.check_result(pg_temp.social('leaderboard',value:='wins')->>'status'='awaiting_results','old finished room alone cannot affect ranking');
select pg_temp.check_result(pg_temp.social('leaderboard',value:='power')->>'status'='awaiting_formula','no invented deck ranking');
select pg_temp.check_result(pg_temp.social('player',auth.uid())->'showcase'='[]','transferred card disappears from public showcase');
reset role;
set local role service_role;
select pg_temp.check_result(public.fraktum_record_verified_duel('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee','a','local-test-verifier'),'trusted verifier can record final duel');
select pg_temp.check_result(not public.fraktum_record_verified_duel('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee','b','repeat'),'same room cannot be counted twice');
reset role;
set local role authenticated;
select pg_temp.check_result(pg_temp.social('leaderboard',value:='wins')#>>'{rows,0,wins}'='1'
  and pg_temp.social('leaderboard',value:='wins')#>>'{rows,1,losses}'='1','verified result reaches both rows');
select pg_temp.check_result(pg_temp.social('equip',value:='default-back')='"default-back"','restore the standard back');
rollback;
\echo 'PASS daily shop, permissions, cosmetics, social relationships, verified duels and public profiles'
