create table public.fraktum_lobby_messages (
  id bigint generated always as identity primary key,
  sender uuid not null references auth.users(id) on delete cascade,
  recipient uuid references auth.users(id) on delete cascade,
  kind text not null check (kind in ('message', 'duel', 'sale')),
  body text not null check (char_length(btrim(body)) between 1 and 400),
  created_at timestamptz not null default now(),
  check ((kind = 'message') = (recipient is null)),
  check (recipient is distinct from sender)
);
create index fraktum_lobby_sender_time on public.fraktum_lobby_messages(sender, created_at desc);
create index fraktum_lobby_public_history on public.fraktum_lobby_messages(id desc) where recipient is null;
create index fraktum_lobby_recipient_history on public.fraktum_lobby_messages(recipient, id desc);
alter table public.fraktum_lobby_messages enable row level security;
revoke all on public.fraktum_lobby_messages from public, anon, authenticated;

create function public.fraktum_lobby_history()
returns table(id text, sender uuid, recipient uuid, kind text, body text, created_at timestamptz,
  nickname text, avatar_url text, rank_id text)
language sql stable security definer set search_path = ''
as $$
  select m.id::text, m.sender, m.recipient, m.kind, m.body, m.created_at,
         coalesce(nullif(p.display_name, ''), nullif(p.username, ''), 'Игрок'),
         p.avatar_url, coalesce(c.rank_id, 'player')
  from (
    (select * from public.fraktum_lobby_messages b where b.recipient is null order by b.id desc limit 60)
    union all
    (select * from public.fraktum_lobby_messages b where b.recipient = auth.uid() order by b.id desc limit 30)
    union all
    (select * from public.fraktum_lobby_messages b where b.sender = auth.uid() and b.recipient is not null order by b.id desc limit 30)
  ) m
  join public.profiles p on p.id = m.sender
  left join public.fraktum_profile_cosmetics c on c.user_id = m.sender
  where auth.uid() is not null
  order by m.id asc
$$;

create function public.fraktum_lobby_send(p_body text, p_kind text default 'message', p_recipient uuid default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then raise insufficient_privilege; end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 400
    or p_kind is null or p_kind not in ('message','duel','sale')
    or ((p_kind = 'message') <> (p_recipient is null)) or p_recipient = actor then
    raise exception 'Некорректное сообщение' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = actor)
    or (p_recipient is not null and not exists (select 1 from public.profiles where id = p_recipient)) then
    raise exception 'Профиль недоступен';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 713));
  if (select count(*) from public.fraktum_lobby_messages where sender = actor
      and created_at > now() - interval '10 seconds') >= 4 then
    raise exception 'Слишком много сообщений. Подожди несколько секунд.';
  end if;
  if p_kind = 'duel' and not exists (
    select 1 from public.online_match_rooms r where r.invite_code = btrim(p_body)
      and r.player_a_user_id = actor and r.player_b_user_id is null
      and r.status::text = 'waiting'
  ) then raise exception 'Нужен код своей открытой комнаты 1 на 1.'; end if;
  insert into public.fraktum_lobby_messages(sender, recipient, kind, body)
    values (actor, p_recipient, p_kind, btrim(p_body));
end;
$$;
revoke all on function public.fraktum_lobby_history(), public.fraktum_lobby_send(text,text,uuid) from public, anon, authenticated;
grant execute on function public.fraktum_lobby_history(), public.fraktum_lobby_send(text,text,uuid) to authenticated;
