-- Minimal interfaces of the two existing TatNet tables for a disposable database.
create table public.profiles (
  id uuid primary key references auth.users(id), username text, display_name text, avatar_url text
);
create table public.online_match_rooms (
  invite_code text primary key, player_a_user_id uuid, player_b_user_id uuid, status text not null
);
