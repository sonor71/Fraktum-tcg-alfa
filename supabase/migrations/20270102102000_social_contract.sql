begin;
-- Keep the existing RPC signature, grants, ownership paths and verified duel writer.
create or replace function fraktum_social_private.act(p_action text,p_target uuid,p_text text,p_offset integer,p_ids uuid[],p_expected_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  item fraktum_social_private.catalog;
  other uuid;
  request record;
  faces jsonb;
  cards jsonb := '[]'::jsonb;
  changed integer;
  start_row int := greatest(least(coalesce(p_offset,0),100000),0);
begin
  if me is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' or me is distinct from p_expected_user then
    raise insufficient_privilege using message='Сеанс TatNet недействителен';
  end if;
  if not exists(select 1 from public.profiles where id=me) then
    raise insufficient_privilege using message='PROFILE_REQUIRED';
  end if;
  if not exists(select 1 from fraktum_social_private.tcg_players where user_id=me) then
    insert into fraktum_social_private.tcg_players(user_id) values(me) on conflict do nothing;
  end if;
  case p_action
  when 'deck_choices' then return fraktum_social_private.deck_choices(me);
  when 'save_deck' then return fraktum_social_private.save_deck(me,p_ids);
  when 'cosmetics' then
    return jsonb_build_object(
      'test_buy',exists(select 1 from fraktum_social_private.cosmetic_testers where user_id=me),
      'frame_id',(select frame_id from public.fraktum_profile_cosmetics where user_id=me),
      'rank_id',coalesce((select rank_id from public.fraktum_profile_cosmetics where user_id=me),'player'),
      'owned',coalesce((select jsonb_agg(item_id order by item_id) from (
      select item_id from fraktum_social_private.entitlements where user_id=me
      union all select frame_id from public.fraktum_profile_frames where user_id=me
    ) as owned_items),'[]'::jsonb),
      'avatar_id',(select avatar_id from public.fraktum_profile_cosmetics where user_id=me),
      'back_id',(select back_id from public.fraktum_profile_cosmetics where user_id=me),
      'bio',coalesce((select public_bio from public.fraktum_profile_cosmetics where user_id=me),''));
  when 'equip' then
    select c.* into item from fraktum_social_private.catalog c where c.id=p_text;
    if not found or (not item.is_free and not exists(select 1 from fraktum_social_private.entitlements e where e.user_id=me and e.item_id=p_text)
      and not (item.kind='frame' and exists(select 1 from public.fraktum_profile_frames f where f.user_id=me and f.frame_id=p_text))) then
      raise insufficient_privilege using message='Предмет не принадлежит игроку';
    end if;
    if item.kind='frame' then
      perform public.fraktum_equip_profile_frame(item.id);
    elsif item.kind='avatar' then
      insert into public.fraktum_profile_cosmetics(user_id,avatar_id) values(me,nullif(item.id,'launcher-avatar'))
        on conflict(user_id) do update set avatar_id=excluded.avatar_id;
    else
      insert into public.fraktum_profile_cosmetics(user_id,back_id) values(me,nullif(item.id,'default-back'))
        on conflict(user_id) do update set back_id=excluded.back_id;
    end if;
    return to_jsonb(item.id);
  when 'bio' then
    if p_text is null or char_length(p_text)>140 then raise invalid_parameter_value; end if;
    insert into public.fraktum_profile_cosmetics(user_id,public_bio) values(me,btrim(p_text))
      on conflict(user_id) do update set public_bio=excluded.public_bio;
    return to_jsonb(btrim(p_text));
  when 'faces' then
    if coalesce(cardinality(p_ids),0)>120 then raise invalid_parameter_value; end if;
    return fraktum_social_private.public_faces(p_ids);
  when 'friends' then
    return fraktum_social_private.people_state(me);
  when 'presence' then
    insert into fraktum_social_private.presence(user_id,seen_at) values(me,statement_timestamp())
      on conflict(user_id) do update set seen_at=excluded.seen_at
      where presence.seen_at < excluded.seen_at - interval '20 seconds';
    return 'true'::jsonb;
  when 'search' then
    if p_text is null or char_length(btrim(p_text)) not between 1 and 64 then raise invalid_parameter_value; end if;
    update fraktum_social_private.tcg_players set last_search=clock_timestamp()
      where user_id=me and (last_search is null or last_search<=clock_timestamp()-interval '500 milliseconds');
    if not found then raise exception using errcode='P0001',message='SEARCH_RATE_LIMIT'; end if;
    return fraktum_social_private.public_faces(array(
      select p.id from public.profiles p join fraktum_social_private.tcg_players t on t.user_id=p.id
      where p.id<>me and t.searchable and
        (strpos(lower(coalesce(p.display_name,'')),lower(btrim(p_text)))>0
         or strpos(lower(coalesce(p.username,'')),lower(btrim(p_text)))>0)
      order by lower(coalesce(p.display_name,p.username,'')),p.id limit 15));
  when 'leaderboard' then
    if p_text is null or p_text not in ('wins','power') then raise invalid_parameter_value; end if;
    return fraktum_social_private.ranking(p_text,me,start_row);
  when 'player' then
    if not exists(select 1 from fraktum_social_private.tcg_players where user_id=p_target) then return null; end if;
    select v into faces from jsonb_array_elements(fraktum_social_private.public_faces(array[p_target])) v;
    if faces is null then return null; end if;
    if to_regclass('fraktum_econ.card_instances') is not null then
      execute 'select coalesce(jsonb_agg(jsonb_build_object(''base_id'', c.base_id, ''serial'',c.serial_label,''foil'',c.foil)
        order by s.slot),''[]''::jsonb) from fraktum_social_private.showcase s join fraktum_econ.card_instances c
        on c.id=s.card_id and c.owner_id=s.user_id where s.user_id=$1' into cards using p_target;
    end if;
    return faces||jsonb_build_object('bio',coalesce((select public_bio from public.fraktum_profile_cosmetics where user_id=p_target),''),
      'valid_deck',coalesce((select valid from fraktum_social_private.active_decks where user_id=p_target),false),
      'score',coalesce((select score from fraktum_social_private.active_decks where user_id=p_target and valid),0),
      'formula_published',exists(select 1 from fraktum_social_private.rarity_formula where published),
      'stats',(select to_jsonb(r) from fraktum_social_private.duel_ranking() r where r.player=p_target),'showcase',cards);
  when 'showcase_choices' then
    if to_regclass('fraktum_econ.card_instances') is null then return jsonb_build_object('available',false); end if;
    execute 'select jsonb_build_object(''available'',true,''selected'',coalesce((select jsonb_agg(card_id order by slot) from fraktum_social_private.showcase s
      join fraktum_econ.card_instances c on c.id=s.card_id and c.owner_id=s.user_id where s.user_id=$1),''[]''::jsonb),
      ''cards'',coalesce((select jsonb_agg(q order by q.serial) from (select id,base_id,serial_label as serial
        from fraktum_econ.card_instances owned where owner_id=$1
        order by exists(select 1 from fraktum_social_private.showcase s where s.user_id=$1 and s.card_id=owned.id) desc,
          obtained_at desc,id limit 100) q),''[]''::jsonb))' into cards using me;
    return cards;
  when 'showcase' then
    if to_regclass('fraktum_econ.card_instances') is null then raise insufficient_privilege; end if;
    if p_ids is null or cardinality(p_ids)>3 or cardinality(p_ids)<>(select count(distinct v) from unnest(p_ids) v) then raise invalid_parameter_value; end if;
    perform 1 from public.profiles where id=me for update;
    execute 'select count(*) from fraktum_econ.card_instances where owner_id=$1 and id=any($2)' into changed using me,p_ids;
    if changed<>cardinality(p_ids) then raise insufficient_privilege; end if;
    delete from fraktum_social_private.showcase where user_id=me;
    insert into fraktum_social_private.showcase select me,n,card_id from unnest(p_ids) with ordinality u(card_id,n);
    return 'true'::jsonb;
  when 'request','remove','accept','reject','cancel' then
    if p_action='request' and not exists(select 1 from fraktum_social_private.tcg_players
         where user_id=p_target and searchable) then raise insufficient_privilege; end if;
    if p_action in ('request','remove') then other:=p_target;
    else
      select r.* into request from public.friend_requests r where id=p_target and status='pending' and me in (from_id,to_id);
      if not found then raise insufficient_privilege; end if;
      other:=case when request.from_id=me then request.to_id else request.from_id end;
    end if;
    if other is null or other=me or not exists(select 1 from public.profiles where id=other) then raise invalid_parameter_value; end if;
    perform pg_advisory_xact_lock(hashtextextended(least(me,other)::text||greatest(me,other)::text,403));
    case p_action
    when 'request' then
      if exists(select 1 from public.friends where user_id=me and friend_id=other)
        or exists(select 1 from public.friend_requests where status='pending' and
          ((from_id=me and to_id=other) or (from_id=other and to_id=me))) then return 'false'::jsonb; end if;
      insert into public.friend_requests(from_id,to_id,status) values(me,other,'pending')
        on conflict(from_id,to_id) do update set status='pending',responded_at=null,created_at=now();
    when 'remove' then
      delete from public.friends where (user_id=me and friend_id=other) or (user_id=other and friend_id=me);
    when 'accept' then
      if request.to_id<>me then raise insufficient_privilege; end if;
      return to_jsonb(public.accept_friend_request(p_target));
    when 'reject' then
      update public.friend_requests set status='rejected',responded_at=now()
        where id=p_target and to_id=me and status='pending';
      if not found then raise insufficient_privilege; end if;
    when 'cancel' then
      delete from public.friend_requests where id=p_target and from_id=me and status='pending';
      if not found then raise insufficient_privilege; end if;
    end case;
    return 'true'::jsonb;
  else raise invalid_parameter_value;
  end case;
end $$;

notify pgrst, 'reload schema';
commit;
