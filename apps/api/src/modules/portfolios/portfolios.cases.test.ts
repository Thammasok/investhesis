import { BackupV6, BackupV12, applyStockFilters, positionOf } from '@investhesis/domain'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { fundFor, seedStock } from '../../../test/seed.ts'

// Portfolios v1.0 T-010: TC-A-1900..1945 (docs/features/portfolios/v1.0/test-cases.md). DB-backed.
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
const call = (app: FastifyInstance, method: Method, url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const pool = () => t.handle.pool
const fresh = async () => {
  const id = newUserId()
  return { id, app: await t.appFor(id) }
}
const make = async (app: FastifyInstance, name: string, currency: 'USD' | 'THB' = 'USD') =>
  (await call(app, 'POST', '/portfolios', { currency, name })).json() as { id: string; name: string }
// Since Portfolio Cash a buy needs cash: a deposit straight into the table, far before any test trade.
const fund = (userId: string, portfolio: { id: string }, currency: 'USD' | 'THB' = 'USD') => fundFor(t.handle, userId, portfolio.id, currency, '1000000')
const tx = (app: FastifyInstance, stock: string, body: Record<string, unknown>) =>
  call(app, 'POST', `/stocks/${stock}/transactions`, { type: 'buy', date: '2026-01-10', shares: '10', price: '100', ...body })
const log = async (app: FastifyInstance, stock: string) => (await call(app, 'GET', `/stocks/${stock}/transactions`)).json()
type Pos = { portfolioId: string; position: { shares: string; averageCost: string | null; costBasis: string | null; soldOut: boolean } }
const rowOf = (positions: Pos[], id: string) => positions.find((p) => p.portfolioId === id)?.position

describe('portfolio lifecycle', () => {
  it('TC-A-1900 create, read and rename', async () => {
    const { app } = await fresh()
    const made = await call(app, 'POST', '/portfolios', { currency: 'THB', name: '  Dime ', description: 'Broker A' })
    expect(made.statusCode).toBe(201)
    expect(made.json()).toMatchObject({ name: 'Dime', description: 'Broker A', heldStocks: 0, transactions: 0, costBasis: { USD: null, THB: null } })
    expect((await call(app, 'GET', '/portfolios')).json().items.map((p: { name: string }) => p.name)).toEqual(['Dime'])
    const renamed = await call(app, 'PATCH', `/portfolios/${made.json().id}`, { name: 'DIME' })
    expect([renamed.statusCode, renamed.json().name]).toEqual([200, 'DIME'])
    expect(renamed.json().updatedAt > made.json().updatedAt).toBe(true)
  })

  it.each([
    ['empty', { currency: 'THB', name: '' }],
    ['blank', { currency: 'THB', name: '   ' }],
    ['61 code points', { currency: 'THB', name: 'x'.repeat(61) }],
    ['61 emoji', { currency: 'THB', name: '😀'.repeat(61) }],
    ['description 501', { currency: 'THB', name: 'D', description: 'y'.repeat(501) }],
    ['unknown key', { currency: 'THB', name: 'D', userId: 'x' }],
    ['number name', { currency: 'THB', name: 5 }],
  ])('TC-A-1901 refuses %s with a 400 on its path', async (_, body) => {
    const { app } = await fresh()
    const res = await call(app, 'POST', '/portfolios', body)
    expect(res.statusCode).toBe(400)
    expect(res.json().code).toBe('validation_failed')
    expect((await call(app, 'GET', '/portfolios')).json().items).toEqual([])
  })

  it('TC-A-1901 accepts 60 code points, 60 emoji and Thai; a taken name names the owner of it', async () => {
    const { app } = await fresh()
    for (const name of ['x'.repeat(60), '😀'.repeat(60), 'ก']) expect((await call(app, 'POST', '/portfolios', { currency: 'THB', name })).statusCode).toBe(201)
    const dup = await call(app, 'POST', '/portfolios', { currency: 'THB', name: ' X'.repeat(0) + 'X'.repeat(60) })
    expect([dup.statusCode, dup.json().code, dup.json().existingName]).toEqual([409, 'portfolio_exists', 'x'.repeat(60)])
  })

  it('TC-A-1912 delete rules: empty, with trades, the only one, the raw foreign key', async () => {
    const { app, id } = await fresh()
    const [dime, empty] = [await make(app, 'Dime'), await make(app, 'Empty')]
    const s = await seedStock(t.handle, id, 'D1912')
    await fund(id, dime)
    await tx(app, s, { portfolioId: dime.id })
    const busy = await call(app, 'DELETE', `/portfolios/${dime.id}`)
    expect([busy.statusCode, busy.json().code, busy.json().transactions]).toEqual([409, 'portfolio_not_empty', 1])
    await expect(pool().query('delete from app.portfolios where id=$1', [dime.id])).rejects.toMatchObject({ code: '23503' })
    expect((await call(app, 'DELETE', `/portfolios/${empty.id}`)).json().snapshot.name).toBe('Empty')
    const solo = await fresh()
    const only = await make(solo.app, 'Solo')
    expect((await call(solo.app, 'DELETE', `/portfolios/${only.id}`)).json().code).toBe('last_portfolio')
  })

  it('TC-A-1913 restore keeps id and times; a second restore and a taken name are 409', async () => {
    const { app } = await fresh()
    await make(app, 'Keep')
    const gone = await make(app, 'Gone')
    const snap = (await call(app, 'DELETE', `/portfolios/${gone.id}`)).json().snapshot
    const back = await call(app, 'POST', '/portfolios/restore', { entry: snap })
    expect([back.statusCode, back.json().id, back.json().createdAt, back.json().updatedAt]).toEqual([201, gone.id, snap.createdAt, snap.updatedAt])
    expect((await call(app, 'POST', '/portfolios/restore', { entry: snap })).json().code).toBe('portfolio_restore_exists')
    await call(app, 'DELETE', `/portfolios/${gone.id}`)
    await make(app, 'GONE')
    expect((await call(app, 'POST', '/portfolios/restore', { entry: snap })).json().code).toBe('portfolio_exists')
  })

  it('TC-A-1916 the limit is 50: the 50th is created, the 51st is refused', async () => {
    const { app, id } = await fresh()
    await pool().query("insert into app.portfolios (user_id, name, name_key) select $1, 'P' || g, 'p' || g from generate_series(1, 49) g", [id])
    expect((await call(app, 'POST', '/portfolios', { currency: 'THB', name: 'Fiftieth' })).statusCode).toBe(201)
    const res = await call(app, 'POST', '/portfolios', { currency: 'THB', name: 'Fifty-first' })
    expect([res.statusCode, res.json().code, res.json().limit]).toEqual([409, 'portfolio_limit', 50])
  })

  it('TC-A-1918 order is by folded name, then id, with no locale compare', async () => {
    const { app } = await fresh()
    for (const n of ['b', 'A', 'ก', 'Z']) await make(app, n)
    const names = (await call(app, 'GET', '/portfolios')).json().items.map((p: { name: string }) => p.name)
    expect(names).toEqual(['A', 'b', 'Z', 'ก'])
  })
})

describe('positions per portfolio', () => {
  const seedTwo = async (rows: [string, Record<string, unknown>][]) => {
    const { app, id } = await fresh()
    const dime = await make(app, 'Dime')
    const sbito = await make(app, 'SBITO')
    await fund(id, dime)
    await fund(id, sbito)
    const s = await seedStock(t.handle, id, `P${Math.random().toString(36).slice(2, 8).toUpperCase()}`)
    for (const [who, body] of rows) {
      const res = await tx(app, s, { portfolioId: who === 'D' ? dime.id : sbito.id, ...body })
      expect([res.statusCode, res.json().code]).toEqual([201, undefined])
    }
    return { app, id, s, dime, sbito }
  }

  it('TC-A-1902 S1 and S2: a split log shows each row and the exact total', async () => {
    const s1 = await seedTwo([['D', { shares: '10', price: '100' }], ['S', { shares: '10', price: '111', date: '2026-01-11' }]])
    const a = await log(s1.app, s1.s)
    expect([rowOf(a.positions, s1.dime.id)?.averageCost, rowOf(a.positions, s1.sbito.id)?.costBasis]).toEqual(['100.0000', '1110.00'])
    expect([a.position.shares, a.position.averageCost, a.position.costBasis]).toEqual(['20', '105.5000', '2110.00'])
    const s2 = await seedTwo([['D', { shares: '10', price: '100' }], ['D', { shares: '5', price: '104', date: '2026-01-11' }], ['S', { shares: '10', price: '111', date: '2026-01-12' }]])
    const b = await log(s2.app, s2.s)
    expect([rowOf(b.positions, s2.dime.id)?.averageCost, rowOf(b.positions, s2.dime.id)?.costBasis]).toEqual(['101.3333', '1520.00'])
    expect([b.position.shares, b.position.averageCost, b.position.costBasis]).toEqual(['25', '105.2000', '2630.00'])
  })

  it('TC-A-1902 S3 and S4: a sell in one leaves the other alone; sold out keeps its row', async () => {
    const base: [string, Record<string, unknown>][] = [['D', { shares: '10', price: '100' }], ['D', { shares: '5', price: '104', date: '2026-01-11' }], ['S', { shares: '10', price: '111', date: '2026-01-12' }]]
    const s3 = await seedTwo([...base, ['D', { type: 'sell', shares: '5', price: '120', date: '2026-02-01' }]])
    const a = await log(s3.app, s3.s)
    expect([a.position.shares, a.position.averageCost, a.position.costBasis]).toEqual(['20', '106.1667', '2123.33'])
    expect(rowOf(a.positions, s3.dime.id)?.costBasis).toBe('1013.33')
    const s4 = await seedTwo([...base, ['D', { type: 'sell', shares: '15', price: '120', date: '2026-02-01' }]])
    const b = await log(s4.app, s4.s)
    expect(rowOf(b.positions, s4.dime.id)?.soldOut).toBe(true)
    expect([b.position.shares, b.position.averageCost]).toEqual(['10', '111.0000'])
  })

  it('TC-A-1902 S8: a non-terminating average per portfolio and an exact total', async () => {
    const r = await seedTwo([['D', { shares: '1', price: '100' }], ['D', { shares: '2', price: '100.01', date: '2026-01-11' }], ['S', { shares: '1', price: '0', date: '2026-01-12' }]])
    const a = await log(r.app, r.s)
    expect(rowOf(a.positions, r.dime.id)?.averageCost).toBe('100.0067')
    expect([a.position.shares, a.position.costBasis, a.position.averageCost]).toEqual(['4', '300.02', '75.0050'])
  })

  it('TC-A-1902 S10: a sell first is refused with the portfolio and date', async () => {
    const r = await seedTwo([])
    const res = await tx(r.app, r.s, { type: 'sell', portfolioId: r.dime.id, date: '2026-03-01' })
    expect([res.statusCode, res.json().code, res.json().portfolioId, res.json().date]).toEqual([409, 'negative_position', r.dime.id, '2026-03-01'])
  })

  it('TC-A-1903 a one-portfolio log equals positionOf and GET /stocks holding is the total', async () => {
    const { app, id } = await fresh()
    const main = await make(app, 'Main')
    await fund(id, main)
    const s = await seedStock(t.handle, id, 'ONE1903')
    let seed = 1903
    const rnd = (k: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff), seed % k)
    for (let i = 0; i < 12; i++) await tx(app, s, { portfolioId: main.id, shares: String(1 + rnd(9)), price: String(1 + rnd(300)), fee: rnd(2) ? '1.5' : undefined, date: `2026-02-${10 + i}` })
    const a = await log(app, s)
    expect(a.position).toEqual(JSON.parse(JSON.stringify(positionOf(a.transactions))))
    const stock = (await call(app, 'GET', `/stocks/${s}`)).json()
    expect(Number(stock.holding.shares)).toBe(Number(a.position.shares))
    expect(stock.holding.averageCost).toBe(a.position.averageCost)
  })

  it('TC-A-1904 GET /stocks carries held portfolios only; holding is the total', async () => {
    const r = await seedTwo([['D', { shares: '10', price: '100' }], ['S', { shares: '4', price: '50', date: '2026-01-11' }], ['S', { type: 'sell', shares: '4', price: '60', date: '2026-02-01' }]])
    const stock = (await call(r.app, 'GET', `/stocks/${r.s}`)).json()
    expect(stock.portfolios).toEqual([{ portfolioId: r.dime.id, shares: '10.0000', averageCost: '100.0000', costCurrency: 'USD' }])
    expect(stock.holding).toMatchObject({ shares: '10.0000' })
  })
})

describe('per portfolio negative rule', () => {
  const setup = async () => {
    const { app, id } = await fresh()
    const dime = await make(app, 'Dime')
    const sbito = await make(app, 'SBITO')
    await fund(id, dime)
    await fund(id, sbito)
    const s = await seedStock(t.handle, id, `N${Math.random().toString(36).slice(2, 8).toUpperCase()}`)
    return { app, id, dime, sbito, s }
  }

  it('TC-A-1905 add: a sell is covered by its own portfolio only', async () => {
    const r = await setup()
    await tx(r.app, r.s, { portfolioId: r.dime.id })
    const none = await tx(r.app, r.s, { type: 'sell', portfolioId: r.sbito.id, shares: '5', date: '2026-02-01' })
    expect([none.statusCode, none.json().code, none.json().portfolioId, none.json().date]).toEqual([409, 'negative_position', r.sbito.id, '2026-02-01'])
    expect((await tx(r.app, r.s, { type: 'sell', portfolioId: r.dime.id, shares: '5', date: '2026-02-01' })).statusCode).toBe(201)
    await tx(r.app, r.s, { portfolioId: r.sbito.id, date: '2026-01-11' })
    const over = await tx(r.app, r.s, { type: 'sell', portfolioId: r.dime.id, shares: '15', date: '2026-02-02' })
    expect([over.statusCode, over.json().portfolioId]).toEqual([409, r.dime.id])
    expect((await log(r.app, r.s)).transactions).toHaveLength(3)
  })

  it('TC-A-1906 edit: a portfolio change that strands a sell is refused, an allowed one keeps the total', async () => {
    const r = await setup()
    const buy = (await tx(r.app, r.s, { portfolioId: r.dime.id, date: '2026-06-01' })).json().transaction
    await tx(r.app, r.s, { type: 'sell', portfolioId: r.dime.id, shares: '5', date: '2026-06-05' })
    const bad = await call(r.app, 'PATCH', `/stocks/${r.s}/transactions/${buy.id}`, { portfolioId: r.sbito.id })
    expect([bad.statusCode, bad.json().code, bad.json().portfolioId, bad.json().date]).toEqual([409, 'negative_position', r.dime.id, '2026-06-05'])
    const before = (await log(r.app, r.s)).position
    const sbBuy = (await tx(r.app, r.s, { portfolioId: r.sbito.id, date: '2026-06-02' })).json().transaction
    const sell = (await log(r.app, r.s)).transactions.find((e: { type: string }) => e.type === 'sell')
    const ok = await call(r.app, 'PATCH', `/stocks/${r.s}/transactions/${sell.id}`, { portfolioId: r.sbito.id })
    expect(ok.statusCode).toBe(200)
    expect(sbBuy.id).toBeTruthy()
    expect((await log(r.app, r.s)).position.shares).toBe('15')
    expect(before.shares).toBe('5')
  })

  it('TC-A-1907 delete and restore: a blocked delete names portfolio and date; restore into a gone portfolio is portfolio_gone', async () => {
    const r = await setup()
    const buy = (await tx(r.app, r.s, { portfolioId: r.dime.id, date: '2026-06-01' })).json().transaction
    await tx(r.app, r.s, { type: 'sell', portfolioId: r.dime.id, shares: '5', date: '2026-06-05' })
    await tx(r.app, r.s, { portfolioId: r.sbito.id, date: '2026-06-02' })
    const blocked = await call(r.app, 'DELETE', `/stocks/${r.s}/transactions/${buy.id}`)
    expect([blocked.statusCode, blocked.json().portfolioId, blocked.json().date]).toEqual([409, r.dime.id, '2026-06-05'])
    const other = (await log(r.app, r.s)).transactions.find((e: { portfolioId: string }) => e.portfolioId === r.sbito.id)
    const del = await call(r.app, 'DELETE', `/stocks/${r.s}/transactions/${other.id}`)
    expect(del.statusCode).toBe(200)
    await call(r.app, 'POST', `/portfolios/${r.sbito.id}/move`, { to: r.dime.id })
    // SBITO's own deposit stays behind (a move carries trades only) and would keep it from being deleted
    await pool().query('delete from app.cash_entries where portfolio_id=$1', [r.sbito.id])
    expect((await call(r.app, 'DELETE', `/portfolios/${r.sbito.id}`)).statusCode).toBe(200)
    const gone = await call(r.app, 'POST', `/stocks/${r.s}/transactions/restore`, { entry: del.json().snapshot })
    expect([gone.statusCode, gone.json().code]).toEqual([409, 'portfolio_gone'])
  })

  it('TC-A-1911 a trade changes portfolio and both caches follow', async () => {
    const r = await setup()
    const e = (await tx(r.app, r.s, { portfolioId: r.dime.id })).json().transaction
    const res = await call(r.app, 'PATCH', `/stocks/${r.s}/transactions/${e.id}`, { portfolioId: r.sbito.id })
    expect(res.statusCode).toBe(200)
    const rows = (await pool().query('select portfolio_id from app.portfolio_holdings where stock_id=$1', [r.s])).rows
    expect(rows.map((x) => x.portfolio_id)).toEqual([r.sbito.id])
    const foreign = await fresh()
    const theirs = await make(foreign.app, 'Theirs')
    const bad = await call(r.app, 'PATCH', `/stocks/${r.s}/transactions/${e.id}`, { portfolioId: theirs.id })
    expect([bad.statusCode, bad.json().field]).toEqual([404, 'portfolioId'])
  })
})

describe('implicit Main and first buys', () => {
  it('TC-A-1908 the first trade creates Main; once portfolios exist the id is required', async () => {
    // Since Portfolio Cash a trade alone cannot create Main (no cash to start from); `firstBuy.deposit` can.
    const { app } = await fresh()
    const first = await call(app, 'POST', '/stocks', { ticker: 'MAIN1908', market: 'US', exchange: 'NASDAQ', name: 'MAIN1908', firstBuy: { type: 'buy', date: '2026-01-10', shares: '10', price: '100', deposit: '1000' } })
    expect(first.statusCode).toBe(201)
    const s = first.json().id as string
    const items = (await call(app, 'GET', '/portfolios')).json().items
    expect(items.map((p: { name: string; transactions: number }) => [p.name, p.transactions])).toEqual([['Main', 1]])
    const missing = await tx(app, s, { date: '2026-01-11' })
    expect([missing.statusCode, missing.json().errors[0].path]).toEqual([400, 'portfolioId'])
  })

  it('TC-A-1910 POST /stocks firstBuy: Main when none, id required after, a foreign id leaves no stock', async () => {
    const { app } = await fresh()
    const buy = { type: 'buy', date: '2026-01-10', shares: '3', price: '10', deposit: '1000' }
    const body = (ticker: string, extra: object = {}) => ({ ticker, market: 'US', exchange: 'NASDAQ', name: ticker, firstBuy: { ...buy, ...extra } })
    expect((await call(app, 'POST', '/stocks', body('FB1'))).statusCode).toBe(201)
    expect((await call(app, 'GET', '/portfolios')).json().items.map((p: { name: string }) => p.name)).toEqual(['Main'])
    expect((await call(app, 'POST', '/stocks', body('FB2'))).statusCode).toBe(400)
    const foreign = await fresh()
    const theirs = await make(foreign.app, 'Theirs')
    const res = await call(app, 'POST', '/stocks', body('FB3', { portfolioId: theirs.id }))
    expect(res.statusCode).toBe(404)
    expect((await call(app, 'GET', '/stocks')).json().items.map((x: { ticker: string }) => x.ticker).sort()).toEqual(['FB1'])
  })

  it('TC-A-1944 deleting a stock removes its trades and both cache rows; portfolios stay', async () => {
    const { app, id } = await fresh()
    const dime = await make(app, 'Dime')
    const s = await seedStock(t.handle, id, 'DEL1944')
    await fund(id, dime)
    await tx(app, s, { portfolioId: dime.id })
    expect((await call(app, 'DELETE', `/stocks/${s}`)).statusCode).toBe(204)
    const n = async (table: string) => Number((await pool().query(`select count(*)::int c from app.${table} where user_id=$1`, [id])).rows[0].c)
    expect([await n('share_transactions'), await n('portfolio_holdings'), await n('holdings'), await n('portfolios')]).toEqual([0, 0, 0, 1])
  })
})

describe('moves', () => {
  it('TC-A-1914 move all merges by date order, both caches follow, bad targets are refused', async () => {
    const { app, id } = await fresh()
    const [dime, sbito] = [await make(app, 'Dime'), await make(app, 'SBITO')]
    const [a, b] = [await seedStock(t.handle, id, 'MA1914'), await seedStock(t.handle, id, 'MB1914')]
    await fund(id, dime)
    await fund(id, sbito)
    for (const [s, p, d] of [[a, dime, '2026-01-10'], [a, dime, '2026-01-12'], [b, dime, '2026-01-11'], [b, dime, '2026-01-13'], [a, sbito, '2026-01-11'], [b, sbito, '2026-01-12']] as const) await tx(app, s, { portfolioId: p.id, date: d })
    const res = await call(app, 'POST', `/portfolios/${dime.id}/move`, { to: sbito.id })
    expect([res.statusCode, res.json()]).toEqual([200, { moved: 4, stocks: 2 }])
    const items = Object.fromEntries((await call(app, 'GET', '/portfolios')).json().items.map((p: { name: string }) => [p.name, p]))
    expect([items.Dime.transactions, items.SBITO.transactions, items.Dime.heldStocks]).toEqual([0, 6, 0])
    expect((await call(app, 'POST', `/portfolios/${dime.id}/move`, { to: dime.id })).statusCode).toBe(400)
    expect((await call(app, 'POST', `/portfolios/${dime.id}/move`, { to: '00000000-0000-4000-8000-000000000001' })).statusCode).toBe(404)
    expect((await call(app, 'POST', `/portfolios/${dime.id}/move`, { to: 'abc' })).statusCode).toBe(400)
  })

  it('TC-A-1915 moving an empty portfolio writes nothing', async () => {
    const { app } = await fresh()
    const [a, b] = [await make(app, 'A'), await make(app, 'B')]
    const before = (await call(app, 'GET', '/portfolios')).json()
    const res = await call(app, 'POST', `/portfolios/${a.id}/move`, { to: b.id })
    expect([res.statusCode, res.json()]).toEqual([200, { moved: 0, stocks: 0 }])
    expect((await call(app, 'GET', '/portfolios')).json()).toEqual(before)
  })

  it('TC-A-1934 a trade added while a move runs is never lost (10 runs)', async () => {
    for (let run = 0; run < 10; run++) {
      const { app, id } = await fresh()
      const [a, b] = [await make(app, 'A'), await make(app, 'B')]
      const s = await seedStock(t.handle, id, `RC${run}`)
      await fund(id, a)
      await fund(id, b)
      await tx(app, s, { portfolioId: a.id })
      const [moved, added] = await Promise.all([call(app, 'POST', `/portfolios/${a.id}/move`, { to: b.id }), tx(app, s, { portfolioId: a.id, date: '2026-01-11' })])
      expect(moved.statusCode).toBe(200)
      expect([201, 404, 409]).toContain(added.statusCode)
      const all = (await log(app, s)).transactions
      expect(all).toHaveLength(added.statusCode === 201 ? 2 : 1)
      const cache = (await pool().query('select portfolio_id, shares::text from app.portfolio_holdings where stock_id=$1', [s])).rows
      const want = new Map<string, number>()
      for (const e of all as { portfolioId: string; shares: string }[]) want.set(e.portfolioId, (want.get(e.portfolioId) ?? 0) + Number(e.shares))
      expect(cache.map((r) => [r.portfolio_id, Number(r.shares)]).sort()).toEqual([...want].sort())
    }
  })

  it('TC-A-1932 two creates of one name race: one 201, one 409 (20 runs)', async () => {
    for (let run = 0; run < 20; run++) {
      const { app } = await fresh()
      const [x, y] = await Promise.all([call(app, 'POST', '/portfolios', { currency: 'THB', name: 'Dime' }), call(app, 'POST', '/portfolios', { currency: 'THB', name: 'dime' })])
      expect([x.statusCode, y.statusCode].sort()).toEqual([201, 409])
    }
  })
})

describe('summaries and compatibility', () => {
  it('TC-A-1917 summaries count held stocks only and sum the basis per currency', async () => {
    const { app, id } = await fresh()
    const dime = await make(app, 'Dime')
    const [usd, sold] = [await seedStock(t.handle, id, 'U1917'), await seedStock(t.handle, id, 'S1917')]
    const thb = (await call(app, 'POST', '/stocks', { ticker: 'T1917', market: 'TH', exchange: 'SET', name: 'T' })).json().id
    const baht = await make(app, 'Baht', 'THB')
    await fund(id, dime)
    await fund(id, baht, 'THB')
    await tx(app, usd, { portfolioId: dime.id, shares: '3', price: '10.005' })
    await tx(app, sold, { portfolioId: dime.id })
    await tx(app, sold, { portfolioId: dime.id, type: 'sell', date: '2026-02-01' })
    await tx(app, thb, { portfolioId: baht.id, shares: '100', price: '35.5' })
    const items = (await call(app, 'GET', '/portfolios')).json().items as { name: string }[]
    expect(items.find((p) => p.name === 'Dime')).toMatchObject({ heldStocks: 1, transactions: 3, costBasis: { USD: '30.02', THB: null } })
    expect(items.find((p) => p.name === 'Baht')).toMatchObject({ heldStocks: 1, transactions: 1, costBasis: { USD: null, THB: '3550.00' } })
  })

  it('TC-A-1927 backup v7 has portfolios and portfolioId; a v6 file still parses with BackupV6', async () => {
    const { app, id } = await fresh()
    const dime = await make(app, 'Dime')
    const s = await seedStock(t.handle, id, 'BK1927')
    await fund(id, dime)
    await tx(app, s, { portfolioId: dime.id })
    const body = BackupV12.parse((await call(app, 'GET', '/exports/backup.json')).json())
    expect([body.formatVersion, body.portfolios.map((x) => x.name), body.transactions[0]?.portfolioId]).toEqual([12, ['Dime'], dime.id])
    const v6 = { ...body, formatVersion: 6, portfolios: undefined, cash: undefined, ceoYears: undefined, financials: undefined, notes: undefined, transactions: body.transactions.map(({ portfolioId: _p, ...rest }) => rest) }
    expect(BackupV6.safeParse(JSON.parse(JSON.stringify(v6))).success).toBe(true)
  })

  it('TC-A-1928 the CSV keeps its 27 columns and has no portfolio column', async () => {
    const { app, id } = await fresh()
    const dime = await make(app, 'Dime')
    const s = await seedStock(t.handle, id, 'CSV1928')
    await tx(app, s, { portfolioId: dime.id })
    const csv = (await call(app, 'GET', '/exports/backup.csv')).body.replace(/^﻿/, '')
    const header = (csv.split('\r\n')[0] ?? '').split(',')
    expect(header).toHaveLength(27)
    expect(header.some((h) => /portfolio/i.test(h))).toBe(false)
  })

  it('TC-A-1940 the OpenAPI document lists the portfolio routes behind bearerAuth', async () => {
    const spec = (await call(t.app, 'GET', '/openapi.json')).json()
    for (const [path, method] of [['/portfolios', 'get'], ['/portfolios', 'post'], ['/portfolios/{id}', 'patch'], ['/portfolios/{id}', 'delete'], ['/portfolios/restore', 'post'], ['/portfolios/{id}/move', 'post']] as const) {
      expect(spec.paths[path]?.[method], `${method} ${path}`).toBeTruthy()
    }
    expect(JSON.stringify(spec.paths['/portfolios'])).toContain('bearerAuth')
  })

  it('TC-A-1941 and TC-A-1942 old shapes survive: holding keeps its keys; the answer parses as before', async () => {
    const { app, id } = await fresh()
    const dime = await make(app, 'Dime')
    const s = await seedStock(t.handle, id, 'OLD1941')
    await fund(id, dime)
    await tx(app, s, { portfolioId: dime.id })
    const stock = (await call(app, 'GET', `/stocks/${s}`)).json()
    expect(Object.keys(stock.holding).sort()).toEqual(['averageCost', 'costCurrency', 'shares'])
    const answer = await log(app, s)
    expect(Object.keys(answer).sort()).toEqual(['heldUnknown', 'position', 'positions', 'transactions'])
  })

  it('TC-A-1920 isolation: another user cannot read, change, move, restore or trade into a portfolio', async () => {
    const a = await fresh()
    const b = await fresh()
    const theirs = await make(b.app, 'Theirs')
    const mine = await make(a.app, 'Mine')
    const s = await seedStock(t.handle, a.id, 'ISO1920')
    expect((await call(a.app, 'GET', '/portfolios')).json().items.map((p: { name: string }) => p.name)).toEqual(['Mine'])
    expect((await call(a.app, 'PATCH', `/portfolios/${theirs.id}`, { name: 'X' })).statusCode).toBe(404)
    expect((await call(a.app, 'POST', `/portfolios/${mine.id}/move`, { to: theirs.id })).statusCode).toBe(404)
    expect((await call(a.app, 'POST', `/portfolios/${theirs.id}/move`, { to: mine.id })).statusCode).toBe(404)
    const snap = (await call(b.app, 'DELETE', `/portfolios/${theirs.id}`)).statusCode
    expect(snap).toBe(409) // B's only portfolio: untouched by A's attempts
    expect((await tx(a.app, s, { portfolioId: theirs.id })).statusCode).toBe(404)
  })

  it('TC-A-1921 the composite foreign key refuses a trade pointing at another user\'s portfolio', async () => {
    const a = await fresh()
    const b = await fresh()
    const theirs = await make(b.app, 'Theirs')
    await make(a.app, 'Mine')
    const s = await seedStock(t.handle, a.id, 'FK1921')
    await expect(
      pool().query(
        "insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency) values ($1, $2, $3, 'buy', '2026-01-01', 1, 1, 'USD')",
        [a.id, s, theirs.id],
      ),
    ).rejects.toMatchObject({ code: '23503' })
  })
})

describe('filter over API data', () => {
  it('TC-A-1943 the portfolio filter matches held stocks by id, empty means held nowhere, OR within and AND across', async () => {
    const { app, id } = await fresh()
    const [dime, sbito] = [await make(app, 'Dime'), await make(app, 'SBITO')]
    await fund(id, dime)
    await fund(id, sbito)
    const [a, b, c] = [await seedStock(t.handle, id, 'FA1943'), await seedStock(t.handle, id, 'FB1943'), await seedStock(t.handle, id, 'FC1943')]
    await tx(app, a, { portfolioId: dime.id })
    await tx(app, b, { portfolioId: sbito.id })
    await tx(app, b, { portfolioId: dime.id, date: '2026-01-11' })
    void c
    const stocks = (await call(app, 'GET', '/stocks')).json().items
    const tickers = (filters: Record<string, string[]>) => applyStockFilters(stocks, { q: '', picks: new Map(Object.entries(filters).map(([k, v]) => [k, new Set(v)])) } as never).map((x: { ticker: string }) => x.ticker).sort()
    expect(tickers({ portfolio: [dime.id] })).toEqual(['FA1943', 'FB1943'])
    expect(tickers({ portfolio: [sbito.id] })).toEqual(['FB1943'])
    expect(tickers({ portfolio: [sbito.id, dime.id] })).toEqual(['FA1943', 'FB1943'])
    expect(tickers({ portfolio: [''] })).toEqual(['FC1943'])
    expect(tickers({ portfolio: [dime.id], market: ['TH'] })).toEqual([])
  })
})
