import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { fundFor, seedStock } from '../../../test/seed.ts'
import * as real from './portfolios.repository.ts'

// Portfolio currency v1.1 T-008: TC-A-2007 (atomicity under faults) and TC-A-2024 (log privacy). DB-backed.
const armed: { fn: string | null } = { fn: null }
function faulty(): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [name, fn] of Object.entries(real.portfoliosRepo)) {
    out[name] = async (...args: unknown[]) => {
      const result = await (fn as (...a: unknown[]) => unknown)(...args)
      if (armed.fn === name) throw new Error(`boom after ${name}`)
      return result
    }
  }
  return out
}
const logs: string[] = []
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(undefined, { portfoliosRepo: faulty() as never, logStream: { write: (l: string) => void logs.push(l) }, now: () => new Date('2026-12-05T11:00:00Z') })
})
afterAll(() => t.cleanup())

const pool = () => t.handle.pool
const fresh = async () => {
  const id = newUserId()
  return { id, app: await t.appFor(id) }
}
const counts = async (id: string) => ({
  portfolios: (await pool().query('select id, currency, updated_at from app.portfolios where user_id=$1 order by id', [id])).rows,
  trades: (await pool().query('select count(*)::int n from app.share_transactions where user_id=$1', [id])).rows[0].n,
  holdings: (await pool().query('select count(*)::int n from app.holdings where user_id=$1', [id])).rows[0].n,
  cache: (await pool().query('select count(*)::int n from app.portfolio_holdings where user_id=$1', [id])).rows[0].n,
  stocks: (await pool().query('select count(*)::int n from app.stocks where user_id=$1', [id])).rows[0].n,
})
const PROBE = 'tx_probe_2007'
const withProbe = async (fn: () => Promise<void>) => {
  await pool().query(`alter table app.share_transactions drop constraint if exists ${PROBE}`)
  await pool().query(`alter table app.share_transactions add constraint ${PROBE} check (note is distinct from 'BOOM-2007') not valid`)
  try {
    await fn()
  } finally {
    await pool().query(`alter table app.share_transactions drop constraint if exists ${PROBE}`)
  }
}
const buy = (extra: Record<string, unknown> = {}) => ({ type: 'buy', date: '2026-12-01', shares: '5', price: '10', ...extra })

describe('atomicity with a currency in play', () => {
  it('TC-A-2007 (a) a failure after the currency check and before the trade is stored leaves nothing', async () => {
    const { id, app } = await fresh()
    const p = (await app.inject({ method: 'POST', url: '/portfolios', payload: { name: 'P', currency: 'THB' } })).json().id as string
    const s = await seedStock(t.handle, id, `FA${id.slice(0, 6).toUpperCase()}`)
    const before = await counts(id)
    await withProbe(async () => {
      const res = await app.inject({ method: 'POST', url: `/stocks/${s}/transactions`, payload: buy({ portfolioId: p, note: 'BOOM-2007' }) })
      expect(res.statusCode).toBe(500)
    })
    expect(await counts(id)).toEqual(before)
  })

  it('TC-A-2007 (b) a failure after the portfolio read in PATCH changes no currency', async () => {
    const { id, app } = await fresh()
    const p = (await app.inject({ method: 'POST', url: '/portfolios', payload: { name: 'P', currency: 'USD' } })).json().id as string
    const before = await counts(id)
    armed.fn = 'findOwnedPortfolio'
    const res = await app.inject({ method: 'PATCH', url: `/portfolios/${p}`, payload: { currency: 'THB' } })
    armed.fn = null
    expect(res.statusCode).toBe(500)
    expect(await counts(id)).toEqual(before)
    expect((await app.inject({ method: 'PATCH', url: `/portfolios/${p}`, payload: { currency: 'THB' } })).statusCode).toBe(200)
  })

  it('TC-A-2007 (c) a failure after the auto-created Main insert leaves no Main, no trade, no cache', async () => {
    const { id, app } = await fresh()
    const s = await seedStock(t.handle, id, `FC${id.slice(0, 6).toUpperCase()}`)
    await withProbe(async () => {
      const res = await app.inject({ method: 'POST', url: `/stocks/${s}/transactions`, payload: buy({ note: 'BOOM-2007' }) })
      expect(res.statusCode).toBe(500)
    })
    expect(await counts(id)).toMatchObject({ portfolios: [], trades: 0, holdings: 0, cache: 0 })
    // The retry: no Main was left behind (its name is free), and once Main exists and is funded the trade goes in.
    const main = await app.inject({ method: 'POST', url: '/portfolios', payload: { currency: 'USD', name: 'Main' } })
    expect(main.statusCode).toBe(201)
    await fundFor(t.handle, id, main.json().id, 'USD', '100')
    expect((await app.inject({ method: 'POST', url: `/stocks/${s}/transactions`, payload: buy({ portfolioId: main.json().id }) })).statusCode).toBe(201)
  })

  it('TC-A-2007 (d) a failure after the stock insert of firstBuy leaves no stock', async () => {
    const { id, app } = await fresh()
    const p = (await app.inject({ method: 'POST', url: '/portfolios', payload: { name: 'P', currency: 'USD' } })).json().id as string
    const before = await counts(id)
    await withProbe(async () => {
      const res = await app.inject({ method: 'POST', url: '/stocks', payload: { ticker: 'FD', market: 'US', exchange: 'NASDAQ', name: 'FD', firstBuy: buy({ portfolioId: p, note: 'BOOM-2007' }) } })
      expect(res.statusCode).toBe(500)
    })
    expect(await counts(id)).toEqual(before)
  })
})

describe('log privacy', () => {
  it('TC-A-2024 no sentinel name, description, price, fee or share count reaches a log line, including the 409 branches', async () => {
    const { id, app } = await fresh()
    logs.length = 0
    const S = { name: 'SENTINEL-2024-NAME', desc: 'SENTINEL-2024-DESC', shares: '7771234.5', price: '8884567.25', fee: '9997890.75' }
    const used = (await app.inject({ method: 'POST', url: '/portfolios', payload: { name: S.name, description: S.desc, currency: 'USD' } })).json().id as string
    const thb = (await app.inject({ method: 'POST', url: '/portfolios', payload: { name: 'Plain', currency: 'THB' } })).json().id as string
    const unset = (await pool().query("insert into app.portfolios (user_id, name, name_key) values ($1,'SENTINEL-2024-UNSET','sentinel-2024-unset') returning id", [id])).rows[0].id as string
    // two buys of about 6.9e13 each (the 201 and the firstBuy) need the cash first
    // (a deposit and the summary's balance hold at most 14 whole digits, so the second deposit comes after the first buy)
    await fundFor(t.handle, id, used, 'USD', '99999999999999')
    const s = await seedStock(t.handle, id, `PV${id.slice(0, 6).toUpperCase()}`)
    const body = (portfolioId: string) => buy({ portfolioId, shares: S.shares, price: S.price, fee: S.fee })
    const results = [
      await app.inject({ method: 'POST', url: `/stocks/${s}/transactions`, payload: body(used) }), // 201
      await app.inject({ method: 'POST', url: `/stocks/${s}/transactions`, payload: body(unset) }), // 409 unset
      await app.inject({ method: 'POST', url: `/stocks/${s}/transactions`, payload: body(thb) }), // 409 mismatch
      await app.inject({ method: 'PATCH', url: `/portfolios/${used}`, payload: { name: `${S.name}-2`, currency: 'THB' } }), // 409 locked
      await app.inject({ method: 'PATCH', url: `/portfolios/${unset}`, payload: { currency: 'USD', description: S.desc } }), // 200
      await (async () => {
        await fundFor(t.handle, id, used, 'USD', '99999999999999')
        return app.inject({ method: 'POST', url: '/stocks', payload: { ticker: 'PV2', market: 'US', exchange: 'NASDAQ', name: 'n', firstBuy: body(used) } })
      })(),
      await app.inject({ method: 'GET', url: '/exports/backup.json' }),
    ]
    expect(results.map((r) => r.statusCode)).toEqual([201, 409, 409, 409, 200, 201, 200])
    for (const r of results.slice(1, 4)) expect(typeof r.json().requestId).toBe('string')
    expect(logs.length).toBeGreaterThan(0)
    const text = logs.join('\n')
    for (const secret of [S.name, S.desc, S.shares, S.price, S.fee, 'SENTINEL-2024']) expect(text.includes(secret)).toBe(false)
  })
})
