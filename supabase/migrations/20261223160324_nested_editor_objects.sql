begin;

alter function fraktum_home_private.validate_screen_document(jsonb, text[]) rename to validate_screen_document_v1;

create function fraktum_home_private.validate_screen_document(doc jsonb, allowed_ids text[])
returns void language plpgsql set search_path = '' as $$
declare
  variant text;
  element record;
  field record;
  item jsonb;
  scene jsonb;
  parent text;
  visited text[];
  number_value numeric;
  filename text;
  asset_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|webp)$';
  id_re constant text := '^(?:(?:tx-(?:background|border|before|after)-)?(?:ui-[a-z0-9_.-]{1,146}|[a-z][a-z0-9-]{0,40})|(?:dec|group)-[0-9a-f-]{36})$';
begin
  if doc->'schema' = '1'::jsonb then
    perform fraktum_home_private.validate_screen_document_v1(doc, allowed_ids);
    return;
  end if;
  if jsonb_typeof(doc) is distinct from 'object' or pg_column_size(doc) > 131072
     or doc->'schema' is distinct from '2'::jsonb
     or (select count(*) from jsonb_object_keys(doc)) <> 3 then
    raise exception 'Недопустимый формат макета' using errcode = '22023';
  end if;
  foreach variant in array array['desktop','compact'] loop
    scene := doc->variant;
    if jsonb_typeof(scene) is distinct from 'object' or (select count(*) from jsonb_object_keys(scene)) > 200 then
      raise exception 'Недопустимый набор слоёв' using errcode = '22023';
    end if;
    for element in select * from jsonb_each(scene) loop
      item := element.value;
      if jsonb_typeof(item) is distinct from 'object' or element.key !~ id_re or not (
         element.key = any(allowed_ids) or element.key ~ '^(ui|tx|dec|group)-')
         or item - array['x','y','width','height','layer','opacity','rotation',
           'asset','parent','group','locked','hidden','fit','padding','margin','source'] <> '{}'::jsonb then
        raise exception 'Неизвестный объект или его свойство' using errcode = '22023';
      end if;
      for field in select * from (values
        ('x', -4096, 4096), ('y', -4096, 4096), ('width', 1, 4096), ('height', 1, 4096),
        ('layer', -100, 100), ('opacity', 0, 100), ('rotation', -360, 360),
        ('padding', 0, 256), ('margin', 0, 256)
      ) bounds(key, lo, hi) loop
        if field.key in ('padding','margin') and not item ? field.key then continue; end if;
        if jsonb_typeof(item->field.key) is distinct from 'number' then
          raise exception 'Свойство слоя должно быть числом' using errcode = '22023';
        end if;
        number_value := (item->>field.key)::numeric;
        if number_value <> trunc(number_value) or number_value not between field.lo and field.hi then
          raise exception 'Свойство слоя вне допустимого диапазона' using errcode = '22023';
        end if;
      end loop;
      if (item ? 'locked' and jsonb_typeof(item->'locked') <> 'boolean')
         or (item ? 'hidden' and jsonb_typeof(item->'hidden') <> 'boolean')
         or (item ? 'fit' and coalesce(item->>'fit','') not in ('stretch','cover','contain','repeat'))
         or (element.key like 'group-%' and item->'group' is distinct from 'true'::jsonb)
         or (element.key not like 'group-%' and item ? 'group') then
        raise exception 'Недопустимый параметр слоя' using errcode = '22023';
      end if;
      if element.key like 'dec-%' then
        if (item ? 'asset') = (item ? 'source') then
          raise exception 'У изображения должен быть один источник' using errcode = '22023';
        end if;
      elsif item ?| array['asset','source'] then
        raise exception 'Недопустимый источник слоя' using errcode = '22023';
      end if;
      if item ? 'source' and (coalesce(item->>'source','') !~ id_re or item->>'source' ~ '^(dec|group)-') then
        raise exception 'Недопустимый исходный слой' using errcode = '22023';
      end if;
      if item ? 'asset' then
        filename := item->>'asset';
        if coalesce(filename,'') !~ asset_re or not exists (
          select 1 from storage.objects where bucket_id = 'fraktum-home-layout'
            and name = filename
            and metadata->>'mimetype' = case when filename like '%.png' then 'image/png' else 'image/webp' end
        ) then
          raise exception 'Изображение отсутствует в хранилище TatNet' using errcode = '22023';
        end if;
      end if;
      if item ? 'parent' and jsonb_typeof(item->'parent') not in ('null','string') then
        raise exception 'Недопустимый родитель слоя' using errcode = '22023';
      end if;
      parent := item->>'parent';
      visited := array[element.key];
      while parent is not null loop
        if parent !~ id_re or parent like 'tx-%' or parent = any(visited) then
          raise exception 'Недопустимый родитель или цикл в иерархии' using errcode = '22023';
        end if;
        visited := array_append(visited, parent);
        parent := scene->parent->>'parent';
      end loop;
    end loop;
  end loop;
end;
$$;

revoke all on function fraktum_home_private.validate_screen_document(jsonb, text[]) from public, anon, authenticated;
revoke all on function fraktum_home_private.validate_screen_document_v1(jsonb, text[]) from public, anon, authenticated;
notify pgrst, 'reload schema';
commit;
