begin;

create schema fraktum_econ;
revoke all on schema fraktum_econ from public, anon, authenticated, service_role;
alter default privileges in schema fraktum_econ revoke execute on functions from public;

-- Only the database owner enables issuance after the legacy serial reservations are in place.
create table fraktum_econ.control (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into fraktum_econ.control default values;

create table fraktum_econ.accounts (
  user_id uuid primary key references auth.users(id),
  coins bigint not null default 300 check (coins >= 0),
  premium bigint not null default 10 check (premium >= 0),
  xp bigint not null default 0 check (xp >= 0),
  pass_xp bigint not null default 0 check (pass_xp >= 0),
  wins bigint not null default 0 check (wins >= 0),
  revision bigint not null default 0 check (revision >= 0)
);

create table fraktum_econ.rarities (
  rarity text primary key,
  weight integer not null check (weight > 0),
  foil_per_10000 integer not null check (foil_per_10000 between 0 and 10000)
);

create table fraktum_econ.catalog (
  id text primary key,
  title text not null,
  rarity text not null references fraktum_econ.rarities,
  prefix text not null unique check (prefix ~ '^[A-Z0-9]{3}-[0-9]{3}$')
);

create table fraktum_econ.pack_catalog (
  id text primary key,
  coin_price integer not null check (coin_price > 0)
);

create table fraktum_econ.pack_pool (
  pack_id text references fraktum_econ.pack_catalog,
  base_id text references fraktum_econ.catalog,
  primary key (pack_id, base_id)
);

create table fraktum_econ.pack_instances (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references fraktum_econ.accounts,
  pack_id text not null references fraktum_econ.pack_catalog,
  source text not null check (source in ('shop', 'pass')),
  obtained_at timestamptz not null default transaction_timestamp(),
  opened_at timestamptz,
  receipt jsonb,
  check ((opened_at is null) = (receipt is null))
);
create index pack_instances_owner on fraktum_econ.pack_instances(owner_id, obtained_at);

create table fraktum_econ.serial_counters (
  base_id text primary key references fraktum_econ.catalog,
  last_serial bigint not null default 0 check (last_serial >= 0)
);

create table fraktum_econ.card_instances (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references fraktum_econ.accounts,
  base_id text not null references fraktum_econ.catalog,
  serial bigint not null check (serial > 0),
  serial_label text not null unique,
  foil boolean not null,
  origin text not null,
  obtained_at timestamptz not null default transaction_timestamp(),
  unique (base_id, serial)
);
create index card_instances_owner on fraktum_econ.card_instances(owner_id, obtained_at);

create table fraktum_econ.pass_rewards (
  level integer primary key check (level between 1 and 30),
  reward jsonb not null
);
create table fraktum_econ.pass_claims (
  owner_id uuid references fraktum_econ.accounts,
  level integer references fraktum_econ.pass_rewards,
  receipt jsonb not null,
  primary key (owner_id, level)
);
create table fraktum_econ.discs (
  owner_id uuid references fraktum_econ.accounts,
  disc_id integer check (disc_id between 1 and 10),
  primary key (owner_id, disc_id)
);
create table fraktum_econ.ledger (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references fraktum_econ.accounts,
  operation text not null,
  reason text not null,
  operation_key text not null,
  resource_delta jsonb not null,
  subject text,
  receipt jsonb not null,
  occurred_at timestamptz not null default transaction_timestamp(),
  unique (owner_id, operation_key)
);
create index ledger_owner_time on fraktum_econ.ledger(owner_id, occurred_at);

create table fraktum_econ.preferences (
  owner_id uuid primary key references auth.users(id),
  revision bigint not null check (revision > 0),
  updated_at timestamptz not null default transaction_timestamp(),
  data jsonb not null
);

do $$
declare t text;
begin
  for t in select tablename from pg_catalog.pg_tables where schemaname = 'fraktum_econ' loop
    execute format('alter table fraktum_econ.%I enable row level security', t);
  end loop;
end;
$$;
revoke all on all tables in schema fraktum_econ from public, anon, authenticated, service_role;

-- Catalog snapshot. Parity with the original JS catalog is checked in Vitest.
do $seed_sql$
declare seed jsonb := $catalog$
{
  "cards": [
    {
      "id": "energy_sword",
      "title": "Energy Sword",
      "rarity": "rare",
      "prefix": "ENS-031"
    },
    {
      "id": "sandstorm",
      "title": "Sandstorm",
      "rarity": "rare",
      "prefix": "SND-015"
    },
    {
      "id": "shadow_sword",
      "title": "Shadow Sword",
      "rarity": "common",
      "prefix": "SHS-021"
    },
    {
      "id": "magician",
      "title": "Magician",
      "rarity": "common",
      "prefix": "MAG-026"
    },
    {
      "id": "elven_sword",
      "title": "Elven Sword",
      "rarity": "rare",
      "prefix": "EFS-027"
    },
    {
      "id": "hunter",
      "title": "Hunter",
      "rarity": "common",
      "prefix": "HNT-028"
    },
    {
      "id": "spherical_lightning",
      "title": "Spherical Lightning",
      "rarity": "exotic",
      "prefix": "LBL-035"
    },
    {
      "id": "valkyrie",
      "title": "Valkyrie",
      "rarity": "common",
      "prefix": "VLK-040"
    },
    {
      "id": "thunderer",
      "title": "Thunderer",
      "rarity": "mythic",
      "prefix": "THD-041"
    },
    {
      "id": "thunderbolts",
      "title": "Thunderbolts",
      "rarity": "common",
      "prefix": "THN-044"
    },
    {
      "id": "warlock",
      "title": "Warlock",
      "rarity": "mythic",
      "prefix": "WRL-046"
    },
    {
      "id": "excalibur",
      "title": "Excalibur",
      "rarity": "exotic",
      "prefix": "EXC-047"
    },
    {
      "id": "fire",
      "title": "Fire",
      "rarity": "common",
      "prefix": "FIR-048"
    },
    {
      "id": "ice",
      "title": "Ice",
      "rarity": "common",
      "prefix": "ICE-049"
    },
    {
      "id": "brian",
      "title": "Brian",
      "rarity": "legendary",
      "prefix": "BRN-022"
    },
    {
      "id": "sam",
      "title": "Sam",
      "rarity": "epic",
      "prefix": "SAM-032"
    },
    {
      "id": "felix",
      "title": "Felix",
      "rarity": "legendary",
      "prefix": "FLX-033"
    },
    {
      "id": "hand_of_god",
      "title": "Hand of God",
      "rarity": "divine",
      "prefix": "HOG-034"
    },
    {
      "id": "seventy_one",
      "title": "Seventy One",
      "rarity": "epic",
      "prefix": "SVN-071"
    },
    {
      "id": "time_of_reckoning",
      "title": "Time of Reckoning",
      "rarity": "chromatic",
      "prefix": "TOR-019"
    },
    {
      "id": "dragon_eye",
      "title": "Dragon Eye",
      "rarity": "epic",
      "prefix": "DRE-012"
    },
    {
      "id": "wood_vines",
      "title": "Wood Vines",
      "rarity": "common",
      "prefix": "WLV-013"
    },
    {
      "id": "tree_of_life",
      "title": "Tree of Life",
      "rarity": "legendary",
      "prefix": "TOL-018"
    },
    {
      "id": "caduceus",
      "title": "Caduceus",
      "rarity": "exotic",
      "prefix": "CAD-031"
    },
    {
      "id": "book_knowledge",
      "title": "Book Knowledge",
      "rarity": "rare",
      "prefix": "BOK-037"
    },
    {
      "id": "oracle",
      "title": "Oracle",
      "rarity": "legendary",
      "prefix": "ORC-004"
    },
    {
      "id": "reverse_heart",
      "title": "Reverse Heart",
      "rarity": "mythic",
      "prefix": "RVH-017"
    },
    {
      "id": "double_speed",
      "title": "2X",
      "rarity": "rare",
      "prefix": "DBL-009"
    },
    {
      "id": "reverse",
      "title": "Reverse",
      "rarity": "chromatic",
      "prefix": "RVS-030"
    },
    {
      "id": "fifteen_sixteen",
      "title": "15-16",
      "rarity": "legendary",
      "prefix": "FST-045"
    },
    {
      "id": "crystal_of_time",
      "title": "Crystal of Time",
      "rarity": "chromatic",
      "prefix": "TMC-023"
    },
    {
      "id": "phoenix_feather",
      "title": "Phoenix Feather",
      "rarity": "legendary",
      "prefix": "PHF-042"
    },
    {
      "id": "amulet_of_old_sage",
      "title": "Amulet of Old Sage",
      "rarity": "mythic",
      "prefix": "AOS-025"
    },
    {
      "id": "hyper_night",
      "title": "Hyper Night",
      "rarity": "chromatic",
      "prefix": "HYN-007"
    },
    {
      "id": "shield_hope",
      "title": "Shield of Hope",
      "rarity": "epic",
      "prefix": "SOH-014"
    },
    {
      "id": "legendary_messenger",
      "title": "Legendary Messenger",
      "rarity": "legendary",
      "prefix": "LGV-024"
    },
    {
      "id": "seal_of_forgotten_souls",
      "title": "Seal of the Forgotten Souls",
      "rarity": "mythic",
      "prefix": "SFS-029"
    },
    {
      "id": "psychological_disorder",
      "title": "Psychological Disorder",
      "rarity": "rare",
      "prefix": "PSD-036"
    },
    {
      "id": "unrequited_love",
      "title": "Unrequited Love",
      "rarity": "epic",
      "prefix": "URL-038"
    },
    {
      "id": "armor_of_chaos",
      "title": "Armor of Chaos",
      "rarity": "common",
      "prefix": "CHA-039"
    },
    {
      "id": "titan_eye",
      "title": "Titan Eye",
      "rarity": "mythic",
      "prefix": "TTE-043"
    },
    {
      "id": "Stun_Gun",
      "title": "Stun Gun",
      "rarity": "legendary",
      "prefix": "SGU-050"
    },
    {
      "id": "elite_knight",
      "title": "Elite Knight",
      "rarity": "epic",
      "prefix": "EKN-051"
    },
    {
      "id": "hero_silhouette",
      "title": "Hero Silhouette",
      "rarity": "legendary",
      "prefix": "HSL-052"
    },
    {
      "id": "healing",
      "title": "Healing",
      "rarity": "common",
      "prefix": "HLG-053"
    },
    {
      "id": "prime",
      "title": "Prime",
      "rarity": "legendary",
      "prefix": "PRM-054"
    },
    {
      "id": "clean_sheet",
      "title": "Clean Sheet",
      "rarity": "legendary",
      "prefix": "CLS-055"
    },
    {
      "id": "tsunami",
      "title": "Tsunami",
      "rarity": "mythic",
      "prefix": "TSU-056"
    },
    {
      "id": "ice_boulders",
      "title": "Ice Boulders",
      "rarity": "rare",
      "prefix": "IBG-057"
    },
    {
      "id": "omega",
      "title": "Omega",
      "rarity": "common",
      "prefix": "OMG-058"
    },
    {
      "id": "origin_shard",
      "title": "Origin Shard",
      "rarity": "rare",
      "prefix": "OSH-059"
    },
    {
      "id": "oreon",
      "title": "Oreon",
      "rarity": "common",
      "prefix": "ORE-060"
    },
    {
      "id": "spear_tribesman",
      "title": "Spear Tribesman",
      "rarity": "common",
      "prefix": "STB-061"
    },
    {
      "id": "conjurer",
      "title": "Conjurer",
      "rarity": "mythic",
      "prefix": "CNJ-062"
    },
    {
      "id": "revolver",
      "title": "Revolver",
      "rarity": "common",
      "prefix": "RVR-063"
    },
    {
      "id": "shadow_assassin",
      "title": "Shadow Assassin",
      "rarity": "mythic",
      "prefix": "SAS-064"
    },
    {
      "id": "static_pilgrim",
      "title": "Static Pilgrim",
      "rarity": "rare",
      "prefix": "STP-065"
    },
    {
      "id": "ten_thousand_volts",
      "title": "Ten Thousand Volts",
      "rarity": "mythic",
      "prefix": "TTV-066"
    },
    {
      "id": "king_peleus",
      "title": "King Peleus",
      "rarity": "epic",
      "prefix": "KPL-067"
    },
    {
      "id": "betrayal",
      "title": "Betrayal",
      "rarity": "rare",
      "prefix": "BTY-068"
    },
    {
      "id": "velvet_tide",
      "title": "Velvet Tide",
      "rarity": "epic",
      "prefix": "VTD-069"
    },
    {
      "id": "primordial_tree",
      "title": "Primordial Tree",
      "rarity": "mythic",
      "prefix": "PDT-070"
    },
    {
      "id": "black_archive",
      "title": "Black Archive",
      "rarity": "mythic",
      "prefix": "BAR-071"
    },
    {
      "id": "dawnless_winter",
      "title": "Dawnless Winter",
      "rarity": "mythic",
      "prefix": "DWN-072"
    },
    {
      "id": "ashen_blade",
      "title": "Ashen Blade",
      "rarity": "rare",
      "prefix": "SNV-101"
    },
    {
      "id": "ashen_halo",
      "title": "Ashen Halo",
      "rarity": "mythic",
      "prefix": "SNV-102"
    },
    {
      "id": "ember_imp",
      "title": "Ember imp",
      "rarity": "common",
      "prefix": "SNV-103"
    },
    {
      "id": "fire_raven",
      "title": "Fire Raven",
      "rarity": "rare",
      "prefix": "SNV-104"
    },
    {
      "id": "furnace_breath",
      "title": "furnace breath",
      "rarity": "common",
      "prefix": "SNV-105"
    },
    {
      "id": "heart_of_the_caldera",
      "title": "Heart of the Caldera",
      "rarity": "legendary",
      "prefix": "SNV-106"
    },
    {
      "id": "lava",
      "title": "Lava",
      "rarity": "rare",
      "prefix": "SNV-107"
    },
    {
      "id": "reliquary_of_the_war_sun",
      "title": "Reliquary of the War Sun",
      "rarity": "legendary",
      "prefix": "SNV-108"
    },
    {
      "id": "volcano",
      "title": "Volcano",
      "rarity": "epic",
      "prefix": "SNV-109"
    },
    {
      "id": "frost_shard",
      "title": "Frost Shard",
      "rarity": "common",
      "prefix": "SNV-110"
    },
    {
      "id": "frozen_pulpit",
      "title": "Frozen Pulpit",
      "rarity": "epic",
      "prefix": "SNV-111"
    },
    {
      "id": "frozen_sentinel",
      "title": "Frozen Sentinel",
      "rarity": "rare",
      "prefix": "SNV-112"
    },
    {
      "id": "ice_needle",
      "title": "Ice Needle",
      "rarity": "common",
      "prefix": "SNV-113"
    },
    {
      "id": "permafrost_fracture",
      "title": "Permafrost Fracture",
      "rarity": "rare",
      "prefix": "SNV-114"
    },
    {
      "id": "queen_of_frost_bridges",
      "title": "Queen of Frost Bridges",
      "rarity": "legendary",
      "prefix": "SNV-115"
    },
    {
      "id": "seal_of_white_silence",
      "title": "Seal of White Silence",
      "rarity": "epic",
      "prefix": "SNV-116"
    },
    {
      "id": "snow_wanderer",
      "title": "Snow Wanderer",
      "rarity": "common",
      "prefix": "SNV-117"
    },
    {
      "id": "arc_snare",
      "title": "Arc Snare",
      "rarity": "rare",
      "prefix": "SNV-118"
    },
    {
      "id": "charge_spike",
      "title": "Charge Spike",
      "rarity": "common",
      "prefix": "SNV-119"
    },
    {
      "id": "last_city_conductor",
      "title": "Last City Conductor",
      "rarity": "mythic",
      "prefix": "SNV-120"
    },
    {
      "id": "meridian_arc_spear",
      "title": "Meridian Arc Spear",
      "rarity": "legendary",
      "prefix": "SNV-121"
    },
    {
      "id": "prism_felix",
      "title": "Prism Felix",
      "rarity": "exotic",
      "prefix": "SNV-122"
    },
    {
      "id": "spark_beetle",
      "title": "Spark Beetle",
      "rarity": "common",
      "prefix": "SNV-123"
    },
    {
      "id": "storm_raptor",
      "title": "Storm Raptor",
      "rarity": "epic",
      "prefix": "SNV-124"
    },
    {
      "id": "stormborn_crown",
      "title": "Stormborn Crown",
      "rarity": "legendary",
      "prefix": "SNV-125"
    },
    {
      "id": "stormglass_relay",
      "title": "Stormglass Relay",
      "rarity": "epic",
      "prefix": "SNV-126"
    },
    {
      "id": "buried_obelisk",
      "title": "Buried Obelisk",
      "rarity": "legendary",
      "prefix": "SNV-127"
    },
    {
      "id": "caravan_of_the_last_night",
      "title": "Caravan of the Last Night",
      "rarity": "epic",
      "prefix": "SNV-128"
    },
    {
      "id": "devouring_dune",
      "title": "Devouring Dune",
      "rarity": "rare",
      "prefix": "SNV-129"
    },
    {
      "id": "dune_scout",
      "title": "Dune Scout",
      "rarity": "common",
      "prefix": "SNV-130"
    },
    {
      "id": "glass_scorpion",
      "title": "Glass Scorpion",
      "rarity": "rare",
      "prefix": "SNV-131"
    },
    {
      "id": "king_of_sand_tombs",
      "title": "King of Sand Tombs",
      "rarity": "legendary",
      "prefix": "SNV-132"
    },
    {
      "id": "mirage_well",
      "title": "Mirage Well",
      "rarity": "rare",
      "prefix": "SNV-133"
    },
    {
      "id": "sun_scarab",
      "title": "Sun Scarab",
      "rarity": "common",
      "prefix": "SNV-134"
    },
    {
      "id": "entropy",
      "title": "Entropy",
      "rarity": "exotic",
      "prefix": "SNV-135"
    },
    {
      "id": "king_nem",
      "title": "King NEM",
      "rarity": "legendary",
      "prefix": "SNV-136"
    },
    {
      "id": "ray_of_creation",
      "title": "Ray of Creation",
      "rarity": "forgotten",
      "prefix": "SNV-137"
    },
    {
      "id": "wardens_hourglass",
      "title": "Wardens Hourglass",
      "rarity": "epic",
      "prefix": "SNV-138"
    }
  ],
  "packs": [
    {
      "id": "egypt",
      "price": 100,
      "pool": [
        "oracle",
        "caduceus",
        "sandstorm",
        "dragon_eye",
        "amulet_of_old_sage",
        "time_of_reckoning",
        "book_knowledge",
        "buried_obelisk",
        "caravan_of_the_last_night",
        "devouring_dune",
        "dune_scout",
        "glass_scorpion",
        "king_of_sand_tombs",
        "mirage_well",
        "sun_scarab"
      ]
    },
    {
      "id": "ice",
      "price": 100,
      "pool": [
        "ice",
        "titan_eye",
        "shield_hope",
        "double_speed",
        "wood_vines",
        "tree_of_life",
        "crystal_of_time",
        "ice_boulders",
        "dawnless_winter",
        "frost_shard",
        "frozen_pulpit",
        "frozen_sentinel",
        "ice_needle",
        "permafrost_fracture",
        "queen_of_frost_bridges",
        "seal_of_white_silence",
        "snow_wanderer"
      ]
    },
    {
      "id": "void",
      "price": 120,
      "pool": [
        "warlock",
        "fifteen_sixteen",
        "reverse_heart",
        "shadow_sword",
        "hyper_night",
        "reverse",
        "psychological_disorder",
        "unrequited_love",
        "seal_of_forgotten_souls",
        "brian",
        "shadow_assassin",
        "black_archive",
        "entropy",
        "king_nem"
      ]
    },
    {
      "id": "electric",
      "price": 100,
      "pool": [
        "thunderbolts",
        "Stun_Gun",
        "spherical_lightning",
        "energy_sword",
        "thunderer",
        "seventy_one",
        "felix",
        "crystal_of_time",
        "static_pilgrim",
        "ten_thousand_volts",
        "arc_snare",
        "charge_spike",
        "last_city_conductor",
        "meridian_arc_spear",
        "prism_felix",
        "spark_beetle",
        "storm_raptor",
        "stormborn_crown",
        "stormglass_relay"
      ]
    },
    {
      "id": "flame",
      "price": 100,
      "pool": [
        "fire",
        "excalibur",
        "phoenix_feather",
        "hand_of_god",
        "legendary_messenger",
        "valkyrie",
        "ashen_blade",
        "ashen_halo",
        "ember_imp",
        "fire_raven",
        "furnace_breath",
        "heart_of_the_caldera",
        "lava",
        "reliquary_of_the_war_sun",
        "volcano"
      ]
    },
    {
      "id": "normal",
      "price": 80,
      "pool": [
        "energy_sword",
        "sandstorm",
        "shadow_sword",
        "magician",
        "elven_sword",
        "hunter",
        "spherical_lightning",
        "valkyrie",
        "thunderer",
        "thunderbolts",
        "warlock",
        "excalibur",
        "fire",
        "ice",
        "brian",
        "sam",
        "felix",
        "hand_of_god",
        "seventy_one",
        "time_of_reckoning",
        "dragon_eye",
        "wood_vines",
        "tree_of_life",
        "caduceus",
        "book_knowledge",
        "oracle",
        "reverse_heart",
        "double_speed",
        "reverse",
        "fifteen_sixteen",
        "crystal_of_time",
        "phoenix_feather",
        "amulet_of_old_sage",
        "hyper_night",
        "shield_hope",
        "legendary_messenger",
        "seal_of_forgotten_souls",
        "psychological_disorder",
        "unrequited_love",
        "armor_of_chaos",
        "titan_eye",
        "Stun_Gun",
        "elite_knight",
        "hero_silhouette",
        "healing",
        "prime",
        "clean_sheet",
        "tsunami",
        "ice_boulders",
        "omega",
        "origin_shard",
        "oreon",
        "spear_tribesman",
        "conjurer",
        "revolver",
        "shadow_assassin",
        "static_pilgrim",
        "ten_thousand_volts",
        "king_peleus",
        "betrayal",
        "velvet_tide",
        "primordial_tree",
        "black_archive",
        "dawnless_winter",
        "ashen_blade",
        "ashen_halo",
        "ember_imp",
        "fire_raven",
        "furnace_breath",
        "heart_of_the_caldera",
        "lava",
        "reliquary_of_the_war_sun",
        "volcano",
        "frost_shard",
        "frozen_pulpit",
        "frozen_sentinel",
        "ice_needle",
        "permafrost_fracture",
        "queen_of_frost_bridges",
        "seal_of_white_silence",
        "snow_wanderer",
        "arc_snare",
        "charge_spike",
        "last_city_conductor",
        "meridian_arc_spear",
        "prism_felix",
        "spark_beetle",
        "storm_raptor",
        "stormborn_crown",
        "stormglass_relay",
        "buried_obelisk",
        "caravan_of_the_last_night",
        "devouring_dune",
        "dune_scout",
        "glass_scorpion",
        "king_of_sand_tombs",
        "mirage_well",
        "sun_scarab",
        "entropy",
        "king_nem",
        "ray_of_creation",
        "wardens_hourglass"
      ]
    }
  ],
  "rewards": [
    {
      "level": 1,
      "reward": {
        "kind": "coins",
        "amount": 100
      }
    },
    {
      "level": 2,
      "reward": {
        "kind": "coins",
        "amount": 200
      }
    },
    {
      "level": 3,
      "reward": {
        "kind": "premium",
        "amount": 25
      }
    },
    {
      "level": 4,
      "reward": {
        "kind": "card",
        "rarity": "rare"
      }
    },
    {
      "level": 5,
      "reward": {
        "kind": "coins",
        "amount": 500
      }
    },
    {
      "level": 6,
      "reward": {
        "kind": "premium",
        "amount": 50
      }
    },
    {
      "level": 7,
      "reward": {
        "kind": "card",
        "rarity": "epic"
      }
    },
    {
      "level": 8,
      "reward": {
        "kind": "coins",
        "amount": 750
      }
    },
    {
      "level": 9,
      "reward": {
        "kind": "premium",
        "amount": 75
      }
    },
    {
      "level": 10,
      "reward": {
        "kind": "card",
        "rarity": "mythic"
      }
    },
    {
      "level": 11,
      "reward": {
        "kind": "pack",
        "packId": "normal"
      }
    },
    {
      "level": 12,
      "reward": {
        "kind": "chest"
      }
    },
    {
      "level": 13,
      "reward": {
        "kind": "coins",
        "amount": 300
      }
    },
    {
      "level": 14,
      "reward": {
        "kind": "pack",
        "packId": "ice"
      }
    },
    {
      "level": 15,
      "reward": {
        "kind": "card",
        "rarity": "epic"
      }
    },
    {
      "level": 16,
      "reward": {
        "kind": "premium",
        "amount": 100
      }
    },
    {
      "level": 17,
      "reward": {
        "kind": "chest"
      }
    },
    {
      "level": 18,
      "reward": {
        "kind": "pack",
        "packId": "flame"
      }
    },
    {
      "level": 19,
      "reward": {
        "kind": "coins",
        "amount": 500
      }
    },
    {
      "level": 20,
      "reward": {
        "kind": "pack",
        "packId": "electric"
      }
    },
    {
      "level": 21,
      "reward": {
        "kind": "chest"
      }
    },
    {
      "level": 22,
      "reward": {
        "kind": "pack",
        "packId": "void"
      }
    },
    {
      "level": 23,
      "reward": {
        "kind": "card",
        "rarity": "legendary"
      }
    },
    {
      "level": 24,
      "reward": {
        "kind": "coins",
        "amount": 750
      }
    },
    {
      "level": 25,
      "reward": {
        "kind": "chest"
      }
    },
    {
      "level": 26,
      "reward": {
        "kind": "pack",
        "packId": "egypt"
      }
    },
    {
      "level": 27,
      "reward": {
        "kind": "premium",
        "amount": 125
      }
    },
    {
      "level": 28,
      "reward": {
        "kind": "pack",
        "packId": "normal"
      }
    },
    {
      "level": 29,
      "reward": {
        "kind": "chest"
      }
    },
    {
      "level": 30,
      "reward": {
        "kind": "card",
        "rarity": "mythic"
      }
    }
  ],
  "rarities": [
    {
      "rarity": "common",
      "weight": 5500,
      "foil": 250
    },
    {
      "rarity": "rare",
      "weight": 2800,
      "foil": 200
    },
    {
      "rarity": "epic",
      "weight": 1000,
      "foil": 150
    },
    {
      "rarity": "mythic",
      "weight": 400,
      "foil": 100
    },
    {
      "rarity": "legendary",
      "weight": 180,
      "foil": 70
    },
    {
      "rarity": "chromatic",
      "weight": 50,
      "foil": 60
    },
    {
      "rarity": "exotic",
      "weight": 40,
      "foil": 50
    },
    {
      "rarity": "divine",
      "weight": 20,
      "foil": 35
    },
    {
      "rarity": "forgotten",
      "weight": 8,
      "foil": 20
    },
    {
      "rarity": "archaic",
      "weight": 2,
      "foil": 10
    }
  ]
}
$catalog$;
begin
  insert into fraktum_econ.rarities
  select rarity, weight, foil from jsonb_to_recordset(seed->'rarities') as x(rarity text, weight integer, foil integer);
  insert into fraktum_econ.catalog
  select id, title, rarity, prefix from jsonb_to_recordset(seed->'cards') as x(id text, title text, rarity text, prefix text);
  insert into fraktum_econ.pack_catalog
  select id, price from jsonb_to_recordset(seed->'packs') as x(id text, price integer);
  insert into fraktum_econ.pack_pool
  select id, jsonb_array_elements_text(pool) from jsonb_to_recordset(seed->'packs') as x(id text, pool jsonb);
  insert into fraktum_econ.pass_rewards
  select level, reward from jsonb_to_recordset(seed->'rewards') as x(level integer, reward jsonb);
  insert into fraktum_econ.serial_counters(base_id) select id from fraktum_econ.catalog;
end;
$seed_sql$;

create function fraktum_econ.immutable_serial() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.id, new.base_id, new.serial, new.serial_label, new.foil) is distinct from
     (old.id, old.base_id, old.serial, old.serial_label, old.foil) then
    raise exception 'IMMUTABLE_CARD_IDENTITY';
  end if;
  return new;
end;
$$;
create trigger immutable_card_identity before update on fraktum_econ.card_instances
for each row execute function fraktum_econ.immutable_serial();

create function fraktum_econ.require_enabled() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from fraktum_econ.control where singleton and enabled) then
    raise exception 'ECONOMY_DISABLED' using errcode = '55000';
  end if;
end;
$$;

create function fraktum_econ.ensure_account(p_user uuid) returns void
language plpgsql set search_path = '' as $$
begin
  insert into fraktum_econ.accounts(user_id) values (p_user) on conflict do nothing;
  if found then
    insert into fraktum_econ.ledger(owner_id, operation, reason, operation_key, resource_delta, receipt)
    values (p_user, 'initialize', 'starter balance', 'initialize',
      '{"coins":300,"premium":10}', '{}');
  end if;
end;
$$;

-- Use the random bytes in a v4 UUID. Rejection sampling avoids modulo bias.
create function fraktum_econ.roll(p_bound integer) returns integer
language plpgsql volatile strict set search_path = '' as $$
declare
  bytes bytea;
  sample bigint;
begin
  if p_bound <= 0 then raise exception 'INVALID_RANDOM_BOUND'; end if;
  loop
    bytes := uuid_send(gen_random_uuid());
    sample := get_byte(bytes, 0)::bigint * 16777216 + get_byte(bytes, 1) * 65536 +
      get_byte(bytes, 2) * 256 + get_byte(bytes, 3);
    if sample < 4294967296 - 4294967296 % p_bound then
      return (sample % p_bound)::integer;
    end if;
  end loop;
end;
$$;

create function fraktum_econ.pick(p_cards text[]) returns text
language sql volatile strict set search_path = '' as $$
  select p_cards[1 + fraktum_econ.roll(cardinality(p_cards))];
$$;

create function fraktum_econ.by_rarity(p_rarity text) returns text
language sql volatile set search_path = '' as $$
  select fraktum_econ.pick(array_agg(id order by id))
  from fraktum_econ.catalog where rarity = p_rarity;
$$;

create function fraktum_econ.draw_pack(p_pack text) returns text[]
language plpgsql volatile set search_path = '' as $$
declare
  drawn text[] := '{}';
  total integer;
  selected_rarity text;
  roll_value integer;
  r record;
begin
  for slot in 1..5 loop
    select sum(a.weight)::integer into total
    from fraktum_econ.rarities a
    where exists (select 1 from fraktum_econ.pack_pool p join fraktum_econ.catalog c on c.id = p.base_id
      where p.pack_id = p_pack and c.rarity = a.rarity and c.id <> all(drawn));
    if total is null then raise exception 'PACK_POOL_TOO_SMALL'; end if;
    roll_value := fraktum_econ.roll(total);
    for r in select a.rarity, a.weight from fraktum_econ.rarities a
      where exists (select 1 from fraktum_econ.pack_pool p join fraktum_econ.catalog c on c.id = p.base_id
        where p.pack_id = p_pack and c.rarity = a.rarity and c.id <> all(drawn))
      order by a.rarity loop
      roll_value := roll_value - r.weight;
      if roll_value < 0 then selected_rarity := r.rarity; exit; end if;
    end loop;
    drawn := array_append(drawn, (
      select fraktum_econ.pick(array_agg(c.id order by c.id)) from fraktum_econ.pack_pool p
      join fraktum_econ.catalog c on c.id = p.base_id
      where p.pack_id = p_pack and c.rarity = selected_rarity and c.id <> all(drawn)
    ));
  end loop;
  return drawn;
end;
$$;

create function fraktum_econ.mint(p_user uuid, p_base text, p_origin text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  n bigint;
  code text;
  odds integer;
  card fraktum_econ.card_instances;
begin
  select c.prefix, r.foil_per_10000 into strict code, odds
  from fraktum_econ.catalog c join fraktum_econ.rarities r using (rarity) where c.id = p_base;
  update fraktum_econ.serial_counters set last_serial = last_serial + 1
    where base_id = p_base returning last_serial into strict n;
  insert into fraktum_econ.card_instances(owner_id, base_id, serial, serial_label, foil, origin)
  values (p_user, p_base, n, code || '-' || lpad(n::text, greatest(6, length(n::text)), '0'),
    fraktum_econ.roll(10000) < odds, p_origin)
  returning * into card;
  return to_jsonb(card) - 'owner_id';
end;
$$;

create function fraktum_econ.snapshot(p_user uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'user_id', a.user_id, 'revision', a.revision, 'coins', a.coins, 'premium', a.premium,
    'xp', a.xp, 'pass_xp', a.pass_xp, 'wins', a.wins,
    'cards', coalesce((select jsonb_agg(to_jsonb(c) - 'owner_id' order by c.obtained_at desc, c.id)
      from fraktum_econ.card_instances c where c.owner_id = p_user), '[]'),
    'packs', coalesce((select jsonb_agg(to_jsonb(p) - 'owner_id' - 'opened_at' - 'receipt' order by p.obtained_at desc, p.id)
      from fraktum_econ.pack_instances p where p.owner_id = p_user and p.opened_at is null), '[]'),
    'opened_packs', (select count(*) from fraktum_econ.pack_instances p where p.owner_id = p_user and p.opened_at is not null),
    'claims', coalesce((select jsonb_object_agg(c.level, c.receipt)
      from fraktum_econ.pass_claims c where c.owner_id = p_user), '{}'),
    'discs', coalesce((select jsonb_agg(d.disc_id order by d.disc_id)
      from fraktum_econ.discs d where d.owner_id = p_user), '[]')
  ) from fraktum_econ.accounts a where a.user_id = p_user;
$$;

create function public.fraktum_economy(
  p_action text, p_pack text default null, p_id uuid default null, p_level integer default null,
  p_expected_user uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  account fraktum_econ.accounts;
  op_key text;
  prior fraktum_econ.ledger;
  purchased fraktum_econ.pack_instances;
  price integer;
  pack_uuid uuid;
  reward jsonb;
  v_receipt jsonb;
  delta jsonb := '{}';
  subject text;
  picked text[];
  base text;
  issued jsonb := '[]';
  coins_delta integer := 0;
  premium_delta integer := 0;
  chest_roll integer;
  available_discs integer[];
  disc integer;
  drop_result jsonb;
  minted jsonb;
  card_rarity text;
begin
  if actor is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;

  if p_expected_user is not null and p_expected_user <> actor then raise exception 'AUTH_CHANGED' using errcode = '42501'; end if;

  case p_action
    when 'state' then
      if p_pack is not null or p_id is not null or p_level is not null then raise exception 'INVALID_ARGUMENTS'; end if;
    when 'buy_pack' then
      if p_pack is null or length(p_pack) > 32 or p_id is null or p_level is not null then raise exception 'INVALID_ARGUMENTS'; end if;
      op_key := 'buy:' || p_id;
    when 'open_pack' then
      if p_id is null or p_pack is not null or p_level is not null then raise exception 'INVALID_ARGUMENTS'; end if;
      op_key := 'open:' || p_id;
    when 'claim_pass' then
      if p_level is null or p_level not between 1 and 30 or p_id is not null or p_pack is not null then raise exception 'INVALID_ARGUMENTS'; end if;
      op_key := 'pass:' || p_level;
    else raise exception 'INVALID_ACTION';
  end case;

  perform fraktum_econ.require_enabled();
  perform fraktum_econ.ensure_account(actor);
  if p_action = 'state' then
    return jsonb_build_object('state', fraktum_econ.snapshot(actor));
  end if;

  select * into strict account from fraktum_econ.accounts where user_id = actor for update;
  select * into prior from fraktum_econ.ledger where owner_id = actor and operation_key = op_key;
  if found then
    if p_action = 'buy_pack' and prior.receipt->>'packId' is distinct from p_pack then
      raise exception 'IDEMPOTENCY_CONFLICT';
    end if;
    return jsonb_build_object('state', fraktum_econ.snapshot(actor), 'result', prior.receipt);
  end if;

  case p_action
    when 'buy_pack' then
      select coin_price into price from fraktum_econ.pack_catalog where id = p_pack;
      if not found then raise exception 'UNKNOWN_PACK'; end if;
      if account.coins < price then raise exception 'INSUFFICIENT_COINS'; end if;
      coins_delta := -price;
      insert into fraktum_econ.pack_instances(owner_id, pack_id, source) values (actor, p_pack, 'shop') returning id into pack_uuid;
      subject := pack_uuid::text;
      v_receipt := jsonb_build_object('packId', p_pack, 'packInstanceId', pack_uuid);
      delta := jsonb_build_object('packs', 1, 'packId', pack_uuid);

    when 'open_pack' then
      select * into purchased from fraktum_econ.pack_instances where id = p_id and owner_id = actor;
      if not found then raise exception 'PACK_NOT_AVAILABLE'; end if;
      if purchased.opened_at is not null then
        return jsonb_build_object('state', fraktum_econ.snapshot(actor), 'result', purchased.receipt);
      end if;
      picked := fraktum_econ.draw_pack(purchased.pack_id);
      -- Acquire counter locks in the same order for every multi-card issue.
      perform base_id from fraktum_econ.serial_counters where base_id = any(picked)
        order by base_id for update;
      foreach base in array picked loop
        issued := issued || jsonb_build_array(fraktum_econ.mint(actor, base, purchased.pack_id));
      end loop;
      v_receipt := jsonb_build_object('packInstanceId', p_id, 'cards', issued);
      update fraktum_econ.pack_instances set opened_at = transaction_timestamp(), receipt = v_receipt
        where id = p_id;
      subject := p_id::text;
      delta := jsonb_build_object('packs', -1, 'cards', jsonb_array_length(issued));

    when 'claim_pass' then
      if p_level > 1 + account.pass_xp / 100 then raise exception 'PASS_LEVEL_LOCKED'; end if;
      select r.reward into strict reward from fraktum_econ.pass_rewards r where r.level = p_level;
      case reward->>'kind'
        when 'coins' then coins_delta := (reward->>'amount')::integer;
        when 'premium' then premium_delta := (reward->>'amount')::integer;
        when 'card' then
          minted := fraktum_econ.mint(actor, fraktum_econ.by_rarity(reward->>'rarity'), 'battle-pass');
        when 'pack' then
          insert into fraktum_econ.pack_instances(owner_id, pack_id, source) values (actor, reward->>'packId', 'pass')
            returning id into pack_uuid;
          delta := jsonb_build_object('packs', 1, 'packId', pack_uuid);
        when 'chest' then
          chest_roll := fraktum_econ.roll(100);
          if chest_roll < 40 then
            coins_delta := (array[150, 250, 400, 600])[1 + fraktum_econ.roll(4)];
          elsif chest_roll < 75 then
            card_rarity := (array['rare', 'epic', 'mythic'])[1 + fraktum_econ.roll(3)];
            base := fraktum_econ.by_rarity(card_rarity);
            if base is null then coins_delta := 250;
            else
              minted := fraktum_econ.mint(actor, base, 'battle-pass-chest');
              drop_result := (select jsonb_build_object('kind', 'card', 'rarity', c.rarity,
                'cardTitle', c.title, 'cardBaseId', c.id) from fraktum_econ.catalog c where c.id = base);
            end if;
          else
            select array_agg(n order by n) into available_discs from generate_series(1,10) n
              where not exists (select 1 from fraktum_econ.discs d where d.owner_id = actor and d.disc_id = n);
            if available_discs is null then coins_delta := 250;
            else
              disc := available_discs[1 + fraktum_econ.roll(cardinality(available_discs))];
              insert into fraktum_econ.discs(owner_id, disc_id) values (actor, disc);
              drop_result := jsonb_build_object('kind', 'disc', 'discId', disc);
              delta := jsonb_build_object('discs', 1, 'discId', disc);
            end if;
          end if;
          if coins_delta > 0 then drop_result := jsonb_build_object('kind', 'coins', 'amount', coins_delta); end if;
        else raise exception 'INVALID_PASS_CONFIGURATION';
      end case;
      if minted is not null then delta := delta || jsonb_build_object('cards', 1, 'cardId', minted->'id'); end if;
      v_receipt := jsonb_strip_nulls(jsonb_build_object('level', p_level, 'card', minted, 'chestDrop', drop_result, 'packInstanceId', pack_uuid));
      insert into fraktum_econ.pass_claims(owner_id, level, receipt) values (actor, p_level, v_receipt);
      subject := p_level::text;
  end case;

  update fraktum_econ.accounts set coins = coins + coins_delta, premium = premium + premium_delta,
    revision = revision + 1 where user_id = actor;
  insert into fraktum_econ.ledger(owner_id, operation, reason, operation_key, resource_delta, subject, receipt)
    values (actor, p_action, case p_action when 'buy_pack' then 'pack purchase' when 'open_pack' then 'pack contents' else 'FRAKTUM PASS reward' end,
      op_key, delta || jsonb_build_object('coins', coins_delta, 'premium', premium_delta), subject, v_receipt);
  return jsonb_build_object('state', fraktum_econ.snapshot(actor), 'result', v_receipt);
end;
$$;

-- Only a trusted adjudicator may call this. The existing room winner is client-supplied.
create function public.fraktum_record_verified_match(p_user uuid, p_match uuid, p_outcome text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  xp_delta integer;
  coins_delta integer;
  op_key text := 'match:' || p_match;
  recorded text;
begin
  if p_user is null or p_match is null or p_outcome is null or p_outcome not in ('win', 'loss', 'draw') then
    raise exception 'INVALID_MATCH_RESULT';
  end if;
  perform fraktum_econ.require_enabled();
  perform fraktum_econ.ensure_account(p_user);
  perform 1 from fraktum_econ.accounts where user_id = p_user for update;
  select receipt->>'outcome' into recorded from fraktum_econ.ledger where owner_id = p_user and operation_key = op_key;
  if found then
    if recorded is distinct from p_outcome then raise exception 'MATCH_RESULT_CONFLICT'; end if;
    return;
  end if;
  xp_delta := case p_outcome when 'win' then 120 when 'draw' then 60 else 24 end;
  coins_delta := case p_outcome when 'win' then 50 when 'draw' then 25 else 10 end;
  update fraktum_econ.accounts set coins = coins + coins_delta, xp = xp + xp_delta,
    pass_xp = pass_xp + xp_delta, wins = wins + (p_outcome = 'win')::integer, revision = revision + 1
    where user_id = p_user;
  insert into fraktum_econ.ledger(owner_id, operation, reason, operation_key, resource_delta, subject, receipt)
    values (p_user, 'verified_match', 'adjudicated match reward', op_key,
      jsonb_build_object('coins', coins_delta, 'xp', xp_delta, 'pass_xp', xp_delta, 'wins', (p_outcome = 'win')::integer),
      p_match::text, jsonb_build_object('outcome', p_outcome));
end;
$$;

create function public.fraktum_preferences(p_expected bigint default null, p_data jsonb default null, p_expected_user uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  saved fraktum_econ.preferences;
  item record;
begin
  if actor is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_expected_user is not null and p_expected_user <> actor then raise exception 'AUTH_CHANGED' using errcode = '42501'; end if;
  perform fraktum_econ.require_enabled();
  if p_expected is null and p_data is null then
    select * into saved from fraktum_econ.preferences where owner_id = actor;
  else
    if p_expected is null or p_expected < 0 or p_data is null or jsonb_typeof(p_data) <> 'object'
      or octet_length(p_data::text) > 16384 then raise exception 'INVALID_PREFERENCES'; end if;
    for item in select key, value from jsonb_each(p_data) loop
      if not (item.key in ('playerName','avatar') and jsonb_typeof(item.value) = 'string'
        or item.key = 'settings' and jsonb_typeof(item.value) = 'object' and not exists (
          select 1 from jsonb_each(item.value) setting
          where setting.key not in ('sound','music','reducedMotion') or jsonb_typeof(setting.value) <> 'boolean')
        or item.key in ('deckIds','showcaseCardIds') and case when jsonb_typeof(item.value) = 'array' then
          jsonb_array_length(item.value) <= 32 and not exists (
            select 1 from jsonb_array_elements(item.value) entry where jsonb_typeof(entry) <> 'string')
          else false end) then raise exception 'INVALID_PREFERENCES'; end if;
    end loop;
    if p_expected = 0 then
      insert into fraktum_econ.preferences(owner_id, revision, data) values (actor, 1, p_data)
        on conflict do nothing returning * into saved;
    else
      update fraktum_econ.preferences set revision = revision + 1, data = p_data, updated_at = transaction_timestamp()
        where owner_id = actor and revision = p_expected returning * into saved;
    end if;
    if not found then raise exception 'SAVE_CONFLICT' using errcode = '40001'; end if;
  end if;
  return jsonb_build_object('revision', coalesce(saved.revision, 0), 'updatedAt', saved.updated_at, 'data', saved.data);
end;
$$;

revoke all on all functions in schema fraktum_econ from public, anon, authenticated, service_role;
revoke all on function public.fraktum_economy(text, text, uuid, integer, uuid),
  public.fraktum_preferences(bigint, jsonb, uuid), public.fraktum_record_verified_match(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.fraktum_economy(text, text, uuid, integer, uuid),
  public.fraktum_preferences(bigint, jsonb, uuid) to authenticated;
grant execute on function public.fraktum_record_verified_match(uuid, uuid, text) to service_role;

-- Freeze the legacy blob during the approved cutover while preserving old rows for review.
do $$
begin
  if to_regclass('public.game_saves') is not null then
    revoke insert, update, delete, truncate on public.game_saves from public, anon, authenticated;
  end if;
end;
$$;

commit;
