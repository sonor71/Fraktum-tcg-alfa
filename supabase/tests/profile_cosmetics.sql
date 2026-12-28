begin;
insert into auth.users (id) values
  ('00000000-0000-4000-8000-000000000101'),
  ('00000000-0000-4000-8000-000000000102');
insert into public.fraktum_profile_frames (user_id, frame_id)
values ('00000000-0000-4000-8000-000000000101', 'pixel-frame-05');
insert into public.fraktum_profile_cosmetics (user_id, rank_id)
values ('00000000-0000-4000-8000-000000000101', 'pro');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000101', true);
do $$
begin
  if public.fraktum_equip_profile_frame('pixel-frame-05') <> 'pixel-frame-05' then
    raise exception 'Could not equip owned frame';
  end if;
  if (select count(*) from public.fraktum_profile_cosmetics where rank_id = 'pro' and frame_id = 'pixel-frame-05') <> 1 then
    raise exception 'Frame selection did not persist or changed assigned rank';
  end if;
  begin
    perform public.fraktum_equip_profile_frame('pixel-frame-06');
    raise exception 'Unowned frame accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.fraktum_equip_profile_frame(null);
    raise exception 'NULL input accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    update public.fraktum_profile_cosmetics set rank_id = 'owner';
    raise exception 'Client changed its rank';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.fraktum_profile_frames (user_id, frame_id)
      values (auth.uid(), 'pixel-frame-06');
    raise exception 'Client granted itself a frame';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000102', true);
do $$
begin
  if exists (select 1 from public.fraktum_profile_frames) or
     exists (select 1 from public.fraktum_profile_cosmetics) then
    raise exception 'Another account can read private cosmetics';
  end if;
  begin
    perform public.fraktum_equip_profile_frame('pixel-frame-05');
    raise exception 'Another account equipped an unowned frame';
  exception when insufficient_privilege then null;
  end;
  if public.fraktum_equip_profile_frame('pixel-frame-01') <> 'pixel-frame-01' then
    raise exception 'Free frame is unavailable';
  end if;
end;
$$;

set local role anon;
do $$
begin
  begin
    perform public.fraktum_equip_profile_frame('pixel-frame-01');
    raise exception 'Anonymous client called equip RPC';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;
