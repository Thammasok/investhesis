import { BackupV12 } from '@investhesis/domain'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { fundFor, seedStock } from '../../../test/seed.ts'
import * as real from './portfolios.repository.ts'

// Portfolios v1.0 T-010: TC-A-1909, 1919, 1929, 1930, 1931, 1936, 1943, 1945 (faults, snapshot, privacy). DB-backed.
const midway = vi.hoisted(() => ({ run: undefined as undefined | (() => Promise<void>) }))
vi.mock('../lists/lists.repository.ts', async (original) => {
  const r = await original<typeof import('../lists/lists.repository.ts')>()
  return {
    ...r,
    listMembershipsForUser: async (...args: Parameters<typeof r.listMembershipsForUser>) => {
      await midway.run?.()
      return r.listMembershipsForUser(...args)
    },
  }
})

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
  t = await buildTestApp(undefined, { portfoliosRepo: faulty() as never, logStream: { write: (l: string) => void logs.push(l) } })
})
afterAll(() => t.cleanup())

const pool = () => t.handle.pool
const fresh = async () => {
  const id = newUserId()
  return { id, app: await t.appFor(id) }
}
const post = (app: Awaited<ReturnType<typeof fresh>>['app'], url: string, payload: unknown) => app.inject({ method: 'POST', url, payload: payload as object })
const count = async (table: string, id: string) => Number((await pool().query(`select count(*)::int c from app.${table} where user_id=$1`, [id])).rows[0].c)

describe('atomic writes', () => {
  it('TC-A-1909 the implicit Main and the first trade commit together or not at all', async () => {
    const { id, app } = await fresh()
    const s = await seedStock(t.handle, id, 'ATOM1909')
    await pool().query("alter table app.share_transactions drop constraint if exists tx_probe_1909")
    await pool().query("alter table app.share_transactions add constraint tx_probe_1909 check (note is distinct from 'BOOM-1909') not valid")
    try {
      const res = await post(app, `/stocks/${s}/transactions`, { type: 'buy', date: '2026-01-10', shares: '1', price: '1', note: 'BOOM-1909' })
      expect(res.statusCode).toBe(500)
    } finally {
      await pool().query('alter table app.share_transactions drop constraint if exists tx_probe_1909')
    }
    expect([await count('portfolios', id), await count('share_transactions', id)]).toEqual([0, 0])
    // The retry: no Main was left behind (its name is free), and once Main exists and is funded the trade goes in.
    const main = await post(app, '/portfolios', { currency: 'USD', name: 'Main' })
    expect(main.statusCode).toBe(201)
    await fundFor(t.handle, id, main.json().id, 'USD', '10')
    expect((await post(app, `/stocks/${s}/transactions`, { type: 'buy', date: '2026-01-10', shares: '1', price: '1', portfolioId: main.json().id })).statusCode).toBe(201)
  })

  it('TC-A-1936 a restore with a fault after the insert stores nothing', async () => {
    const { id, app } = await fresh()
    await post(app, '/portfolios', { currency: 'THB', name: 'Keep' })
    const gone = (await post(app, '/portfolios', { currency: 'THB', name: 'Gone' })).json()
    const snap = (await app.inject({ method: 'DELETE', url: `/portfolios/${gone.id}` })).json().snapshot
    armed.fn = 'insertPortfolio'
    const res = await post(app, '/portfolios/restore', { entry: snap })
    armed.fn = null
    expect(res.statusCode).toBe(500)
    expect(await count('portfolios', id)).toBe(1)
    expect((await post(app, '/portfolios/restore', { entry: snap })).statusCode).toBe(201)
  })
})

describe('backup snapshot and privacy', () => {
  it('TC-A-1929 a portfolio committed mid-export never leaves a transaction pointing at a missing portfolio', async () => {
    const { id, app } = await fresh()
    const dime = (await post(app, '/portfolios', { currency: 'THB', name: 'Dime' })).json()
    const s = await seedStock(t.handle, id, 'SNAP1929')
    await fundFor(t.handle, id, dime.id, 'THB', '100')
    await post(app, `/stocks/${s}/transactions`, { type: 'buy', date: '2026-01-10', shares: '1', price: '1', portfolioId: dime.id })
    midway.run = async () => {
      midway.run = undefined
      await pool().query("insert into app.portfolios (user_id, name, name_key, currency) values ($1, 'Late', 'late', 'USD')", [id])
    }
    const body = BackupV12.parse((await app.inject({ method: 'GET', url: '/exports/backup.json' })).json())
    expect(body.portfolios.map((p) => p.name)).toEqual(['Dime'])
    const ids = new Set(body.portfolios.map((p) => p.id))
    for (const x of body.transactions) expect(ids.has(x.portfolioId)).toBe(true)
    const next = BackupV12.parse((await app.inject({ method: 'GET', url: '/exports/backup.json' })).json())
    expect(next.portfolios.map((p) => p.name)).toEqual(['Dime', 'Late'])
  })

  it('TC-A-1930 a sentinel name and description never reach a log line, through every portfolio write', async () => {
    const { app } = await fresh()
    logs.length = 0
    const NAME = 'SENTINEL-1930-NAME'
    const made = await post(app, '/portfolios', { currency: 'THB', name: NAME, description: 'SENTINEL-1930-DESC' })
    const other = (await post(app, '/portfolios', { currency: 'THB', name: 'Other' })).json()
    await app.inject({ method: 'PATCH', url: `/portfolios/${other.id}`, payload: { name: `${NAME}-2` } })
    await post(app, '/portfolios', { currency: 'THB', name: NAME.toLowerCase() })
    await post(app, `/portfolios/${made.json().id}/move`, { to: other.id })
    const snap = (await app.inject({ method: 'DELETE', url: `/portfolios/${made.json().id}` })).json().snapshot
    await post(app, '/portfolios/restore', { entry: snap })
    await app.inject({ method: 'GET', url: '/exports/backup.json' })
    expect(logs.length).toBeGreaterThan(0)
    expect(logs.filter((l) => l.includes('SENTINEL-1930')).length).toBe(0)
  })

  it('TC-A-1931 a forced 500 inside create answers a request id and no name or description', async () => {
    const { app } = await fresh()
    logs.length = 0
    armed.fn = 'insertPortfolio'
    const res = await post(app, '/portfolios', { currency: 'THB', name: 'SENTINEL-1931-NAME', description: 'SENTINEL-1931-DESC' })
    armed.fn = null
    expect(res.statusCode).toBe(500)
    expect(res.json().requestId).toBeTruthy()
    expect(res.body).not.toContain('SENTINEL-1931')
    expect(logs.join('\n')).not.toContain('SENTINEL-1931')
  })
})

describe('limits and the invariant', () => {
  it('TC-A-1945 the 1,000-trade cap counts per stock across portfolios', async () => {
    const { id, app } = await fresh()
    const [a, b] = [(await post(app, '/portfolios', { currency: 'THB', name: 'A' })).json(), (await post(app, '/portfolios', { currency: 'THB', name: 'B' })).json()]
    const s = await seedStock(t.handle, id, 'CAP1945')
    await pool().query(
      `insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency)
       select $1, $2, case when g % 2 = 0 then $3::uuid else $4::uuid end, 'buy', date '2020-01-01' + g, 1, 1, 'USD' from generate_series(1, 1000) g`,
      [id, s, a.id, b.id],
    )
    const res = await post(app, `/stocks/${s}/transactions`, { type: 'buy', date: '2026-01-10', shares: '1', price: '1', portfolioId: a.id })
    expect([res.statusCode, res.json().code]).toEqual([409, 'transaction_limit'])
  })

  it('TC-A-1919 holdings and portfolio_holdings equal the log after 60 random adds, edits, moves and deletes', async () => {
    const { id, app } = await fresh()
    const pfs = [(await post(app, '/portfolios', { currency: 'THB', name: 'A' })).json().id, (await post(app, '/portfolios', { currency: 'THB', name: 'B' })).json().id]
    const s = await seedStock(t.handle, id, 'INV1919')
    for (const p of pfs) await fundFor(t.handle, id, p, 'THB', '1000000')
    let seed = 1919
    const rnd = (k: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff), seed % k)
    for (let i = 0; i < 60; i++) {
      const list = (await app.inject({ method: 'GET', url: `/stocks/${s}/transactions` })).json().transactions as { id: string }[]
      const kind = rnd(4)
      if (kind < 2 || list.length === 0) await post(app, `/stocks/${s}/transactions`, { type: rnd(4) === 0 ? 'sell' : 'buy', date: `2026-03-${10 + rnd(15)}`, shares: String(1 + rnd(5)), price: String(1 + rnd(90)), portfolioId: pfs[rnd(2)] })
      else if (kind === 2) await app.inject({ method: 'PATCH', url: `/stocks/${s}/transactions/${(list[rnd(list.length)] as { id: string }).id}`, payload: { portfolioId: pfs[rnd(2)] } })
      else await app.inject({ method: 'DELETE', url: `/stocks/${s}/transactions/${(list[rnd(list.length)] as { id: string }).id}` })
      if (i % 20 === 19) await post(app, `/portfolios/${pfs[rnd(2)]}/move`, { to: pfs[rnd(2)] })
      const sums = (await pool().query("select portfolio_id, sum(case when type='buy' then shares else -shares end)::text s from app.share_transactions where stock_id=$1 group by 1", [s])).rows
      const want = sums.filter((r) => Number(r.s) > 0).map((r) => [r.portfolio_id, Number(r.s)]).sort()
      const got = (await pool().query('select portfolio_id, shares::text from app.portfolio_holdings where stock_id=$1', [s])).rows.map((r) => [r.portfolio_id, Number(r.shares)]).sort()
      expect(got).toEqual(want)
      const total = want.reduce((a, [, n]) => a + (n as number), 0)
      const h = (await pool().query('select shares::text from app.holdings where stock_id=$1', [s])).rows[0]
      expect(h ? Number(h.shares) : 0).toBe(total)
    }
  })
})
