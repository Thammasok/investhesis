import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'
import * as real from './portfolios.repository.ts'

// Portfolios v1.0 T-004: all or nothing under a fault, and a delete racing an add. DB-backed.
const fault: { armed: { fn: string; after: boolean } | null } = { armed: null }
function faulty(): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [name, fn] of Object.entries(real.portfoliosRepo)) {
    out[name] = async (...args: unknown[]) => {
      const hit = fault.armed?.fn === name
      if (hit && !fault.armed?.after) throw new Error(`boom before ${name}`)
      const result = await (fn as (...a: unknown[]) => unknown)(...args)
      if (hit && fault.armed?.after) throw new Error(`boom after ${name}`)
      return result
    }
  }
  return out
}

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(undefined, { portfoliosRepo: faulty() as never })
})
afterAll(() => t.cleanup())

const pool = () => t.handle.pool
const state = async (user: string) => ({
  entries: (await pool().query('select id, portfolio_id from app.share_transactions where user_id=$1 order by id', [user])).rows,
  holdings: (await pool().query('select stock_id, shares::text, average_cost::text from app.holdings where user_id=$1 order by stock_id', [user])).rows,
  cache: (await pool().query('select portfolio_id, stock_id, shares::text from app.portfolio_holdings where user_id=$1 order by portfolio_id, stock_id', [user])).rows,
  portfolios: (await pool().query('select id, name, updated_at from app.portfolios where user_id=$1 order by id', [user])).rows,
})

async function seed() {
  const id = newUserId()
  const app = await t.appFor(id)
  const mk = async (name: string) => (await app.inject({ method: 'POST', url: '/portfolios', payload: { name } })).json().id as string
  const [a, b] = [await mk('Aaa'), await mk('Bbb')]
  const stocks = [await seedStock(t.handle, id, `AT${id.slice(0, 6).toUpperCase()}1`), await seedStock(t.handle, id, `AT${id.slice(0, 6).toUpperCase()}2`)]
  for (const [i, s] of stocks.entries()) {
    await app.inject({ method: 'POST', url: `/stocks/${s}/transactions`, payload: { type: 'buy', date: '2026-01-10', shares: '10', price: '100', portfolioId: a } })
    await app.inject({ method: 'POST', url: `/stocks/${s}/transactions`, payload: { type: 'buy', date: '2026-01-11', shares: String(i + 1), price: '50', portfolioId: b } })
  }
  return { id, app, a, b, stocks }
}

describe('portfolio move and delete', () => {
  it.each(['lockStockRows', 'moveEntries', 'stockIdsIn'])('TC-A-1960 and TC-A-1935 a fault %s mid-move leaves both portfolios and both caches unchanged', async (fn) => {
    const { id, app, a, b } = await seed()
    const before = await state(id)
    for (const after of [false, true]) {
      fault.armed = { fn, after }
      const res = await app.inject({ method: 'POST', url: `/portfolios/${a}/move`, payload: { to: b } })
      fault.armed = null
      expect(res.statusCode).toBe(500)
      expect(await state(id)).toEqual(before)
    }
    const ok = await app.inject({ method: 'POST', url: `/portfolios/${a}/move`, payload: { to: b } })
    expect([ok.statusCode, ok.json()]).toEqual([200, { moved: 2, stocks: 2 }])
  })

  it('TC-A-1961 the caches equal the log after a move', async () => {
    const { id, app, a, b, stocks } = await seed()
    await app.inject({ method: 'POST', url: `/portfolios/${a}/move`, payload: { to: b } })
    const s = await state(id)
    expect(s.cache.map((r) => [r.portfolio_id, r.stock_id])).toEqual(stocks.map((st) => [b, st]).sort())
    expect(s.holdings.map((h) => h.shares)).toEqual(['11.0000', '12.0000'])
  })

  it('TC-A-1962 and TC-A-1933 a delete racing an add of a trade into the same portfolio: exactly one wins (20 runs)', async () => {
    for (let i = 0; i < 20; i++) {
      const id = newUserId()
      const app = await t.appFor(id)
      const mk = async (name: string) => (await app.inject({ method: 'POST', url: '/portfolios', payload: { name } })).json().id as string
      const [keep, target] = [await mk('Keep'), await mk('Target')]
      const s = await seedStock(t.handle, id, `RC${i}${id.slice(0, 5).toUpperCase()}`)
      const [del, add] = await Promise.all([
        app.inject({ method: 'DELETE', url: `/portfolios/${target}` }),
        app.inject({ method: 'POST', url: `/stocks/${s}/transactions`, payload: { type: 'buy', date: '2026-01-10', shares: '1', price: '1', portfolioId: target } }),
      ])
      const wins = [del.statusCode === 200, add.statusCode === 201]
      expect(wins.filter(Boolean)).toHaveLength(1)
      // The loser is refused: a delete over entries is 409, an add into a deleted portfolio is 404 (the lock orders them).
      expect([409, 404]).toContain(wins[0] ? add.statusCode : del.statusCode)
      const left = (await pool().query('select count(*)::int n from app.share_transactions where stock_id=$1 and portfolio_id not in (select id from app.portfolios where user_id=$2)', [s, id])).rows[0].n
      expect(left).toBe(0)
      expect(keep).toBeTruthy()
    }
  })
})
