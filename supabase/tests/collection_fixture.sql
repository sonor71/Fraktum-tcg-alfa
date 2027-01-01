-- Extend only the disposable daily_shop_social_fixture with the server economy contract.
create table fraktum_econ.catalog(id text primary key, title text, rarity text not null);
alter table fraktum_econ.card_instances add column serial bigint;
create table fraktum_econ.accounts(user_id uuid primary key);

