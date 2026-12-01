-- Value chains v2.0: chains become managed rows (app.chains) with memberships (app.chain_stocks).
-- The old stocks.value_chain and value_chain_position columns stay until the drop migration (T-010).

create table app.chains (
  id          uuid primary key,
  user_id     uuid not null,
  name        text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  name_key    text not null,
  description text check (char_length(description) between 1 and 500),
  sort_order  integer not null check (sort_order >= 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint chains_id_user unique (id, user_id),
  constraint chains_user_key unique (user_id, name_key),
  constraint chains_user_order unique (user_id, sort_order) deferrable initially deferred
);

create table app.chain_stocks (
  chain_id   uuid not null,
  stock_id   uuid not null,
  user_id    uuid not null,
  position   text check (position in ('Upstream','Midstream','Downstream','Integrated')),
  added_at   timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (chain_id, stock_id),
  foreign key (chain_id, user_id) references app.chains (id, user_id) on delete cascade,
  foreign key (stock_id, user_id) references app.stocks (id, user_id) on delete cascade
);
create index chain_stocks_stock on app.chain_stocks (stock_id);

-- No policies: deny by default for anything but the owner role the API connects as.
alter table app.chains       enable row level security;
alter table app.chain_stocks enable row level security;

-- Conversion: one chain per user and key, titled with the earliest-created stock's spelling,
-- ordered by size then title (code-unit order), as v1.0 listed them.
create temporary table _chain_conversion on commit drop as
with named as (
  select id as stock_id, user_id, btrim(value_chain) as name,
         lower(btrim(value_chain)) as key, value_chain_position as pos, created_at
    from app.stocks
   where value_chain is not null and btrim(value_chain) <> ''
),
chain_rows as (
  select distinct on (user_id, key)
         user_id, key, name, created_at,
         count(*) over (partition by user_id, key) as n
    from named
   order by user_id, key, created_at, stock_id
)
select gen_random_uuid() as id, user_id, key, name, created_at,
       row_number() over (partition by user_id order by n desc, name collate "C") - 1 as sort_order
  from chain_rows;

insert into app.chains (id, user_id, name, name_key, sort_order, created_at, updated_at)
select id, user_id, name, key, sort_order, created_at, created_at from _chain_conversion;

insert into app.chain_stocks (chain_id, stock_id, user_id, position, added_at, updated_at)
select o.id, s.id, s.user_id,
       case when s.value_chain_position in ('Upstream','Midstream','Downstream','Integrated') then s.value_chain_position end,
       s.created_at, s.created_at
  from app.stocks s
  join _chain_conversion o on o.user_id = s.user_id and o.key = lower(btrim(s.value_chain))
 where s.value_chain is not null and btrim(s.value_chain) <> '';
