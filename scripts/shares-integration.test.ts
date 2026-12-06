import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminCreateUser, API, psql, publishableKey, signedIn } from './lib/stack.ts'

/** Stock shares T-002: app.share_transactions is private to the API role and the holdings migration is idempotent (needs `pnpm db:start`). */
const userId = randomUUID()
const [s1, s2, s3] = [randomUUID(), randomUUID(), randomUUID()]
const migration = readFileSync(new URL('../supabase/migrations/20261207000000_share_transactions.sql', import.meta.url), 'utf8')
const convert = migration.slice(migration.indexOf('insert into app.share_transactions')).replace('where h.shares', `where h.user_id = '${userId}' and h.shares`)

const stock = (id: string, ticker: string) =>
  `insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values ('${id}', '${userId}', 'US', 'NASDAQ', 'USD', '${ticker}', 'SS stock');`

beforeAll(() => {
  psql(`${stock(s1, 'SS001')}${stock(s2, 'SS002')}${stock(s3, 'SS003')}
    insert into app.holdings (stock_id, user_id, shares, average_cost, cost_currency) values ('${s1}', '${userId}', 10, 100, 'USD'), ('${s2}', '${userId}', null, null, 'THB');`)
})
afterAll(() => {
  psql(`delete from app.stocks where user_id = '${userId}';`)
})

describe('stock shares T-002: the table', () => {
  it('TC-A-1600: row level security is on, no policy exists, and the API role reads the table', () => {
    const rls = psql(`select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and relname = 'share_transactions';`)
    const policies = psql(`select count(*) from pg_policies where schemaname = 'app' and tablename = 'share_transactions';`)
    expect(rls.out).toBe('t')
    expect(policies.out).toBe('0')
  })

  it('TC-A-1601: the Data API never returns an entry, and the anon and authenticated roles cannot read the table', async () => {
    psql(`insert into app.share_transactions (user_id, stock_id, type, trade_date, shares, price, currency, note) values ('${userId}', '${s3}', 'buy', '2026-11-20', 1, 1, 'USD', 'private trade note');`)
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
  const rows = () => psql(`select stock_id || '|' || type || '|' || shares::text || '|' || price::text || '|' || currency || '|' || opening_balance::text || '|' || (trade_time is null)::text from app.share_transactions where user_id = '${userId}';`).out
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

  it('TC-A-1602: the concentration figure from the opening buys equals the holdings figure', () => {
    const fromLog = psql(`select coalesce(sum(shares * price), 0)::text from app.share_transactions where user_id = '${userId}' and opening_balance;`).out
    expect(fromLog).toBe(concentration())
  })
})
