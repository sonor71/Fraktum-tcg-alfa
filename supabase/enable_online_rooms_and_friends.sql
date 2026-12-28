-- FRAKTUM TCG / existing TatNet project. Run once in the SQL Editor as the project owner.
-- Uses the existing match functions and participant policies. No player data is changed.
begin;

-- Do not enable table access on a different deployment without participant policies.
do $$
declare
  guarded_table text;
begin
  foreach guarded_table in array array['online_match_rooms','online_match_events','triad_rooms','triad_match_events','friend_requests','friends'] loop
    if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                   where n.nspname = 'public' and c.relname = guarded_table and c.relrowsecurity)
       or not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = guarded_table and p.cmd = 'SELECT') then
      raise exception 'Missing participant RLS for public.%', guarded_table;
    end if;
  end loop;
end;
$$;

revoke execute on function public.create_friend_match(jsonb), public.join_friend_match(text, jsonb),
  public.join_online_matchmaking(jsonb), public.cancel_online_matchmaking(uuid),
  public.create_triad_room(jsonb),
  public.join_triad_room(text, jsonb), public.triad_send_action(uuid, jsonb, text),
  public.accept_friend_request(uuid) from public, anon;

grant execute on function public.create_friend_match(jsonb), public.join_friend_match(text, jsonb),
  public.join_online_matchmaking(jsonb), public.cancel_online_matchmaking(uuid),
  public.create_triad_room(jsonb),
  public.join_triad_room(text, jsonb), public.triad_send_action(uuid, jsonb, text),
  public.accept_friend_request(uuid) to authenticated;

grant select on public.online_match_rooms, public.online_match_events,
  public.triad_rooms, public.triad_match_events, public.friend_requests, public.friends to authenticated;
grant insert (room_id, actor_user_id, actor_seat, action, client_action_id)
  on public.online_match_events to authenticated;
grant update (status) on public.online_match_rooms to authenticated;

drop policy if exists fraktum_room_start_only on public.online_match_rooms;
create policy fraktum_room_start_only on public.online_match_rooms as restrictive
  for update to authenticated using (status in ('ready','playing')) with check (status = 'playing');

grant insert (from_id, to_id, status), update (status, responded_at), delete
  on public.friend_requests to authenticated;
grant delete on public.friends to authenticated;

-- Accept through the server function, which creates both friendship rows atomically.
drop policy if exists fraktum_friend_request_reject_only on public.friend_requests;
create policy fraktum_friend_request_reject_only on public.friend_requests as restrictive
  for update to authenticated using (status = 'pending') with check (status = 'rejected');

commit;
