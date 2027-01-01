-- Operational rollback. Roll back the client first. Keep ownership, profile data,
-- issued windows, verifier receipts and the profiles.email privacy restriction.
begin;
drop trigger if exists fraktum_social_room_cosmetics on public.online_match_rooms;
drop trigger if exists fraktum_social_request_guard on public.friend_requests;

revoke execute on function public.fraktum_daily_shop(),
  fraktum_social_private.daily_shop() from anon, authenticated;
revoke execute on function public.fraktum_social(text,uuid,text,integer,uuid[],uuid),
  fraktum_social_private.act(text,uuid,text,integer,uuid[],uuid) from authenticated;
revoke execute on function public.fraktum_record_verified_duel(uuid,text,text),
  fraktum_social_private.record_verified_duel(uuid,text,text) from service_role;
commit;
