import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminCreateUser, API, psql, publishableKey, signedIn } from './lib/stack.ts'

/** Portfolio Cash T-002: the opening deposits on populated data, and the table is private to the API role (needs `pnpm db:start`). */
const [u1, u2] = [randomUUID(), randomUUID()]
const [s1, s2] = [randomUUID(), randomUUID()]
const migration = readFileSync(new URL('../supabase/migrations/20261215000000_portfolio_cash.sql', import.meta.url), 'utf8')
const MARK = '-- Opening deposits'
// The data statement only, restricted to the two test users (the file also holds DDL).
const data = migration.slice(migration.indexOf(MARK)).replace('  from app.share_transactions\n', `  from app.share_transactions where user_id in ('${u1}', '${u2}')\n`)
const run = () => psql(`\\set ON_ERROR_STOP on\n${data}`)

let p1 = ''
let p2 = ''
let p3 = ''
const opening = (portfolio: string) => psql(`select coalesce(string_agg(currency || ':' || amount::text || ':' || entry_date::text, ','), 'none') from app.cash_entries where portfolio_id = '${portfolio}' and kind = 'opening';`).out

beforeAll(() => {
  const r = psql(`\\set ON_ERROR_STOP on
    insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values
      ('${s1}', '${u1}', 'US', 'NASDAQ', 'USD', 'PCI01', 'cash stock'), ('${s2}', '${u2}', 'US', 'NASDAQ', 'USD', 'PCI02', 'cash stock');
    insert into app.portfolios (user_id, name, name_key, currency) values
      ('${u1}', 'P1', 'p1', 'USD'), ('${u1}', 'P2', 'p2', 'USD'), ('${u1}', 'P3', 'p3', 'USD');
    insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, fee, currency)
      select '${u1}'::uuid, '${s1}'::uuid, id, t.type, t.d::date, t.sh, t.pr, t.fee, 'USD'
      from app.portfolios p cross join (values
        ('buy', '2026-11-01', 10, 50, 1), ('sell', '2026-11-05', 4, 60, null), ('buy', '2026-11-06', 2, 100, null)
      ) as t(type, d, sh, pr, fee) where p.user_id = '${u1}' and p.name_key = 'p1';
    insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency)
      select '${u1}', '${s1}', id, 'sell', '2026-11-02', 3, 10, 'USD' from app.portfolios where user_id = '${u1}' and name_key = 'p2';`)
  if (r.status !== 0) throw new Error(r.err)
  ;[p1, p2, p3] = ['p1', 'p2', 'p3'].map((k) => psql(`select id from app.portfolios where user_id = '${u1}' and name_key = '${k}';`).out)
})
afterAll(() => {
  psql(`delete from app.cash_entries where user_id in ('${u1}', '${u2}'); delete from app.stocks where user_id in ('${u1}', '${u2}'); delete from app.portfolios where user_id in ('${u1}', '${u2}');`)
})

describe('portfolio cash T-002: the opening deposits', () => {
  it('TC-U-3214 a portfolio that spent cash it never held gets one opening deposit for the deepest shortfall, once', () => {
    // Act
    expect(run().status).toBe(0)
    const first = [opening(p1), opening(p2), opening(p3)]
    expect(run().status).toBe(0)

    // Assert: balances -501.0000, -261.0000, -461.0000 on P1; P2 only sold; P3 has no trades
    expect(first).toEqual(['USD:501.0000:2026-11-01', 'none', 'none'])
    expect([opening(p1), opening(p2), opening(p3)]).toEqual(first)
    expect(psql(`select count(*) from app.cash_entries where user_id = '${u1}';`).out).toBe('1')
  })

  it('a shortfall too large for one entry is skipped, not an overflow that fails the migration', () => {
    // Arrange: a trade costing 1e15 in a portfolio of the second user
    const r = psql(`\\set ON_ERROR_STOP on
      insert into app.portfolios (user_id, name, name_key, currency) values ('${u2}', 'Huge', 'huge', 'USD');
      insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency)
        select '${u2}', '${s2}', id, 'buy', '2026-11-01', 10000000000, 100000, 'USD' from app.portfolios where user_id = '${u2}' and name_key = 'huge';`)
    expect(r.status, r.err).toBe(0)
    const huge = psql(`select id from app.portfolios where user_id = '${u2}' and name_key = 'huge';`).out

    // Act
    const result = run()

    // Assert
    expect(result.status, result.err).toBe(0)
    expect(opening(huge)).toBe('none')
  })

  it('the whole file runs twice on a migrated database without error', () => {
    expect(psql(`\\set ON_ERROR_STOP on\n${migration}`).status).toBe(0)
  })
})

describe('portfolio cash T-002: privacy', () => {
  it('TC-U-3215 RLS is on with no policy and the Data API cannot read the table', async () => {
    expect(psql("select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and relname = 'cash_entries';").out).toBe('t')
    expect(psql("select count(*) from pg_policies where schemaname = 'app' and tablename = 'cash_entries';").out).toBe('0')
    const user = await adminCreateUser()
    const { session } = await signedIn(user.email)
    for (const token of [publishableKey(), session.access_token]) {
      const res = await fetch(`${API}/rest/v1/cash_entries`, { headers: { apikey: publishableKey(), authorization: `Bearer ${token}`, 'accept-profile': 'app' } })
      expect(res.ok, `cash_entries answered ${res.status}`).toBe(false)
    }
    for (const role of ['anon', 'authenticated']) {
      const r = psql(`\\set ON_ERROR_STOP on\nset role ${role}; select * from app.cash_entries;`)
      expect(r.status).not.toBe(0)
      expect(r.err).toContain('permission denied')
    }
  })
})
