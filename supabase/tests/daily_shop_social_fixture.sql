-- Test-only contracts for a disposable PostgreSQL instance. Do not apply to TatNet.
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role bypassrls; end if;
end $$;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
grant usage on schema auth to anon,authenticated,service_role;
create table public.profiles(id uuid primary key references auth.users,display_name text,username text,avatar_url text,
 created_at timestamptz default now(),updated_at timestamptz,last_seen timestamptz,email text);
grant select on public.profiles to authenticated;
create table public.online_match_rooms(id uuid primary key,status text,player_a_user_id uuid,player_b_user_id uuid,
 player_a_snapshot jsonb,player_b_snapshot jsonb);
create table public.friends(user_id uuid,friend_id uuid,primary key(user_id,friend_id));
create table public.friend_requests(id uuid primary key default gen_random_uuid(),from_id uuid,to_id uuid,
 status text,created_at timestamp default now(),responded_at timestamptz,unique(from_id,to_id));
create function public.accept_friend_request(request_id uuid) returns boolean language plpgsql security definer as $$
declare req record;
begin
 update public.friend_requests set status='accepted' where id=request_id and to_id=auth.uid() and status='pending' returning * into strict req;
 insert into public.friends values(req.from_id,req.to_id),(req.to_id,req.from_id) on conflict do nothing;
 return true;
end $$;
create schema fraktum_econ;
create table fraktum_econ.card_instances(id uuid primary key,owner_id uuid,base_id text,serial_label text,foil boolean,obtained_at timestamptz default now());
