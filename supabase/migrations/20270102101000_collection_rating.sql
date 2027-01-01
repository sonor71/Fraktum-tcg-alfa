begin;

-- Only the game definition's slot and expected rarity. No issue, ownership or market data is imported.
-- The server economy must also recognize a definition and agree with its rarity.
create table fraktum_social_private.deck_rules (
  singleton boolean primary key default true check(singleton),
  main_count integer not null, max_characters integer not null, max_bonus integer not null,
  definitions jsonb not null
);
create table fraktum_social_private.rarity_formula (
  version integer primary key,
  published boolean not null default false,
  points jsonb not null,
  foil numeric not null check(foil>1),
  serial_first numeric not null check(serial_first>1),
  serial_top_ten numeric not null check(serial_top_ten>1 and serial_top_ten<serial_first),
  serial_top_hundred numeric not null check(serial_top_hundred>1 and serial_top_hundred<serial_top_ten)
);
create unique index rarity_single_published on fraktum_social_private.rarity_formula(published) where published;

-- A single active selection per account. Keep the UUIDs private, including on invalidation.
create table fraktum_social_private.active_decks (
  user_id uuid primary key references fraktum_social_private.tcg_players(user_id) on delete cascade,
  ids uuid[] not null,
  valid boolean not null default false,
  score numeric,
  formula_version integer,
  saved_at timestamptz not null default now()
);
create index active_decks_instances on fraktum_social_private.active_decks using gin(ids);
alter table fraktum_social_private.deck_rules enable row level security;
alter table fraktum_social_private.rarity_formula enable row level security;
alter table fraktum_social_private.active_decks enable row level security;
revoke all on fraktum_social_private.deck_rules, fraktum_social_private.rarity_formula,
  fraktum_social_private.active_decks from public,anon,authenticated;

-- Draft only. A deployment must expressly approve the multipliers before publishing.
insert into fraktum_social_private.rarity_formula
  (version,points,foil,serial_first,serial_top_ten,serial_top_hundred)
values (1,'{"common":1,"rare":2,"epic":3,"mythic":4,"legendary":5,"chromatic":6,"exotic":7,"divine":8,"forgotten":9,"archaic":10}',
  1.25,1.50,1.25,1.10);

-- The release snapshot is checked against cards.json and deckRules.ts by the client tests.
insert into fraktum_social_private.deck_rules(main_count,max_characters,max_bonus,definitions)
values (20,1,4, $definitions$
{
  "energy_sword":["main","rare"],
  "sandstorm":["main","rare"],
  "shadow_sword":["main","common"],
  "magician":["main","common"],
  "elven_sword":["main","rare"],
  "hunter":["main","common"],
  "spherical_lightning":["main","exotic"],
  "valkyrie":["main","common"],
  "thunderer":["main","mythic"],
  "thunderbolts":["main","common"],
  "warlock":["main","mythic"],
  "excalibur":["main","exotic"],
  "fire":["main","common"],
  "ice":["main","common"],
  "brian":["character","legendary"],
  "sam":["character","epic"],
  "felix":["character","legendary"],
  "hand_of_god":["main","divine"],
  "seventy_one":["main","epic"],
  "time_of_reckoning":["main","chromatic"],
  "dragon_eye":["main","epic"],
  "wood_vines":["main","common"],
  "tree_of_life":["main","legendary"],
  "caduceus":["main","exotic"],
  "book_knowledge":["main","rare"],
  "oracle":["main","legendary"],
  "reverse_heart":["main","mythic"],
  "double_speed":["main","rare"],
  "reverse":["main","chromatic"],
  "fifteen_sixteen":["main","legendary"],
  "crystal_of_time":["bonus","chromatic"],
  "phoenix_feather":["bonus","legendary"],
  "amulet_of_old_sage":["main","mythic"],
  "hyper_night":["main","chromatic"],
  "shield_hope":["main","epic"],
  "legendary_messenger":["main","legendary"],
  "seal_of_forgotten_souls":["main","mythic"],
  "psychological_disorder":["main","rare"],
  "unrequited_love":["main","epic"],
  "armor_of_chaos":["main","common"],
  "titan_eye":["main","mythic"],
  "Stun_Gun":["main","legendary"],
  "elite_knight":["main","epic"],
  "hero_silhouette":["main","legendary"],
  "healing":["main","common"],
  "prime":["main","legendary"],
  "clean_sheet":["main","legendary"],
  "tsunami":["main","mythic"],
  "ice_boulders":["main","rare"],
  "omega":["main","common"],
  "origin_shard":["main","rare"],
  "oreon":["main","common"],
  "spear_tribesman":["main","common"],
  "conjurer":["main","mythic"],
  "revolver":["main","common"],
  "shadow_assassin":["main","mythic"],
  "static_pilgrim":["main","rare"],
  "ten_thousand_volts":["main","mythic"],
  "king_peleus":["main","epic"],
  "betrayal":["main","rare"],
  "velvet_tide":["main","epic"],
  "primordial_tree":["main","mythic"],
  "black_archive":["main","mythic"],
  "dawnless_winter":["main","mythic"],
  "ashen_blade":["main","rare"],
  "ashen_halo":["main","mythic"],
  "ember_imp":["main","common"],
  "fire_raven":["main","rare"],
  "furnace_breath":["main","common"],
  "heart_of_the_caldera":["main","legendary"],
  "lava":["main","rare"],
  "reliquary_of_the_war_sun":["main","legendary"],
  "volcano":["main","epic"],
  "frost_shard":["main","common"],
  "frozen_pulpit":["main","epic"],
  "frozen_sentinel":["main","rare"],
  "ice_needle":["main","common"],
  "permafrost_fracture":["main","rare"],
  "queen_of_frost_bridges":["main","legendary"],
  "seal_of_white_silence":["main","epic"],
  "snow_wanderer":["main","common"],
  "arc_snare":["main","rare"],
  "charge_spike":["main","common"],
  "last_city_conductor":["main","mythic"],
  "meridian_arc_spear":["main","legendary"],
  "prism_felix":["character","exotic"],
  "spark_beetle":["main","common"],
  "storm_raptor":["main","epic"],
  "stormborn_crown":["main","legendary"],
  "stormglass_relay":["main","epic"],
  "buried_obelisk":["main","legendary"],
  "caravan_of_the_last_night":["main","epic"],
  "devouring_dune":["main","rare"],
  "dune_scout":["main","common"],
  "glass_scorpion":["main","rare"],
  "king_of_sand_tombs":["main","legendary"],
  "mirage_well":["main","rare"],
  "sun_scarab":["main","common"],
  "entropy":["main","exotic"],
  "king_nem":["main","legendary"],
  "ray_of_creation":["main","forgotten"],
  "wardens_hourglass":["main","epic"]
}$definitions$);

create function fraktum_social_private.economy_ready() returns boolean
language sql stable set search_path = '' as $$
  select count(*)=8 from pg_catalog.pg_attribute
  where not attisdropped and (
    (attrelid=to_regclass('fraktum_econ.card_instances') and attname in ('id','owner_id','base_id','foil','serial','serial_label'))
    or (attrelid=to_regclass('fraktum_econ.catalog') and attname in ('id','rarity'))
  )
$$;

create function fraktum_social_private.calculate_deck(p_user uuid, p_ids uuid[])
returns table(valid boolean, score numeric, formula_version integer)
language plpgsql stable set search_path = '' as $$
declare
  rules fraktum_social_private.deck_rules;
  formula fraktum_social_private.rarity_formula;
  result record;
begin
  valid:=false;
  select * into strict rules from fraktum_social_private.deck_rules where singleton;
  select * into formula from fraktum_social_private.rarity_formula where published;
  formula_version:=formula.version;
  if p_ids is null or cardinality(p_ids) not between rules.main_count and rules.main_count+rules.max_characters+rules.max_bonus
    or not fraktum_social_private.economy_ready() then return next; return; end if;
  select count(*) as n, count(distinct c.base_id) as distinct_cards,
    count(*) filter(where rules.definitions->c.base_id->>0='main') as mains,
    count(*) filter(where rules.definitions->c.base_id->>0='character') as heroes,
    count(*) filter(where rules.definitions->c.base_id->>0='bonus') as bonuses,
    avg((formula.points->>d.rarity)::numeric * (case when c.foil then formula.foil else 1 end) *
      (case when c.serial=1 then formula.serial_first when c.serial<=10 then formula.serial_top_ten
        when c.serial<=100 then formula.serial_top_hundred else 1 end)) as average,
    count(*) filter(where formula.points->>d.rarity is not null) as scored
  into result
  from fraktum_econ.card_instances c join fraktum_econ.catalog d on d.id=c.base_id
  where c.owner_id=p_user and c.id=any(p_ids) and c.serial>0 and c.foil is not null
    and d.rarity=rules.definitions->c.base_id->>1;
  valid:=result.n=cardinality(p_ids) and result.n=result.distinct_cards
    and result.mains=rules.main_count and result.heroes<=rules.max_characters
    and result.bonuses<=rules.max_bonus and result.mains+result.heroes+result.bonuses=result.n;
  if valid and result.scored=result.n then score:=result.average; end if;
  return next;
end $$;

create function fraktum_social_private.refresh_deck(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare selection uuid[];
begin
  select ids into selection from fraktum_social_private.active_decks where user_id=p_user for update;
  if not found then return; end if;
  update fraktum_social_private.active_decks a set valid=r.valid,score=r.score,formula_version=r.formula_version
    from fraktum_social_private.calculate_deck(p_user,selection) r where a.user_id=p_user;
end $$;

create function fraktum_social_private.refresh_all_decks() returns void
language plpgsql security definer set search_path = '' as $$
declare player uuid;
begin
  for player in select user_id from fraktum_social_private.active_decks order by user_id loop
    perform fraktum_social_private.refresh_deck(player);
  end loop;
end $$;

create function fraktum_social_private.deck_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare player uuid;
begin
  if tg_table_name='card_instances' and tg_op='INSERT' then
    for player in select user_id from fraktum_social_private.active_decks
      where ids && array(select id from inserted_instances) order by user_id loop
      perform fraktum_social_private.refresh_deck(player);
    end loop;
  elsif tg_table_name='card_instances' and tg_op<>'TRUNCATE' then
    for player in select user_id from fraktum_social_private.active_decks
      where ids && array[old.id] order by user_id loop
      perform fraktum_social_private.refresh_deck(player);
    end loop;
  else
    perform fraktum_social_private.refresh_all_decks();
  end if;
  return null;
end $$;
create trigger formula_recalculate after insert or update or delete or truncate on fraktum_social_private.rarity_formula
  for each statement execute function fraktum_social_private.deck_change();
create trigger rules_recalculate after update or delete on fraktum_social_private.deck_rules
  for each statement execute function fraktum_social_private.deck_change();

-- Run again after installing the economy if it was absent during migration.
create function fraktum_social_private.attach_deck_economy() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not fraktum_social_private.economy_ready() then return false; end if;
  if not exists (select 1 from pg_catalog.pg_trigger where tgrelid='fraktum_econ.card_instances'::regclass
      and tgname='fraktum_deck_transfer') then
    create trigger fraktum_deck_transfer after update of owner_id,base_id,serial,foil,id or delete on fraktum_econ.card_instances
      for each row execute function fraktum_social_private.deck_change();
    create trigger fraktum_deck_restore after insert on fraktum_econ.card_instances
      referencing new table as inserted_instances for each statement execute function fraktum_social_private.deck_change();
    create trigger fraktum_deck_truncate after truncate on fraktum_econ.card_instances
      for each statement execute function fraktum_social_private.deck_change();
    create trigger fraktum_deck_catalog after insert or update or delete or truncate on fraktum_econ.catalog
      for each statement execute function fraktum_social_private.deck_change();
  end if;
  perform fraktum_social_private.refresh_all_decks();
  return true;
end $$;
select fraktum_social_private.attach_deck_economy();

create function fraktum_social_private.deck_choices(me uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  if not fraktum_social_private.economy_ready() then return jsonb_build_object('available',false); end if;
  return jsonb_build_object('available',true,
    'valid',coalesce((select valid from fraktum_social_private.active_decks where user_id=me),false),
    'selected',coalesce((select to_jsonb(ids) from fraktum_social_private.active_decks where user_id=me),'[]'::jsonb),
    'cards',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'base_id',c.base_id,'serial',c.serial_label,'foil',c.foil)
      order by c.base_id,c.serial) from fraktum_econ.card_instances c
      join fraktum_econ.catalog d on d.id=c.base_id cross join fraktum_social_private.deck_rules r
      where c.owner_id=me and c.serial>0 and c.foil is not null and d.rarity=r.definitions->c.base_id->>1),'[]'::jsonb));
end $$;

create function fraktum_social_private.save_deck(me uuid, selection uuid[]) returns jsonb
language plpgsql set search_path = '' as $$
declare result record;
begin
  if selection is null then raise invalid_parameter_value; end if;
  if cardinality(selection)=0 then
    delete from fraktum_social_private.active_decks where user_id=me;
    return jsonb_build_object('valid',false,'score',0);
  end if;
  if not fraktum_social_private.economy_ready() or not exists (select 1 from pg_catalog.pg_trigger
      where tgrelid=to_regclass('fraktum_econ.card_instances') and tgname='fraktum_deck_transfer' and tgenabled in ('O','A'))
    then raise object_not_in_prerequisite_state using message='DECK_UNAVAILABLE'; end if;
  if cardinality(selection)>(select main_count+max_bonus+max_characters from fraktum_social_private.deck_rules)
    then raise invalid_parameter_value; end if;
  -- Serialize saves for an account. A transfer cannot race ownership validation or the saved score.
  perform 1 from fraktum_social_private.tcg_players where user_id=me for update;
  perform 1 from fraktum_econ.card_instances where owner_id=me and id=any(selection) order by id for share;
  select * into result from fraktum_social_private.calculate_deck(me,selection);
  if not result.valid then raise invalid_parameter_value using message='INVALID_DECK'; end if;
  insert into fraktum_social_private.active_decks(user_id,ids,valid,score,formula_version)
    values(me,selection,true,result.score,result.formula_version)
    on conflict(user_id) do update set ids=excluded.ids, valid=excluded.valid,score=excluded.score,
      formula_version=excluded.formula_version,saved_at=now();
  return to_jsonb(result);
end $$;

create function fraktum_social_private.ranking(metric text, me uuid, start_row int)
returns jsonb language sql stable set search_path = '' as $$
  with scores as (
    select r.*,coalesce(a.valid,false) as valid_deck,case when a.valid then a.score else 0 end as score,
      row_number() over(order by case when metric='power' then coalesce(a.score,0) else r.wins end desc,r.player) as position
    from fraktum_social_private.duel_ranking() r left join fraktum_social_private.active_decks a on a.user_id=r.player
  ), ranked as materialized (
    select player,wins,losses,games,position as place,valid_deck,score from scores
  ), selected as (select * from ranked order by place limit 25 offset start_row)
  select jsonb_build_object('status',case when metric='power' and not exists(
      select 1 from fraktum_social_private.rarity_formula where published) then 'awaiting_formula' else 'ready' end,
    'total',(select count(*) from ranked),'me',(select to_jsonb(r) from ranked r where player=me),
    'rows',coalesce((select jsonb_agg(to_jsonb(r)||f.value order by r.place) from selected r join
      jsonb_array_elements(fraktum_social_private.public_faces(array(select player from selected))) f
        on (f.value->>'id')::uuid=r.player),'[]'::jsonb))
$$;

revoke all on function fraktum_social_private.economy_ready(),fraktum_social_private.calculate_deck(uuid,uuid[]),
  fraktum_social_private.refresh_deck(uuid),fraktum_social_private.refresh_all_decks(),
  fraktum_social_private.deck_change(),fraktum_social_private.attach_deck_economy(),
  fraktum_social_private.deck_choices(uuid),fraktum_social_private.save_deck(uuid,uuid[]),
  fraktum_social_private.ranking(text,uuid,int) from public,anon,authenticated,service_role;
commit;
