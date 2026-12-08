import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminCreateUser, API, psql, publishableKey, signedIn } from './lib/stack.ts'

/** Portfolios T-002: the migration on populated data, idempotent, and the tables are private to the API role (needs `pnpm db:start`). */
const u1 = randomUUID()
const u2 = randomUUID()
const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()]
const [d] = [randomUUID()]
const migration = readFileSync(new URL('../supabase/migrations/20261209000000_portfolios.sql', import.meta.url), 'utf8')
// The data statements (everything after the table DDL), restricted to the two test users.
const data = migration
  .slice(migration.indexOf('-- One "Main" per user'))
  .replace("where not exists (select 1 from app.portfolios p where p.user_id = t.user_id)", `where t.user_id in ('${u1}', '${u2}') and not exists (select 1 from app.portfolios p where p.user_id = t.user_id)`)
const run = () => psql(`\\set ON_ERROR_STOP on\n${data}`)

const stock = (id: string, user: string, ticker: string) =>
  `insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values ('${id}', '${user}', 'US', 'NASDAQ', 'USD', '${ticker}', 'PF stock');`
const checksum = () =>
  psql(`select md5(coalesce((select string_agg(id::text || ':' || portfolio_id::text, ',' order by id) from app.share_transactions where user_id in ('${u1}','${u2}')), '') || coalesce((select string_agg(portfolio_id::text || ':' || stock_id::text || ':' || shares::text || ':' || average_cost::text, ',' order by portfolio_id, stock_id) from app.portfolio_holdings where user_id in ('${u1}','${u2}')), '') || coalesce((select string_agg(id::text || user_id::text, ',' order by id) from app.portfolios where user_id in ('${u1}','${u2}')), ''));`).out

beforeAll(() => {
  // Simulate the pre-migration state: transactions with no portfolio (the column is nullable until the last step).
  const r = psql(`\\set ON_ERROR_STOP on
    ${stock(a, u1, 'PF001')}${stock(b, u1, 'PF002')}${stock(c, u1, 'PF003')}${stock(d, u2, 'PF004')}
    alter table app.share_transactions alter column portfolio_id drop not null;
    insert into app.holdings (stock_id, user_id, shares, average_cost, cost_currency) values ('${a}', '${u1}', 10, 100, 'USD'), ('${b}', '${u1}', 5, 20, 'THB'), ('${c}', '${u1}', null, null, 'USD');
    insert into app.share_transactions (user_id, stock_id, type, trade_date, shares, price, currency) values
      ('${u1}', '${a}', 'buy', '2026-01-01', 10, 100, 'USD'), ('${u1}', '${b}', 'buy', '2026-01-02', 5, 20, 'THB'),
      ('${u1}', '${a}', 'buy', '2026-02-01', 1, 1, 'USD'), ('${u1}', '${a}', 'sell', '2026-02-02', 1, 1, 'USD'), ('${u1}', '${b}', 'buy', '2026-03-01', 1, 1, 'THB');`)
  if (r.status !== 0) throw new Error(r.err)
})
afterAll(() => {
  psql(`delete from app.stocks where user_id in ('${u1}', '${u2}'); delete from app.portfolios where user_id in ('${u1}', '${u2}'); alter table app.share_transactions alter column portfolio_id set not null;`)
})

describe('portfolios T-002: the migration', () => {
  it('TC-U-1920 one Main per user with transactions, every transaction assigned', () => {
    const before = psql(`select string_agg(stock_id::text || shares::text || average_cost::text, ',' order by stock_id) from app.holdings where user_id = '${u1}' and shares is not null;`).out
    expect(run().status).toBe(0)
    expect(psql(`select string_agg(name || ':' || name_key, ',') from app.portfolios where user_id = '${u1}';`).out).toBe('Main:main')
    expect(psql(`select count(*) from app.portfolios where user_id = '${u2}';`).out).toBe('0')
    expect(psql(`select count(*) from app.share_transactions t join app.portfolios p on p.id = t.portfolio_id where t.user_id = '${u1}';`).out).toBe('5')
    expect(psql(`select count(*) from app.share_transactions where portfolio_id is null and user_id = '${u1}';`).out).toBe('0')
    const after = psql(`select string_agg(stock_id::text || shares::text || average_cost::text, ',' order by stock_id) from app.holdings where user_id = '${u1}' and shares is not null;`).out
    expect(after).toBe(before)
  })

  it('TC-U-1921 the per-portfolio cache mirrors the total cache, none for the held-unknown stock', () => {
    expect(psql(`select count(*) from app.portfolio_holdings where user_id = '${u1}';`).out).toBe('2')
    expect(psql(`select count(*) from app.portfolio_holdings ph join app.holdings h on h.stock_id = ph.stock_id and h.shares = ph.shares and h.average_cost = ph.average_cost and h.cost_currency = ph.cost_currency where ph.user_id = '${u1}';`).out).toBe('2')
    expect(psql(`select count(*) from app.portfolio_holdings where stock_id = '${c}';`).out).toBe('0')
  })

  it('TC-U-1922 the migration is idempotent', () => {
    const before = checksum()
    expect(run().status).toBe(0)
    expect(run().status).toBe(0)
    expect(checksum()).toBe(before)
    expect(psql(`select count(*) from app.portfolios where user_id = '${u1}';`).out).toBe('1')
  })

  it('TC-U-1927 the whole file runs twice on a migrated database without error', () => {
    // Re-applies every statement, including the DDL guards, on the already migrated database.
    expect(psql(`\\set ON_ERROR_STOP on\n${migration}`).status).toBe(0)
  })
})

describe('portfolios T-002: privacy', () => {
  it('TC-U-1928 RLS is on with no policy and the Data API cannot read either table', async () => {
    for (const table of ['portfolios', 'portfolio_holdings']) {
      expect(psql(`select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and relname = '${table}';`).out).toBe('t')
      expect(psql(`select count(*) from pg_policies where schemaname = 'app' and tablename = '${table}';`).out).toBe('0')
    }
    const user = await adminCreateUser()
    const { session } = await signedIn(user.email)
    for (const table of ['portfolios', 'portfolio_holdings']) {
      for (const token of [publishableKey(), session.access_token]) {
        const res = await fetch(`${API}/rest/v1/${table}`, { headers: { apikey: publishableKey(), authorization: `Bearer ${token}`, 'accept-profile': 'app' } })
        expect(res.ok, `${table} answered ${res.status}`).toBe(false)
      }
      for (const role of ['anon', 'authenticated']) {
        const r = psql(`\\set ON_ERROR_STOP on\nset role ${role}; select * from app.${table};`)
        expect(r.status).not.toBe(0)
        expect(r.err).toContain('permission denied')
      }
    }
  })
})

describe('portfolios T-010: the migration cases of the test design', () => {
  it('TC-A-1924 every held figure after the migration equals the figure before it, and the per-portfolio cache sums to the total', () => {
    // The pre-migration figures were taken in TC-U-1920 (holdings unchanged); here the cache is checked against them and the log.
    expect(psql(`select count(*) from app.holdings h join (select stock_id, sum(shares) s from app.portfolio_holdings where user_id = '${u1}' group by 1) c on c.stock_id = h.stock_id and c.s = h.shares where h.user_id = '${u1}';`).out).toBe('2')
    expect(psql(`select count(*) from app.share_transactions where user_id = '${u1}' and portfolio_id <> (select id from app.portfolios where user_id = '${u1}' and name = 'Main');`).out).toBe('0')
  })

  it('TC-A-1925 a second run changes no row (the physical row versions stay the same)', () => {
    const versions = () => psql(`select md5(string_agg(xmin::text || id::text, ',' order by id)) from (select xmin, id from app.share_transactions where user_id = '${u1}' union all select xmin, id from app.portfolios where user_id = '${u1}') x;`).out
    const before = versions()
    expect(run().status).toBe(0)
    expect(versions()).toBe(before)
  })

  it('TC-A-1926 a user with stocks and no trades gets no portfolio', () => {
    expect(psql(`select count(*) from app.stocks where user_id = '${u2}';`).out).toBe('1')
    expect(psql(`select count(*) from app.portfolios where user_id = '${u2}';`).out).toBe('0')
  })

  it('TC-A-1923 the API role is the only reader: anon and authenticated hold no privilege on either table', () => {
    for (const table of ['portfolios', 'portfolio_holdings']) {
      for (const role of ['anon', 'authenticated']) {
        expect(psql(`select has_table_privilege('${role}', 'app.${table}', 'select');`).out).toBe('f')
      }
    }
  })
})

describe('portfolios v1.1 T-002: the currency migration', () => {
  const v11 = readFileSync(new URL('../supabase/migrations/20261210000000_portfolio_currency.sql', import.meta.url), 'utf8')
  const w1 = randomUUID()
  const w2 = randomUUID()
  const [s1, s2] = [randomUUID(), randomUUID()]
  const snapshot = () => psql(`select md5(
    coalesce((select string_agg(t::text, ',' order by t.id) from app.share_transactions t where user_id in ('${w1}','${w2}')), '') ||
    coalesce((select string_agg(h::text, ',' order by h.stock_id) from app.holdings h where user_id in ('${w1}','${w2}')), '') ||
    coalesce((select string_agg(h::text, ',' order by h.portfolio_id, h.stock_id) from app.portfolio_holdings h where user_id in ('${w1}','${w2}')), ''));`).out

  beforeAll(() => {
    const r = psql(`\\set ON_ERROR_STOP on
      ${stock(s1, w1, 'PC001')}${stock(s2, w2, 'PC002')}
      insert into app.portfolios (user_id, name, name_key) values ('${w1}','A','a'), ('${w1}','B','b'), ('${w2}','C','c');
      insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency)
        select '${w1}'::uuid, '${s1}'::uuid, id, 'buy', ('2026-01-0' || (row_number() over ())::text)::date, 2, 10, 'USD' from app.portfolios where user_id = '${w1}'
        union all select '${w2}'::uuid, '${s2}'::uuid, id, 'buy', '2026-02-01'::date, 3, 5, 'THB' from app.portfolios where user_id = '${w2}';
      insert into app.holdings (stock_id, user_id, shares, average_cost, cost_currency) values ('${s1}', '${w1}', 4, 10, 'USD'), ('${s2}', '${w2}', 3, 5, 'THB');
      insert into app.portfolio_holdings (portfolio_id, stock_id, user_id, shares, average_cost, cost_currency)
        select id, '${s1}'::uuid, '${w1}'::uuid, 2, 10, 'USD' from app.portfolios where user_id = '${w1}'
        union all select id, '${s2}'::uuid, '${w2}'::uuid, 3, 5, 'THB' from app.portfolios where user_id = '${w2}';`)
    if (r.status !== 0) throw new Error(r.err)
  })
  afterAll(() => {
    psql(`delete from app.stocks where user_id in ('${w1}', '${w2}'); delete from app.portfolios where user_id in ('${w1}', '${w2}');`)
  })

  it('TC-U-2011 applying it twice rewrites no row and leaves every currency NULL', () => {
    const before = snapshot()
    expect(psql(`\\set ON_ERROR_STOP on\n${v11}`).status).toBe(0)
    expect(psql(`\\set ON_ERROR_STOP on\n${v11}`).status).toBe(0)
    expect(snapshot()).toBe(before)
    expect(psql(`select count(*) from app.portfolios where user_id in ('${w1}','${w2}') and currency is null;`).out).toBe('3')
  })

  it('TC-A-2021 the migration on populated data: row hashes equal, every currency NULL, a second run changes nothing', () => {
    const rowVersions = () => psql(`select md5(string_agg(xmin::text || id::text, ',' order by id)) from app.share_transactions where user_id in ('${w1}','${w2}');`).out
    const before = [snapshot(), rowVersions()]
    expect(psql(`\\set ON_ERROR_STOP on\n${v11}`).status).toBe(0)
    expect([snapshot(), rowVersions()]).toEqual(before)
    expect(psql(`select count(*) from app.portfolios where user_id in ('${w1}','${w2}') and currency is not null;`).out).toBe('0')
    // the held figures read the same: cache sums equal the total cache
    expect(psql(`select count(*) from app.holdings h join (select stock_id, sum(shares) s from app.portfolio_holdings where user_id in ('${w1}','${w2}') group by 1) c on c.stock_id = h.stock_id and c.s = h.shares where h.user_id in ('${w1}','${w2}');`).out).toBe('2')
  })

  it('TC-A-2022 the column is nullable text with no default and a CHECK of USD, THB or NULL', () => {
    expect(psql(`select data_type || ':' || is_nullable || ':' || coalesce(column_default, 'none') from information_schema.columns where table_schema = 'app' and table_name = 'portfolios' and column_name = 'currency';`).out).toBe('text:YES:none')
    const def = psql(`select string_agg(pg_get_constraintdef(c.oid), ' | ') from pg_constraint c join pg_class r on r.oid = c.conrelid join pg_namespace n on n.oid = r.relnamespace where n.nspname = 'app' and r.relname = 'portfolios' and c.contype = 'c' and pg_get_constraintdef(c.oid) ilike '%currency%';`).out
    expect(def).toContain('USD')
    expect(def).toContain('THB')
    expect(psql(`select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and relname = 'portfolios';`).out).toBe('t')
    expect(psql(`select count(*) from pg_policies where schemaname = 'app' and tablename = 'portfolios';`).out).toBe('0')
    for (const bad of ["'EUR'", "'usd'", "''"]) {
      const r = psql(`\\set ON_ERROR_STOP on\ninsert into app.portfolios (user_id, name, name_key, currency) values ('${w1}', 'Bad', 'bad', ${bad});`)
      expect(r.status, `currency ${bad} must be refused`).not.toBe(0)
    }
  })

  it('TC-A-2023 the Data API roles hold no privilege on app.portfolios and the table owner still reads currency', async () => {
    for (const role of ['anon', 'authenticated']) {
      for (const priv of ['select', 'insert', 'update']) expect(psql(`select has_table_privilege('${role}', 'app.portfolios', '${priv}');`).out).toBe('f')
      const r = psql(`\\set ON_ERROR_STOP on\nset role ${role}; select currency from app.portfolios;`)
      expect(r.status).not.toBe(0)
      expect(r.err).toContain('permission denied')
    }
    const user = await adminCreateUser()
    const { session } = await signedIn(user.email)
    const res = await fetch(`${API}/rest/v1/portfolios?select=currency`, { headers: { apikey: publishableKey(), authorization: `Bearer ${session.access_token}`, 'accept-profile': 'app' } })
    expect(res.ok).toBe(false)
    expect(psql(`select count(*) from (select currency from app.portfolios where user_id = '${w1}') x;`).out).toBe('2')
  })

  it('TC-U-2012 RLS stays on with no policy', () => {
    expect(psql(`select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and relname = 'portfolios';`).out).toBe('t')
    expect(psql(`select count(*) from pg_policies where schemaname = 'app' and tablename = 'portfolios';`).out).toBe('0')
  })
})
