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
update public.profiles set username='StarPilot' where display_name='Второй';
insert into fraktum_social_private.cosmetic_testers values ('11111111-1111-4111-8111-111111111111');
set local role anon;
select pg_temp.denied($$select public.fraktum_test_buy_cosmetic('black-sun')$$);
reset role;
set local role authenticated;
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
select pg_temp.check_result(pg_temp.social('presence')='true','registration on first launch');
select pg_temp.denied($$select public.fraktum_test_buy_cosmetic('black-sun')$$);
select pg_temp.denied($$select public.fraktum_social('cosmetics',null,null,null,null,'11111111-1111-4111-8111-111111111111')$$);
select pg_temp.denied($$insert into fraktum_social_private.cosmetic_testers values(auth.uid())$$);
select pg_temp.denied($$select * from fraktum_social_private.active_decks$$);
select pg_temp.check_result(pg_temp.social('friends')='[]','empty friends');
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
select pg_temp.check_result((pg_temp.social('cosmetics')->>'test_buy')::boolean,'test flag');
select pg_temp.check_result(pg_temp.social('leaderboard',null,'wins') @> '{"total":2,"status":"ready","me":{"games":0,"wins":0,"losses":0}}','zero wins, no unrelated launcher profile');
select pg_temp.check_result(pg_temp.social('leaderboard',null,'power') @> '{"total":2,"status":"awaiting_formula","me":{"valid_deck":false,"score":0}}','draft, no deck');
select pg_temp.check_result(pg_temp.social('search',null,'ТоРО')->0->>'id'='22222222-2222-4222-8222-222222222222','Cyrillic, partial');
reset role;
update fraktum_social_private.tcg_players set last_search=null;
set local role authenticated;
select pg_temp.check_result(pg_temp.social('search',null,'rpiL')->0->>'id'='22222222-2222-4222-8222-222222222222','Latin, partial');
do $$begin
  perform pg_temp.social('search',null,'star');
  raise exception 'rate limit missing';
exception when raise_exception then if sqlerrm<>'SEARCH_RATE_LIMIT' then raise; end if;
end $$;
reset role;
update fraktum_social_private.tcg_players set last_search=null,searchable=false where user_id<>'22222222-2222-4222-8222-222222222222';
set local role authenticated;
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
select pg_temp.check_result(pg_temp.social('search',null,'Перв')='[]','hidden from search');
select pg_temp.denied($$select pg_temp.social('request','11111111-1111-4111-8111-111111111111')$$);
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$
declare offer jsonb; result jsonb; shop jsonb:=public.fraktum_daily_shop();
begin
  for offer in select value from jsonb_array_elements(shop->'offers') loop
    result:=public.fraktum_test_buy_cosmetic(offer->>'id');
    perform pg_temp.check_result(result @> jsonb_build_object('user_id',auth.uid(),'granted',true)
      and result->'price_kop'=offer->'price_kop' and result->>'kind'=offer->>'kind','receipt');
    perform pg_temp.check_result(not (public.fraktum_test_buy_cosmetic(offer->>'id')->>'granted')::boolean,'idempotent');
    perform pg_temp.check_result(pg_temp.social('equip',null,offer->>'id')=offer->'id','equip');
  end loop;
  perform pg_temp.check_result(jsonb_array_length(pg_temp.social('cosmetics')->'owned')=6,'unified inventory');
  perform pg_temp.check_result(shop->'offers'=public.fraktum_daily_shop()->'offers','stable rotation');
  for offer in select value from jsonb_array_elements(shop->'catalog') where not exists(
    select 1 from jsonb_array_elements(shop->'offers') o where o->>'id'=value->>'id') loop
    begin
      perform public.fraktum_test_buy_cosmetic(offer->>'id');
      raise exception 'free or unscheduled item accepted';
    exception when invalid_parameter_value then null;
    end;
  end loop;
end $$;
reset role;
insert into fraktum_econ.catalog select key,key,value->>1 from fraktum_social_private.deck_rules,jsonb_each(definitions);
insert into fraktum_econ.card_instances(id,owner_id,base_id,serial_label,foil,serial)
select gen_random_uuid(),auth.uid(),key,'1000',true,1 from (
  select key,value->>0 as slot,row_number() over(partition by value->>0 order by key) rn
  from fraktum_social_private.deck_rules,jsonb_each(definitions)
) cards where rn<=case slot when 'main' then 20 when 'character' then 1 else 4 end;
insert into fraktum_econ.card_instances(id,owner_id,base_id,serial_label,foil,serial)
select gen_random_uuid(),'22222222-2222-4222-8222-222222222222',base_id,'1',false,101
from fraktum_econ.card_instances where owner_id=auth.uid();
create temp table selection as select owner_id,array_agg(id order by base_id) ids from fraktum_econ.card_instances group by owner_id;
grant select on selection to authenticated;
set local role authenticated;
select pg_temp.check_result(jsonb_array_length(pg_temp.social('deck_choices')->'cards')=23,'only own cards');
do $$
declare own uuid[]; foreign_ids uuid[];
begin
  select ids into own from selection where owner_id=auth.uid();
  select ids into foreign_ids from selection where owner_id<>auth.uid();
  foreach foreign_ids slice 1 in array array[foreign_ids,own[1:22]||own[1],own[1:22]||foreign_ids[23]] loop
    begin
      perform pg_temp.social('save_deck',null,null,foreign_ids);
      raise exception 'invalid deck accepted';
    exception when invalid_parameter_value then null;
    end;
  end loop;
  perform pg_temp.check_result(pg_temp.social('save_deck',null,null,own) @> '{"valid":true,"score":null}','valid, no public draft');
end $$;
reset role;
-- Publish ONLY within this rollback transaction to test calculation and cache invalidation.
update fraktum_social_private.rarity_formula set published=true where version=1;
select pg_temp.check_result((select score from fraktum_social_private.active_decks where user_id=auth.uid())=
 (select avg((points->>d.rarity)::numeric*1.25*1.50) from fraktum_econ.card_instances c
   join fraktum_econ.catalog d on c.base_id=d.id cross join fraktum_social_private.rarity_formula where c.owner_id=auth.uid()),
 'all selected cards, Foil and numeric serial, not label');
set local role authenticated;
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
select pg_temp.social('save_deck',null,null,(select ids from selection where owner_id=auth.uid()));
select pg_temp.check_result(pg_temp.social('leaderboard',null,'power') @> '{"status":"ready","me":{"place":2,"games":0}}','rarity rank independent of wins');
select pg_temp.check_result(not (pg_temp.social('player','11111111-1111-4111-8111-111111111111') ?| array['email','ids','cards','owned']),'public profile privacy');
reset role;
update fraktum_econ.card_instances set owner_id=auth.uid() where id=(select ids[1] from selection where owner_id<>auth.uid());
select pg_temp.check_result((select not valid and score is null from fraktum_social_private.active_decks where user_id<>auth.uid()),'transfer invalidates');
update fraktum_econ.card_instances set owner_id='11111111-1111-4111-8111-111111111111' where id=(select ids[1] from selection where owner_id<>auth.uid());
select pg_temp.check_result((select valid and score>0 from fraktum_social_private.active_decks where user_id<>auth.uid()),'return recalculates');
update fraktum_social_private.rarity_formula set foil=2 where version=1;
select pg_temp.check_result((select score from fraktum_social_private.active_decks where user_id<>auth.uid())=
 (select avg((points->>d.rarity)::numeric*2*1.50) from fraktum_econ.card_instances c
   join fraktum_econ.catalog d on c.base_id=d.id cross join fraktum_social_private.rarity_formula where c.owner_id<>auth.uid()),'formula change');
set local role authenticated;
select pg_temp.check_result(pg_temp.social('save_deck',null,null,'{}') @> '{"valid":false,"score":0}','clear active deck');
rollback;
