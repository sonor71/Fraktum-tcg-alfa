-- Run against an isolated database with player_trading.sql and the server economy installed.
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000101'),
 ('00000000-0000-4000-8000-000000000102'), ('00000000-0000-4000-8000-000000000103');
insert into fraktum_econ.accounts(user_id,premium) values ('00000000-0000-4000-8000-000000000101',0),
 ('00000000-0000-4000-8000-000000000102',150), ('00000000-0000-4000-8000-000000000103',150);
insert into fraktum_econ.card_instances(id,owner_id,base_id,serial,serial_label,foil,origin) values
 ('00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000101','warlock',1,'QA-A-000001',true,'qa'),
 ('00000000-0000-4000-8000-000000000202','00000000-0000-4000-8000-000000000102','warlock',2,'QA-B-000002',false,'qa'),
 ('00000000-0000-4000-8000-000000000203','00000000-0000-4000-8000-000000000101','warlock',3,'QA-C-000003',false,'qa');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
do $$
begin
  begin
    perform public.fraktum_player_trading('market',p_expected_user=>auth.uid());
    raise exception 'Disabled economy should be inaccessible';
  exception when object_not_in_prerequisite_state then null;
  end;
end;
$$;
reset role;
update fraktum_econ.control set enabled=true where singleton;
set local role authenticated;
select public.fraktum_player_trading('list',p_card=>'00000000-0000-4000-8000-000000000201',p_price=>100,p_expected_user=>auth.uid());
select (public.fraktum_player_trading('market',p_expected_user=>auth.uid())->'listings'->0->>'id') as listing \gset
select set_config('qa.listing', :'listing', true);
do $$
begin
  begin
    perform public.fraktum_player_trading('buy',p_id=>current_setting('qa.listing')::uuid,p_price=>100,p_expected_user=>auth.uid());
    raise exception 'Seller bought own listing' using errcode='22023';
  exception when raise_exception then if sqlerrm <> 'LISTING_NOT_AVAILABLE' then raise; end if;
  end;
end;
$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000102',true);
select public.fraktum_player_trading('buy',p_id=>:'listing',p_price=>100,p_expected_user=>auth.uid());
select public.fraktum_player_trading('buy',p_id=>:'listing',p_price=>100,p_expected_user=>auth.uid());
select public.fraktum_player_trading('share',p_expected_user=>auth.uid());
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
select public.fraktum_player_trading('offer',p_peer=>'00000000-0000-4000-8000-000000000102',
 p_card=>'00000000-0000-4000-8000-000000000203',p_wanted=>'00000000-0000-4000-8000-000000000202',p_expected_user=>auth.uid());
select (public.fraktum_player_trading('mail',p_expected_user=>auth.uid())->'offers'->0->>'id') as offer \gset
select set_config('qa.offer', :'offer', true);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000103',true);
do $$
begin
  if public.fraktum_player_trading('mail',p_expected_user=>auth.uid())->'offers' <> '[]'::jsonb then
    raise exception 'Third party can read trade mail';
  end if;
  begin
    perform public.fraktum_player_trading('accept',p_id=>current_setting('qa.offer')::uuid,p_expected_user=>auth.uid());
    raise exception 'Third party accepted another trade' using errcode='22023';
  exception when raise_exception then if sqlerrm <> 'PLAYER_OFFER_NOT_FOUND' then raise; end if;
  end;
  begin
    perform public.fraktum_player_trading('buy',p_id=>current_setting('qa.listing')::uuid,p_price=>100,p_expected_user=>auth.uid());
    raise exception 'Sold listing could be bought again' using errcode='22023';
  exception when raise_exception then if sqlerrm <> 'LISTING_NOT_AVAILABLE' then raise; end if;
  end;
end;
$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000102',true);
select public.fraktum_player_trading('accept',p_id=>:'offer',p_expected_user=>auth.uid());
select public.fraktum_player_trading('accept',p_id=>:'offer',p_expected_user=>auth.uid());
reset role;
do $$
begin
  if (select premium from fraktum_econ.accounts where user_id='00000000-0000-4000-8000-000000000101') <> 95
     or (select premium from fraktum_econ.accounts where user_id='00000000-0000-4000-8000-000000000102') <> 50
     or (select premium from fraktum_econ.accounts where user_id='00000000-0000-4000-8000-000000000103') <> 150 then raise exception 'Wrong wallet balance'; end if;
  if not exists (select 1 from fraktum_econ.card_instances where id='00000000-0000-4000-8000-000000000201'
     and owner_id='00000000-0000-4000-8000-000000000102' and foil and serial_label='QA-A-000001')
     or not exists (select 1 from fraktum_econ.card_instances where serial_label='QA-B-000002' and owner_id='00000000-0000-4000-8000-000000000101')
     or not exists (select 1 from fraktum_econ.card_instances where serial_label='QA-C-000003' and owner_id='00000000-0000-4000-8000-000000000102') then
    raise exception 'Wrong ownership after purchase or exchange';
  end if;
  if (select count(*) from fraktum_econ.ledger where operation in ('market_buy','market_sell','trade')) <> 4 then
    raise exception 'Duplicate or missing ledger operation';
  end if;
end;
$$;
rollback;
