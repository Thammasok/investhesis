import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, type TestApp } from '../apps/api/test/db.ts'
import { psql } from './lib/stack.ts'

/**
 * Portfolio Cash T-008: TC-A-3296..3301, the opening-deposit statement of `*_portfolio_cash.sql` on populated data
 * (needs `pnpm db:start`). The legacy trades are inserted by SQL into a database where the statement has not yet run for
 * these two investors; the statement is run from its migration text, then every portfolio is read back through the API.
 */
const [u1, u2] = [randomUUID(), randomUUID()]
const [s1, s1th, s2, s1sell] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
const migration = readFileSync(new URL('../supabase/migrations/20261215000000_portfolio_cash.sql', import.meta.url), 'utf8')
const data = migration.slice(migration.indexOf('-- Opening deposits')).replace('  from app.share_transactions\n', `  from app.share_transactions where user_id in ('${u1}', '${u2}')\n`)
const run = () => psql(`\\set ON_ERROR_STOP on\n${data}`)
const sql = (text: string) => {
  const r = psql(`\\set ON_ERROR_STOP on\n${text}`)
  if (r.status !== 0) throw new Error(r.err)
  return r.out
}
const id = (user: string, key: string) => sql(`select id from app.portfolios where user_id = '${user}' and name_key = '${key}';`)
const trades = (user: string, stock: string, key: string, currency: string, rows: [string, string, string, string, string, string | null, string | null][]) =>
  sql(
    `insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, trade_time, shares, price, fee, currency)
     select '${user}', '${stock}', id, t.type, t.d::date, t.tm::time, t.sh::numeric, t.pr::numeric, t.fee::numeric, '${currency}' from app.portfolios p cross join (values
     ${rows.map(([type, d, sh, pr, , fee, tm]) => `('${type}', '${d}', '${sh}', '${pr}', ${fee === null ? 'null' : `'${fee}'`}, ${tm === null ? 'null' : `'${tm}'`})`).join(', ')}
     ) as t(type, d, sh, pr, fee, tm) where p.user_id = '${user}' and p.name_key = '${key}';`,
  )

let t1: TestApp
let u2App: Awaited<ReturnType<TestApp['appFor']>>
const ids: Record<string, string> = {}
const openings = (portfolio: string) => sql(`select coalesce(string_agg(currency || ':' || amount::text || ':' || entry_date::text, ','), 'none') from app.cash_entries where portfolio_id = '${portfolio}' and kind = 'opening';`)
const countOf = (user: string) => Number(sql(`select count(*) from app.cash_entries where user_id = '${user}';`))
const logOf = async (user: string, portfolio: string) => {
  const res = await (user === u1 ? t1.app : u2App).inject({ method: 'GET', url: `/portfolios/${portfolio}/cash` })
  expect(res.statusCode).toBe(200)
  return res.json() as { balances: { THB: string; USD: string }; entries: { kind: string; usd: string | null; thb: string | null; balanceUsd: string; balanceThb: string; date: string }[] }
}
let afterFirstRun: Record<string, string> = {}

beforeAll(async () => {
  sql(`insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values
      ('${s1}', '${u1}', 'US', 'NASDAQ', 'USD', 'PCM01', 'cash stock'), ('${s1th}', '${u1}', 'TH', 'SET', 'THB', 'PCM02', 'cash stock'), ('${s1sell}', '${u1}', 'US', 'NASDAQ', 'USD', 'PCM04', 'cash stock'), ('${s2}', '${u2}', 'US', 'NASDAQ', 'USD', 'PCM03', 'cash stock');
    insert into app.portfolios (user_id, name, name_key, currency) values
      ('${u1}', 'P1', 'p1', 'USD'), ('${u1}', 'P2', 'p2', 'USD'), ('${u1}', 'P3', 'p3', 'USD'), ('${u1}', 'P4', 'p4', 'THB'),
      ('${u1}', 'P5', 'p5', 'USD'), ('${u1}', 'P6', 'p6', 'USD'), ('${u1}', 'P7', 'p7', 'USD'), ('${u2}', 'U2', 'u2', 'USD');`)
  trades(u1, s1, 'p1', 'USD', [['buy', '2026-11-01', '10', '50', '', '1', null], ['sell', '2026-11-05', '4', '60', '', null, null], ['buy', '2026-11-06', '2', '100', '', null, null]])
  // P2's sell is legacy data that no position backs; it has its own stock so that editing P1's trades does not trip over it.
  trades(u1, s1sell, 'p2', 'USD', [['sell', '2026-11-02', '3', '10', '', null, null]])
  trades(u1, s1th, 'p4', 'THB', [['buy', '2026-11-02', '100', '35.5', '', '10', null]])
  trades(u1, s1, 'p5', 'USD', [['buy', '2026-11-04', '5', '100', '', null, null]])
  // The price column holds 4 places, so 3 x 10.12345 of the case becomes 0.5 x 10.1235 = 5.06175 (5.0618 at 4 places) + fee 1.
  trades(u1, s1, 'p6', 'USD', [['buy', '2026-11-03', '0.5', '10.1235', '', '1', null]])
  trades(u1, s1, 'p7', 'USD', [['buy', '2026-11-10', '1', '100', '', null, '08:00'], ['sell', '2026-11-10', '1', '90', '', null, '09:00'], ['buy', '2026-11-10', '1', '200', '', null, '12:00']])
  trades(u2, s2, 'u2', 'USD', [['buy', '2026-11-01', '1', '100', '', null, null], ['sell', '2026-11-02', '1', '0.5', '', '1', null]])
  for (const key of ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7']) ids[key] = id(u1, key)
  ids['u2'] = id(u2, 'u2')
  // P5 already has an opening deposit of its own (smaller than its need): the statement must skip it.
  sql(`insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount) values ('${u1}', '${ids['p5']}', 'opening', '2026-11-04', 'USD', 1);`)
  t1 = await buildTestApp(u1)
  u2App = await t1.appFor(u2)
  expect(run().status).toBe(0)
  afterFirstRun = Object.fromEntries(Object.entries(ids).map(([key, pid]) => [key, openings(pid)]))
})
afterAll(async () => {
  sql(`delete from app.cash_entries where user_id in ('${u1}', '${u2}'); delete from app.stocks where user_id in ('${u1}', '${u2}'); delete from app.portfolios where user_id in ('${u1}', '${u2}');`)
  await t1.cleanup()
})

describe('TC-A-3296..3301 opening deposits on populated data', () => {
  it('TC-A-3296 opening deposits on populated data', () => {
    // P1 balances -501, -261, -461 (deepest -501); P2 only a sell; P3 no trades; P4 THB 100 x 35.5 + 10.
    expect(afterFirstRun['p1']).toBe('USD:501.0000:2026-11-01')
    expect(afterFirstRun['p2']).toBe('none')
    expect(afterFirstRun['p3']).toBe('none')
    expect(afterFirstRun['p4']).toBe('THB:3560.0000:2026-11-02')
  })

  it('TC-A-3297 idempotent, and a portfolio with an opening is skipped', () => {
    const [u1Rows, u2Rows] = [countOf(u1), countOf(u2)]

    expect(run().status).toBe(0)

    expect(Object.fromEntries(Object.entries(ids).map(([key, pid]) => [key, openings(pid)]))).toEqual(afterFirstRun)
    expect([countOf(u1), countOf(u2)]).toEqual([u1Rows, u2Rows])
    expect(afterFirstRun['p5']).toBe('USD:1.0000:2026-11-04')
  })

  it('TC-A-3298 exactness: 4-place trade rounding, and the smallest amount', async () => {
    // 0.5 x 10.1235 = 5.06175, half up 5.0618, plus the fee 1: 6.0618. (The case's 3 x 10.12345 cannot be stored: price has 4 places.)
    expect(afterFirstRun['p6']).toBe('USD:6.0618:2026-11-03')
    const open = sql(`select id from app.cash_entries where portfolio_id = '${ids['p6']}' and kind = 'opening';`)

    const res = await t1.app.inject({ method: 'PATCH', url: `/portfolios/${ids['p6']}/cash/${open}`, payload: { amount: '6.0617' } })

    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ code: 'insufficient_cash', currency: 'USD', date: '2026-11-03', missing: '0.0001' })
  })

  it('TC-A-3299 no past trade breaks, ordering, and same-day trades', async () => {
    expect(afterFirstRun['p7']).toBe('USD:210.0000:2026-11-10')
    // P5 is left out: it had an opening of its own, which the statement skips by design (3297), so its log may stay negative.
    for (const [user, key] of [[u1, 'p1'], [u1, 'p2'], [u1, 'p3'], [u1, 'p4'], [u1, 'p6'], [u1, 'p7'], [u2, 'u2']] as const) {
      const log = await logOf(user, ids[key] as string)
      const oldestFirst = [...log.entries].reverse()
      for (const row of oldestFirst) {
        expect({ key, thb: row.balanceThb.startsWith('-'), usd: row.balanceUsd.startsWith('-') }).toEqual({ key, thb: false, usd: false })
      }
      if (afterFirstRun[key] !== 'none') expect({ key, first: oldestFirst[0]?.kind }).toEqual({ key, first: 'opening' })
    }
    const p7 = [...(await logOf(u1, ids['p7'] as string)).entries].reverse()
    expect(p7.map((r) => [r.kind, r.balanceUsd])).toEqual([['opening', '210.0000'], ['buy', '110.0000'], ['sell', '200.0000'], ['buy', '0.0000']])
  })

  it('TC-A-3300 a later edit of an old trade is refused', async () => {
    const first = sql(`select id from app.share_transactions where portfolio_id = '${ids['p1']}' order by trade_date, seq limit 1;`)

    const res = await t1.app.inject({ method: 'PATCH', url: `/stocks/${s1}/transactions/${first}`, payload: { shares: '11' } })

    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ code: 'insufficient_cash', date: '2026-11-01', missing: '50.0000' })
  })

  it('TC-A-3301 two investors and a portfolio with a fee larger than its proceeds', async () => {
    // U2: balances -100.0000, then -100.5000 (the deepest point).
    expect(afterFirstRun['u2']).toBe('USD:100.5000:2026-11-01')
    const log = await logOf(u2, ids['u2'] as string)
    expect(log.balances.USD).toBe('0.0000')
    expect([...log.entries].reverse().map((r) => r.balanceUsd)).toEqual(['100.5000', '0.5000', '0.0000'])
    // U1's rows are only its own openings (P1, P4, P6, P7 from the run, P5's own).
    expect(countOf(u1)).toBe(5)
    expect(countOf(u2)).toBe(1)
  })
})
