begin;

create table fraktum_home_private.screens (
  id text primary key,
  elements text[] not null,
  current_version integer
);

create table fraktum_home_private.screen_versions (
  screen_id text not null references fraktum_home_private.screens(id),
  version integer not null check (version > 0),
  layout jsonb not null,
  created_at timestamptz not null default now(),
  author uuid not null,
  restored_from integer,
  primary key (screen_id, version),
  foreign key (screen_id, restored_from) references fraktum_home_private.screen_versions(screen_id, version)
);

alter table fraktum_home_private.screens add foreign key (id, current_version)
  references fraktum_home_private.screen_versions(screen_id, version);
alter table fraktum_home_private.screens enable row level security;
alter table fraktum_home_private.screen_versions enable row level security;
revoke all on fraktum_home_private.screens, fraktum_home_private.screen_versions from public, anon, authenticated;

insert into fraktum_home_private.screens (id, elements) values
  ('arena', array['header','practice','online','triad','friends']),
  ('profile', array['hero','tabs','identity','appearance','showcase','achievements','public']),
  ('inventory', array['header','tabs','filters','cards','craft','items']),
  ('collection', array['header','filters','cards','details']),
  ('deck', array['loadout','boosts','actions','pool','slots','will']),
  ('pass', array['header','progress','rail','reward','discs']),
  ('market', array['header','stats','tabs','catalog','purchase','inventory','listing','auctions']),
  ('shop', array['header','packs']),
  ('settings', array['header','options']),
  ('pack', array['brand','progress','exit','pack','card','caption','summary','actions','notice']);

create function fraktum_home_private.validate_screen_document(doc jsonb, allowed_ids text[])
returns void language plpgsql set search_path = '' as $$
declare
  variant text;
  element record;
  field record;
  n numeric;
  filename text;
begin
  if doc is null or jsonb_typeof(doc) <> 'object' or pg_column_size(doc) > 32768
     or doc->'schema' is distinct from '1'::jsonb then
    raise exception 'Недопустимый формат макета' using errcode = '22023';
  end if;
  if (select count(*) from jsonb_object_keys(doc)) <> 3 then
    raise exception 'Недопустимые свойства макета' using errcode = '22023';
  end if;
  foreach variant in array array['desktop','compact'] loop
    if jsonb_typeof(doc->variant) is distinct from 'object' then
      raise exception 'Недопустимый вариант макета' using errcode = '22023';
    end if;
    if (select count(*) from jsonb_object_keys(doc->variant)) > 40 then
      raise exception 'Слишком много слоёв' using errcode = '22023';
    end if;
    for element in select * from jsonb_each(doc->variant) loop
      if jsonb_typeof(element.value) <> 'object' then
        raise exception 'Недопустимый слой' using errcode = '22023';
      end if;
      if element.key ~ '^dec-[0-9a-f-]{36}$' then
        filename := element.value->>'asset';
        if fraktum_home_private.asset_name(filename) is not true
           or (select count(*) from jsonb_object_keys(element.value)) <> 8
           or not exists (select 1 from storage.objects
             where bucket_id = 'fraktum-home-layout' and name = filename
             and metadata->>'mimetype' = case when filename like '%.png' then 'image/png' else 'image/webp' end) then
          raise exception 'Изображение отсутствует в хранилище TatNet' using errcode = '22023';
        end if;
      elsif not (element.key = any(allowed_ids))
         or (select count(*) from jsonb_object_keys(element.value)) <> 7 then
        raise exception 'Неизвестный элемент главной' using errcode = '22023';
      end if;
      for field in select * from (values
        ('x', -4096, 4096), ('y', -4096, 4096), ('width', 16, 4096), ('height', 16, 4096),
        ('layer', -100, 100), ('opacity', 0, 100), ('rotation', -360, 360)
      ) bounds(key, lo, hi) loop
        if jsonb_typeof(element.value->field.key) is distinct from 'number' then
          raise exception 'Некорректное свойство элемента' using errcode = '22023';
        end if;
        n := (element.value->>field.key)::numeric;
        if n <> trunc(n) or n < field.lo or n > field.hi then
          raise exception 'Свойство за пределами диапазона' using errcode = '22023';
        end if;
      end loop;
    end loop;
  end loop;
end;
$$;

-- Keep legacy home versions and RPCs on the same document validator.
create or replace function fraktum_home_private.validate_document(doc jsonb)
returns void language sql set search_path = '' as $$
  select fraktum_home_private.validate_screen_document(doc,
    array['heading','play','inventory','market','shop','clubs','profile','settings','pass','news'])
$$;

-- The explicit singleton predicate also works with Supabase safeupdate enabled.
create or replace function fraktum_home_private.write_layout(expected_version integer, document jsonb, source_version integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  current_version integer;
  next_version integer;
begin
  if not fraktum_home_private.is_admin() then
    raise exception 'Требуются права администратора редактора' using errcode = '42501';
  end if;
  select coalesce(version, 0) into current_version from fraktum_home_private.head where singleton for update;
  if expected_version is distinct from current_version then
    raise exception 'Опубликована более новая версия. Загрузите её перед публикацией.' using errcode = 'PT409';
  end if;
  if source_version is not null then
    select layout into strict document from fraktum_home_private.versions where version = source_version;
  end if;
  perform fraktum_home_private.validate_document(document);
  next_version := current_version + 1;
  insert into fraktum_home_private.versions (version, layout, author, restored_from)
  values (next_version, document, auth.uid(), source_version);
  update fraktum_home_private.head set version = next_version where singleton;
  return next_version;
end;
$$;

create or replace function fraktum_home_private.can_read_asset(asset text)
returns boolean language sql stable security definer set search_path = '' as $$
  select fraktum_home_private.is_admin()
  or exists (
    select 1 from fraktum_home_private.head h
    join fraktum_home_private.versions v using (version)
    cross join lateral jsonb_path_query(v.layout, '$.*.*.asset') p(value)
    where p.value = to_jsonb(asset)
  )
  or exists (
    select 1 from fraktum_home_private.screens s
    join fraktum_home_private.screen_versions v on (v.screen_id, v.version) = (s.id, s.current_version)
    cross join lateral jsonb_path_query(v.layout, '$.*.*.asset') p(value)
    where p.value = to_jsonb(asset)
  )
$$;

create function fraktum_home_private.screen_current(target text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('version', v.version, 'layout', v.layout)
  from fraktum_home_private.screens s
  join fraktum_home_private.screen_versions v on (v.screen_id, v.version) = (s.id, s.current_version)
  where s.id = target
$$;

create function fraktum_home_private.screen_history(target text, before_version integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not fraktum_home_private.is_admin() then
    raise exception 'Требуются права администратора редактора' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(revision) order by revision.version desc), '[]'::jsonb) from (
    select version, created_at, restored_from from fraktum_home_private.screen_versions
    where screen_id = target and (before_version is null or version < before_version)
    order by version desc limit 25
  ) revision);
end;
$$;

create function fraktum_home_private.screen_write(target text, expected_version integer, document jsonb, source_version integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  current_number integer;
  next_number integer;
  allowed_ids text[];
begin
  if not fraktum_home_private.is_admin() then
    raise exception 'Требуются права администратора редактора' using errcode = '42501';
  end if;
  select coalesce(s.current_version, 0), s.elements into current_number, allowed_ids
  from fraktum_home_private.screens s where s.id = target for update;
  if not found then
    raise exception 'Неизвестный экран' using errcode = '22023';
  end if;
  if expected_version is distinct from current_number then
    raise exception 'Опубликована более новая версия этого экрана. Загрузите её перед публикацией.' using errcode = 'PT409';
  end if;
  if source_version is not null then
    select layout into strict document from fraktum_home_private.screen_versions
    where screen_id = target and version = source_version;
  end if;
  perform fraktum_home_private.validate_screen_document(document, allowed_ids);
  next_number := current_number + 1;
  insert into fraktum_home_private.screen_versions (screen_id, version, layout, author, restored_from)
  values (target, next_number, document, auth.uid(), source_version);
  update fraktum_home_private.screens set current_version = next_number where id = target;
  return next_number;
end;
$$;

create function public.fraktum_ui_current(screen text) returns jsonb language sql stable set search_path = ''
as $$ select fraktum_home_private.screen_current(screen) $$;
create function public.fraktum_ui_history(screen text, before_version integer default null) returns jsonb language sql stable set search_path = ''
as $$ select fraktum_home_private.screen_history(screen, before_version) $$;
create function public.fraktum_ui_publish(screen text, expected_version integer, document jsonb) returns integer language sql set search_path = ''
as $$ select fraktum_home_private.screen_write(screen, expected_version, document, null) $$;
create function public.fraktum_ui_restore(screen text, expected_version integer, source_version integer) returns integer language sql set search_path = ''
as $$ select fraktum_home_private.screen_write(screen, expected_version, null, source_version) $$;

revoke all on function fraktum_home_private.validate_screen_document(jsonb, text[]),
  fraktum_home_private.screen_current(text), fraktum_home_private.screen_history(text, integer),
  fraktum_home_private.screen_write(text, integer, jsonb, integer) from public, anon, authenticated;
grant execute on function fraktum_home_private.screen_current(text) to anon, authenticated;
grant execute on function fraktum_home_private.screen_history(text, integer),
  fraktum_home_private.screen_write(text, integer, jsonb, integer) to authenticated;
revoke all on function public.fraktum_ui_current(text), public.fraktum_ui_history(text, integer),
  public.fraktum_ui_publish(text, integer, jsonb), public.fraktum_ui_restore(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.fraktum_ui_current(text) to anon, authenticated;
grant execute on function public.fraktum_ui_history(text, integer), public.fraktum_ui_publish(text, integer, jsonb),
  public.fraktum_ui_restore(text, integer, integer) to authenticated;

commit;
