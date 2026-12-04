-- Value chains v2.0, second file: the old stocks.value_chain and value_chain_position columns go.
-- First the conversion runs again for any stock whose chain name has no membership yet (written
-- between the two files, or by a path that did not mirror), so nothing is lost: a chain is matched
-- by (user_id, name_key) and a missing one is appended to the user's order.

with pending as (
  select distinct on (s.user_id, lower(btrim(s.value_chain)))
         s.user_id, btrim(s.value_chain) as name, lower(btrim(s.value_chain)) as key, s.created_at
    from app.stocks s
   where s.value_chain is not null and btrim(s.value_chain) <> ''
     and not exists (
       select 1 from app.chain_stocks cs join app.chains c on c.id = cs.chain_id and c.user_id = cs.user_id
        where cs.stock_id = s.id and c.name_key = lower(btrim(s.value_chain)))
     and not exists (
       select 1 from app.chains c where c.user_id = s.user_id and c.name_key = lower(btrim(s.value_chain)))
   order by s.user_id, lower(btrim(s.value_chain)), s.created_at, s.id
)
insert into app.chains (id, user_id, name, name_key, sort_order, created_at, updated_at)
select gen_random_uuid(), p.user_id, p.name, p.key,
       coalesce((select max(c.sort_order) from app.chains c where c.user_id = p.user_id), -1)
         + row_number() over (partition by p.user_id order by p.created_at, p.name collate "C"),
       p.created_at, p.created_at
  from pending p
on conflict (user_id, name_key) do nothing;

insert into app.chain_stocks (chain_id, stock_id, user_id, position, added_at, updated_at)
select c.id, s.id, s.user_id,
       case when s.value_chain_position in ('Upstream','Midstream','Downstream','Integrated') then s.value_chain_position end,
       s.created_at, s.created_at
  from app.stocks s
  join app.chains c on c.user_id = s.user_id and c.name_key = lower(btrim(s.value_chain))
 where s.value_chain is not null and btrim(s.value_chain) <> ''
on conflict (chain_id, stock_id) do nothing;

alter table app.stocks drop column value_chain, drop column value_chain_position;

update app.stocks
   set lens_sources = lens_sources - 'valueChain' - 'valueChainPosition'
 where lens_sources ? 'valueChain' or lens_sources ? 'valueChainPosition';
