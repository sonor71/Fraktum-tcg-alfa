-- Profile cosmetics are separate from launcher identity and saved game progress.
create table public.fraktum_profile_frames (
  user_id uuid not null references auth.users(id) on delete cascade,
  frame_id text not null check (frame_id ~ '^pixel-frame-(0[2-9]|1[0-6])$'),
  granted_at timestamptz not null default now(),
  primary key (user_id, frame_id)
);

create table public.fraktum_profile_cosmetics (
  user_id uuid primary key references auth.users(id) on delete cascade,
  -- NULL represents the free starter frame. A paid frame must remain owned.
  frame_id text,
  rank_id text not null default 'player' check (rank_id in (
    'player', 'pro', 'platinum', 'ruby', 'elite', 'ultimate',
    'helper', 'trial', 'mod', 'admin', 'owner'
  )),
  foreign key (user_id, frame_id) references public.fraktum_profile_frames(user_id, frame_id)
);

alter table public.fraktum_profile_frames enable row level security;
alter table public.fraktum_profile_cosmetics enable row level security;
revoke all on public.fraktum_profile_frames, public.fraktum_profile_cosmetics from public, anon, authenticated;
grant select on public.fraktum_profile_frames, public.fraktum_profile_cosmetics to authenticated;
grant select, insert, update, delete on public.fraktum_profile_frames, public.fraktum_profile_cosmetics to service_role;

create policy fraktum_frames_owner_read on public.fraktum_profile_frames for select to authenticated
using (user_id = (select auth.uid()));
create policy fraktum_cosmetics_owner_read on public.fraktum_profile_cosmetics for select to authenticated
using (user_id = (select auth.uid()));

create function public.fraktum_equip_profile_frame(requested_frame text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  player uuid := auth.uid();
begin
  if player is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if requested_frame is null or requested_frame !~ '^pixel-frame-(0[1-9]|1[0-6])$' then
    raise exception 'Invalid frame identifier' using errcode = '22023';
  end if;
  if requested_frame <> 'pixel-frame-01' and not exists (
    select 1 from public.fraktum_profile_frames where user_id = player and frame_id = requested_frame
  ) then
    raise exception 'Frame is not owned' using errcode = '42501';
  end if;
  insert into public.fraktum_profile_cosmetics as profile (user_id, frame_id)
    values (player, nullif(requested_frame, 'pixel-frame-01'))
    on conflict (user_id) do update set frame_id = excluded.frame_id;
  return requested_frame;
end;
$$;
revoke all on function public.fraktum_equip_profile_frame(text) from public, anon, authenticated;
grant execute on function public.fraktum_equip_profile_frame(text) to authenticated;
