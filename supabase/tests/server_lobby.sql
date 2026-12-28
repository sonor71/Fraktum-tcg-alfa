begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000101'), ('00000000-0000-4000-8000-000000000102'), ('00000000-0000-4000-8000-000000000103');
insert into public.profiles(id, display_name) select id, 'QA ' || right(id::text, 3) from auth.users;
insert into public.fraktum_profile_cosmetics(user_id, rank_id) values ('00000000-0000-4000-8000-000000000101', 'pro');
insert into public.online_match_rooms values ('123ABC', '00000000-0000-4000-8000-000000000101', null, 'waiting');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
select public.fraktum_lobby_send('Привет [emote:0]');
select public.fraktum_lobby_send('123ABC','duel','00000000-0000-4000-8000-000000000102');
select public.fraktum_lobby_send('Карта за 100','sale','00000000-0000-4000-8000-000000000102');
do $$
begin
  if (select count(*) from public.fraktum_lobby_history() where rank_id = 'pro') <> 3 then
    raise exception 'Missing current account rank or history';
  end if;
  begin
    insert into public.fraktum_lobby_messages(sender, kind, body) values (auth.uid(),'message','bypass');
    raise exception 'Direct write accepted';
  exception when insufficient_privilege then null;
  end;
  perform public.fraktum_lobby_send('Четвёртое сообщение');
  begin
    perform public.fraktum_lobby_send('Пятое сообщение');
    raise exception 'Rate limit did not apply' using errcode = '22023';
  exception when raise_exception then
    if sqlerrm not like 'Слишком много%' then raise; end if;
  end;
end;
$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000102',true);
do $$
begin
  if (select count(*) from public.fraktum_lobby_history()) <> 4 then raise exception 'Recipient is missing invites'; end if;
  begin
    perform public.fraktum_lobby_send('123ABC','duel','00000000-0000-4000-8000-000000000103');
    raise exception 'Foreign room accepted' using errcode = '22023';
  exception when raise_exception then
    if sqlerrm not like 'Нужен код%' then raise; end if;
  end;
end;
$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000103',true);
do $$
begin
  if (select count(*) from public.fraktum_lobby_history()) <> 2 then raise exception 'Third party can see private messages'; end if;
end;
$$;
set local role anon;
do $$
begin
  perform public.fraktum_lobby_history();
  raise exception 'Guest can read history';
exception when insufficient_privilege then null;
end;
$$;
rollback;
