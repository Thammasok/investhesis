import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminCreateUser, API, psql, publishableKey, signedIn } from './lib/stack.ts'

/** Stock shares T-002: app.share_transactions is private to the API role and the holdings migration is idempotent (needs `pnpm db:start`). */
const userId = randomUUID()
const pf = randomUUID()
const [s1, s2, s3, s4, s5, s6, s7] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()]
const migration = readFileSync(new URL('../supabase/migrations/20261207000000_share_transactions.sql', import.meta.url), 'utf8')
const convert = migration
  .slice(migration.indexOf('insert into app.share_transactions'))
  .replace('where h.shares', `where h.user_id = '${userId}' and h.shares`)
  .replace('(user_id, stock_id, type,', '(user_id, stock_id, portfolio_id, type,')
  .replace("select h.user_id, h.stock_id, 'buy'", `select h.user_id, h.stock_id, '${pf}', 'buy'`)

const stock = (id: string, ticker: string) =>
  `insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values ('${id}', '${userId}', 'US', 'NASDAQ', 'USD', '${ticker}', 'SS stock');`

beforeAll(() => {
  psql(`insert into app.portfolios (id, user_id, name, name_key) values ('${pf}', '${userId}', 'Main', 'main');
    ${stock(s1, 'SS001')}${stock(s2, 'SS002')}${stock(s3, 'SS003')}${stock(s4, 'SS004')}${stock(s5, 'SS005')}${stock(s6, 'SS006')}${stock(s7, 'SS007')}
    insert into app.holdings (stock_id, user_id, shares, average_cost, cost_currency) values ('${s1}', '${userId}', 10, 100, 'USD'), ('${s2}', '${userId}', null, null, 'THB'), ('${s4}', '${userId}', 5, null, 'USD'), ('${s5}', '${userId}', null, 7, 'USD'), ('${s6}', '${userId}', 3, 30, 'THB'), ('${s7}', '${userId}', 4, 40, 'USD');
    insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency) values ('${userId}', '${s7}', '${pf}', 'buy', '2026-01-01', 4, 40, 'USD');`)
})
afterAll(() => {
  psql(`delete from app.stocks where user_id = '${userId}'; delete from app.portfolios where user_id = '${userId}';`)
})

describe('stock shares T-002: the table', () => {
  it('TC-A-1635: row level security is on, no policy exists, and the API role reads the table', () => {
    const rls = psql(`select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and relname = 'share_transactions';`)
    const policies = psql(`select count(*) from pg_policies where schemaname = 'app' and tablename = 'share_transactions';`)
    expect(rls.out).toBe('t')
    expect(policies.out).toBe('0')
  })

  it('TC-A-1635: the Data API never returns an entry, and the anon and authenticated roles cannot read the table', async () => {
    psql(`insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency, note) values ('${userId}', '${s3}', '${pf}', 'buy', '2026-11-20', 1, 1, 'USD', 'private trade note');`)
    const user = await adminCreateUser()
    const { session } = await signedIn(user.email)
    const rest = (token?: string) =>
      fetch(`${API}/rest/v1/share_transactions`, { headers: { apikey: publishableKey(), authorization: `Bearer ${token ?? publishableKey()}`, 'accept-profile': 'app' } })
    for (const res of [await rest(), await rest(session.access_token)]) {
      const text = await res.text()
      expect(res.ok, `REST answered ${res.status}`).toBe(false)
      expect(text).not.toContain('private trade note')
    }
    for (const role of ['anon', 'authenticated']) {
      const r = psql(`\\set ON_ERROR_STOP on\nset role ${role}; select * from app.share_transactions;`)
      expect(r.status).not.toBe(0)
      expect(r.err).toContain('permission denied for schema app')
    }
    psql(`delete from app.share_transactions where stock_id = '${s3}';`)
  })
})

describe('stock shares T-002: the holdings migration', () => {
  const rows = () => psql(`select stock_id || '|' || type || '|' || shares::text || '|' || price::text || '|' || currency || '|' || opening_balance::text || '|' || (trade_time is null)::text from app.share_transactions where user_id = '${userId}' and stock_id = '${s1}';`).out
  const concentration = () =>
    psql(`select coalesce(sum(shares * average_cost), 0)::text from app.holdings where user_id = '${userId}';`).out

  it('TC-U-1624: converts held stocks with amounts only, once', () => {
    const before = concentration()
    expect(psql(`\\set ON_ERROR_STOP on\n${convert}`).status).toBe(0)
    expect(rows()).toBe(`${s1}|buy|10.0000|100.0000|USD|true|true`)
    expect(psql(`\\set ON_ERROR_STOP on\n${convert}`).status).toBe(0)
    expect(rows()).toBe(`${s1}|buy|10.0000|100.0000|USD|true|true`)
    const h2 = psql(`select shares is null, average_cost is null, cost_currency from app.holdings where stock_id = '${s2}';`).out
    expect(h2).toBe('t|t|THB')
    expect(concentration()).toBe(before)
  })

  it('TC-A-1630: shares-only, cost-only and unknown stay held without an entry; two currencies convert; the not-held stock has nothing', () => {
    const entries = (id: string) => psql(`select count(*) from app.share_transactions where stock_id = '${id}';`).out
    expect([entries(s4), entries(s5), entries(s2), entries(s3)]).toEqual(['0', '0', '0', '0'])
    expect(psql(`select shares::text || '|' || price::text || '|' || currency || '|' || (fee is null)::text || '|' || (trade_date = current_date)::text from app.share_transactions where stock_id = '${s6}';`).out).toBe('3.0000|30.0000|THB|true|true')
    const rowsLeft = psql(`select count(*) from app.holdings where stock_id in ('${s4}', '${s5}');`).out
    expect(rowsLeft).toBe('2')
  })

  it('TC-A-1632: a third run adds nothing and keeps ids and seq', () => {
    const snap = () => psql(`select string_agg(id::text || ':' || seq::text, ',' order by seq) from app.share_transactions where user_id = '${userId}';`).out
    const before = snap()
    expect(psql(`\\set ON_ERROR_STOP on\n${convert}`).status).toBe(0)
    expect(snap()).toBe(before)
  })

  it('TC-A-1633: a stock that already has an entry gets no second opening buy', () => {
    expect(psql(`select count(*) from app.share_transactions where stock_id = '${s7}';`).out).toBe('1')
    expect(psql(`select count(*) from app.share_transactions where stock_id = '${s7}' and opening_balance;`).out).toBe('0')
  })

  it('TC-A-1634: the table refuses bad rows and its entries go with the stock', () => {
    const bad = (cols: string, vals: string) => psql(`\\set ON_ERROR_STOP on\ninsert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency${cols}) values ('${userId}', '${s3}', '${pf}', 'buy', '2026-01-01', 1, 1, 'USD'${vals});`)
    const cases: [string, string][] = [
      [", fee", ", -1"],
      [", note", ", ''"],
      [", note", `, '${'x'.repeat(501)}'`],
    ]
    for (const [c, v] of cases) expect(bad(c, v).status).not.toBe(0)
    const wrongType = psql(`\\set ON_ERROR_STOP on\ninsert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency) values ('${userId}', '${s3}', '${pf}', 'hold', '2026-01-01', 1, 1, 'USD');`)
    const zero = psql(`\\set ON_ERROR_STOP on\ninsert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency) values ('${userId}', '${s3}', '${pf}', 'buy', '2026-01-01', 0, 1, 'USD');`)
    const other = psql(`\\set ON_ERROR_STOP on\ninsert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency) values ('${randomUUID()}', '${s3}', '${pf}', 'buy', '2026-01-01', 1, 1, 'USD');`)
    expect([wrongType.status, zero.status, other.status].every((x) => x !== 0)).toBe(true)
    expect(other.err).toContain('foreign key')
    psql(`delete from app.stocks where id = '${s7}';`)
    expect(psql(`select count(*) from app.share_transactions where stock_id = '${s7}';`).out).toBe('0')
  })

  it('TC-A-1631: the concentration figure from the opening buys equals the holdings figure', () => {
    const fromLog = psql(`select coalesce(sum(shares * price), 0)::text from app.share_transactions where user_id = '${userId}' and opening_balance;`).out
    expect(fromLog).toBe(concentration())
  })
})
