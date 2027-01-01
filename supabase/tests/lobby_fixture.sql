-- Minimal interfaces of the shared TatNet tables for the disposable Supabase stack.
create table public.profiles (
  id uuid primary key references auth.users(id), username text, display_name text, avatar_url text,
  email text, created_at timestamptz, last_seen timestamptz, updated_at timestamptz
);
create table public.online_match_rooms (
  invite_code text primary key, player_a_user_id uuid, player_b_user_id uuid, status text not null,
  id uuid not null unique default gen_random_uuid(), player_a_snapshot jsonb, player_b_snapshot jsonb
);
create table public.friends (
  user_id uuid not null references auth.users(id), friend_id uuid not null references auth.users(id),
  primary key(user_id,friend_id)
);
create table public.friend_requests (
  id uuid primary key default gen_random_uuid(), from_id uuid not null references auth.users(id),
  to_id uuid not null references auth.users(id), status text not null,
  created_at timestamp not null default now(), responded_at timestamptz, unique(from_id,to_id)
);
