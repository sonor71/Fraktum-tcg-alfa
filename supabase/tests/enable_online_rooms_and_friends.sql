-- Run only against a disposable database with TatNet's room and friend definitions.
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000101'),
  ('00000000-0000-4000-8000-000000000102'), ('00000000-0000-4000-8000-000000000103');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
select (public.create_friend_match('{}'::jsonb)).invite_code as invite_code \gset
select (public.join_online_matchmaking('{}'::jsonb)).id as queue_id \gset
insert into public.friend_requests(from_id, to_id, status)
  values (auth.uid(),'00000000-0000-4000-8000-000000000102','pending') returning id as request_id \gset

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000102',true);
select (public.join_friend_match(:'invite_code', '{}'::jsonb)).id as match_id \gset
select (public.join_online_matchmaking('{}'::jsonb)).id as joined_queue_id \gset
select (:'joined_queue_id' = :'queue_id') as queued_together \gset
\if :queued_together
\else
  select 1/0;
\endif
select public.accept_friend_request(:'request_id');
select (exists (select 1 from public.friends where friend_id = '00000000-0000-4000-8000-000000000101')) as friend_added \gset
\if :friend_added
\else
  select 1/0;
\endif
update public.online_match_rooms set status = 'playing' where id = :'match_id';
insert into public.online_match_events(room_id, actor_user_id, actor_seat, action, client_action_id)
  values (:'match_id', auth.uid(), 'b', '{"type":"TEST"}', 'qa-match-event');

select set_config('qa.match_room', :'match_id', true);
do $$
begin
  begin
    insert into public.online_match_events(room_id, actor_user_id, actor_seat, action, client_action_id)
      values (current_setting('qa.match_room')::uuid, auth.uid(), 'a', '{"type":"TEST"}', 'wrong-seat');
    raise exception 'An action was accepted for another seat';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000103',true);
do $$
begin
  if exists (select 1 from public.online_match_rooms) or exists (select 1 from public.online_match_events)
      or exists (select 1 from public.friend_requests) or exists (select 1 from public.friends) then
    raise exception 'Unrelated account can read private data';
  end if;
end;
$$;

select jsonb_build_object('deck', (select jsonb_agg(n) from generate_series(1,20) n)) as triad_snapshot \gset
select (public.create_triad_room(:'triad_snapshot')).invite_code as triad_code \gset
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
select (public.join_triad_room(:'triad_code', :'triad_snapshot')).id;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000102',true);
select (public.join_triad_room(:'triad_code', :'triad_snapshot')).id as triad_id \gset
select (public.triad_send_action(:'triad_id', '{"type":"ROLL","seat":"c"}', 'qa-triad-event')).id;

set local role anon;
do $$
begin
  if has_function_privilege(current_user,'public.create_friend_match(jsonb)','execute') then
    raise exception 'Guest can create a room';
  end if;
end;
$$;
rollback;
