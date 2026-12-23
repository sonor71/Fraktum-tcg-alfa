begin;
create schema fraktum_home_private;
revoke all on schema fraktum_home_private from public, anon, authenticated;
grant usage on schema fraktum_home_private to anon, authenticated;

create table fraktum_home_private.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table fraktum_home_private.versions (
  version integer primary key check (version > 0),
  layout jsonb not null,
  created_at timestamptz not null default now(),
  author uuid not null,
  restored_from integer references fraktum_home_private.versions(version)
);
create table fraktum_home_private.head (
  singleton boolean primary key default true check (singleton),
  version integer references fraktum_home_private.versions(version)
);
insert into fraktum_home_private.head (version) values (null);

alter table fraktum_home_private.admins enable row level security;
alter table fraktum_home_private.versions enable row level security;
alter table fraktum_home_private.head enable row level security;
revoke all on all tables in schema fraktum_home_private from public, anon, authenticated;

create function fraktum_home_private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
     and coalesce(auth.jwt()->>'is_anonymous', 'false') <> 'true'
     and exists (select 1 from fraktum_home_private.admins where user_id = auth.uid())
$$;

create function fraktum_home_private.asset_name(value text)
returns boolean language sql immutable set search_path = '' as $$
  select value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|webp)$'
$$;

create function fraktum_home_private.can_read_asset(asset text)
returns boolean language sql stable security definer set search_path = '' as $$
  select fraktum_home_private.is_admin() or exists (
    select 1
    from fraktum_home_private.head h
    join fraktum_home_private.versions v using (version)
    cross join lateral jsonb_path_query(v.layout, '$.*.*.asset') p(value)
    where p.value = to_jsonb(asset)
  )
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fraktum-home-layout', 'fraktum-home-layout', false, 5242880, array['image/png', 'image/webp']);

-- Extra restrictive policies also protect this bucket in installations with broad permissive policies.
create policy fraktum_home_restrict_read on storage.objects as restrictive for select to public
using (bucket_id <> 'fraktum-home-layout' or (select fraktum_home_private.can_read_asset(name)));

create policy fraktum_home_allow_read on storage.objects for select to anon, authenticated
using (bucket_id = 'fraktum-home-layout');

create policy fraktum_home_restrict_insert on storage.objects as restrictive for insert to public
with check (bucket_id <> 'fraktum-home-layout' or (
  (select fraktum_home_private.is_admin()) and fraktum_home_private.asset_name(name)
));

create policy fraktum_home_allow_insert on storage.objects for insert to authenticated
with check (bucket_id = 'fraktum-home-layout');

create policy fraktum_home_immutable_update on storage.objects as restrictive for update to public
using (bucket_id <> 'fraktum-home-layout') with check (bucket_id <> 'fraktum-home-layout');

create policy fraktum_home_immutable_delete on storage.objects as restrictive for delete to public
using (bucket_id <> 'fraktum-home-layout');

create function fraktum_home_private.validate_document(doc jsonb)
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
      elsif element.key not in ('heading','play','inventory','market','shop','clubs','profile','settings','pass','news')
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

create function fraktum_home_private.current_layout()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('version', v.version, 'layout', v.layout)
  from fraktum_home_private.head h join fraktum_home_private.versions v using (version)
$$;

create function fraktum_home_private.history(before_version integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not fraktum_home_private.is_admin() then
    raise exception 'Требуются права администратора редактора' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(revision) order by revision.version desc), '[]'::jsonb) from (
    select version, created_at, restored_from from fraktum_home_private.versions
    where before_version is null or version < before_version
    order by version desc limit 25
  ) revision);
end;
$$;

create function fraktum_home_private.write_layout(expected_version integer, document jsonb, source_version integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  current_version integer;
  next_version integer;
begin
  if not fraktum_home_private.is_admin() then
    raise exception 'Требуются права администратора редактора' using errcode = '42501';
  end if;
  select coalesce(version, 0) into current_version from fraktum_home_private.head for update;
  if expected_version is distinct from current_version then
    raise exception 'Опубликована более новая версия. Загрузите её перед публикацией.' using errcode = '40001';
  end if;
  if source_version is not null then
    select layout into strict document from fraktum_home_private.versions where version = source_version;
  end if;
  perform fraktum_home_private.validate_document(document);
  next_version := current_version + 1;
  insert into fraktum_home_private.versions (version, layout, author, restored_from)
  values (next_version, document, auth.uid(), source_version);
  update fraktum_home_private.head set version = next_version;
  return next_version;
end;
$$;

-- Only these invoker wrappers are exposed by PostgREST. The private schema must not be exposed.
create function public.fraktum_home_current() returns jsonb language sql stable set search_path = ''
as $$ select fraktum_home_private.current_layout() $$;
create function public.fraktum_home_can_edit() returns boolean language sql stable set search_path = ''
as $$ select fraktum_home_private.is_admin() $$;
create function public.fraktum_home_history(before_version integer default null) returns jsonb language sql stable set search_path = ''
as $$ select fraktum_home_private.history(before_version) $$;
create function public.fraktum_home_publish(expected_version integer, document jsonb) returns integer language sql set search_path = ''
as $$ select fraktum_home_private.write_layout(expected_version, document, null) $$;
create function public.fraktum_home_restore(expected_version integer, source_version integer) returns integer language sql set search_path = ''
as $$ select fraktum_home_private.write_layout(expected_version, null, source_version) $$;

revoke all on all functions in schema fraktum_home_private from public, anon, authenticated;
grant execute on function fraktum_home_private.current_layout(), fraktum_home_private.can_read_asset(text),
  fraktum_home_private.asset_name(text), fraktum_home_private.is_admin() to anon, authenticated;
grant execute on function fraktum_home_private.history(integer),
  fraktum_home_private.write_layout(integer, jsonb, integer) to authenticated;

revoke all on function public.fraktum_home_current(), public.fraktum_home_can_edit(), public.fraktum_home_history(integer),
  public.fraktum_home_publish(integer, jsonb), public.fraktum_home_restore(integer, integer) from public, anon, authenticated;
grant execute on function public.fraktum_home_current() to anon, authenticated;
grant execute on function public.fraktum_home_can_edit(), public.fraktum_home_history(integer),
  public.fraktum_home_publish(integer, jsonb), public.fraktum_home_restore(integer, integer) to authenticated;
commit;
