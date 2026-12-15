import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { fundFor, seedStock } from '../../../test/seed.ts'

// Portfolios v1.0 T-004: TC-U-1940..1949 (the routes, the rules and the 404s). DB-backed.
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
const call = (app: FastifyInstance, method: Method, url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const fresh = async () => {
  const id = newUserId()
  return { id, app: await t.appFor(id) }
}
const make = async (app: FastifyInstance, name: string, currency: 'USD' | 'THB' = 'USD') => (await call(app, 'POST', '/portfolios', { currency, name })).json()
const trade = (app: FastifyInstance, stock: string, portfolioId: string, extra: object = {}) =>
  call(app, 'POST', `/stocks/${stock}/transactions`, { type: 'buy', date: '2026-01-10', shares: '10', price: '100', portfolioId, ...extra })
const pool = () => t.handle.pool

describe('portfolio routes', () => {
  it('TC-U-1940 create and list', async () => {
    const { app } = await fresh()
    const a = await call(app, 'POST', '/portfolios', { currency: 'THB', name: 'Dime' })
    const b = await call(app, 'POST', '/portfolios', { currency: 'THB', name: 'Aom', description: ' first ' })
    expect([a.statusCode, b.statusCode]).toEqual([201, 201])
    expect(b.headers['location']).toBe(`/portfolios/${b.json().id}`)
    const { items } = (await call(app, 'GET', '/portfolios')).json()
    expect(items.map((p: { name: string }) => p.name)).toEqual(['Aom', 'Dime'])
    expect(items[0]).toMatchObject({ description: 'first', heldStocks: 0, transactions: 0, costBasis: { USD: null, THB: null } })
  })

  it('TC-U-1941 a taken name is refused case-insensitively', async () => {
    const { app } = await fresh()
    const dime = await make(app, 'Dime')
    const res = await call(app, 'POST', '/portfolios', { currency: 'THB', name: ' dime ' })
    expect([res.statusCode, res.json().code, res.json().existingId, res.json().existingName]).toEqual([409, 'portfolio_exists', dime.id, 'Dime'])
  })

  it('TC-U-1942 case-only rename and unchanged patch', async () => {
    const { app } = await fresh()
    const dime = await make(app, 'Dime')
    const renamed = await call(app, 'PATCH', `/portfolios/${dime.id}`, { name: 'DIME' })
    expect([renamed.statusCode, renamed.json().name]).toEqual([200, 'DIME'])
    expect(renamed.json().updatedAt > dime.updatedAt).toBe(true)
    const again = await call(app, 'PATCH', `/portfolios/${dime.id}`, { name: 'DIME' })
    expect([again.statusCode, again.json().updatedAt]).toEqual([200, renamed.json().updatedAt])
    const clash = await make(app, 'Aom')
    const taken = await call(app, 'PATCH', `/portfolios/${clash.id}`, { name: 'dime' })
    expect([taken.statusCode, taken.json().code]).toEqual([409, 'portfolio_exists'])
    const empty = await call(app, 'PATCH', `/portfolios/${dime.id}`, {})
    expect(empty.statusCode).toBe(400)
  })

  it('TC-U-1943 summary figures', async () => {
    const { app, id } = await fresh()
    const [dime, sbito] = [await make(app, 'Dime'), await make(app, 'Sbito', 'THB')]
    const nvda = await seedStock(t.handle, id, 'NVDA1943')
    const msft = await seedStock(t.handle, id, 'MSFT1943')
    const ptt = (await call(app, 'POST', '/stocks', { ticker: 'PTT1943', market: 'TH', exchange: 'SET', name: 'PTT' })).json().id
    await fundFor(t.handle, id, dime.id, 'USD', '10000')
    await fundFor(t.handle, id, sbito.id, 'THB', '10000')
    await trade(app, nvda, dime.id)
    await trade(app, msft, dime.id, { shares: '4', price: '50' })
    await trade(app, msft, dime.id, { type: 'sell', date: '2026-02-01', shares: '4', price: '60' })
    await trade(app, ptt, sbito.id, { shares: '100', price: '35' })
    const { items } = (await call(app, 'GET', '/portfolios')).json()
    const byName = Object.fromEntries(items.map((p: { name: string }) => [p.name, p]))
    expect(byName.Dime).toMatchObject({ heldStocks: 1, transactions: 3, costBasis: { USD: '1000.00', THB: null } })
    expect(byName.Sbito).toMatchObject({ heldStocks: 1, transactions: 1, costBasis: { USD: null, THB: '3500.00' } })
  })

  it('TC-U-1944 delete rules', async () => {
    const { app, id } = await fresh()
    const [dime, empty] = [await make(app, 'Dime'), await make(app, 'Empty')]
    const s = await seedStock(t.handle, id, 'S1944')
    await fundFor(t.handle, id, dime.id, 'USD', '10000')
    await trade(app, s, dime.id)
    const busy = await call(app, 'DELETE', `/portfolios/${dime.id}`)
    expect([busy.statusCode, busy.json().code, busy.json().transactions]).toEqual([409, 'portfolio_not_empty', 1])
    const ok = await call(app, 'DELETE', `/portfolios/${empty.id}`)
    expect([ok.statusCode, ok.json().snapshot.id, ok.json().snapshot.name]).toEqual([200, empty.id, 'Empty'])
    const other = await fresh()
    const solo = await make(other.app, 'Solo')
    const last = await call(other.app, 'DELETE', `/portfolios/${solo.id}`)
    expect([last.statusCode, last.json().code]).toEqual([409, 'last_portfolio'])
  })

  it('TC-U-1945 restore after delete', async () => {
    const { app } = await fresh()
    await make(app, 'Dime')
    const empty = await make(app, 'Empty')
    const snapshot = (await call(app, 'DELETE', `/portfolios/${empty.id}`)).json().snapshot
    const back = await call(app, 'POST', '/portfolios/restore', { entry: snapshot })
    expect([back.statusCode, back.json().id, back.json().createdAt]).toEqual([201, empty.id, snapshot.createdAt])
    const twice = await call(app, 'POST', '/portfolios/restore', { entry: snapshot })
    expect([twice.statusCode, twice.json().code]).toEqual([409, 'portfolio_restore_exists'])
    const bad = await call(app, 'POST', '/portfolios/restore', { entry: { ...snapshot, extra: 1 } })
    expect([bad.statusCode, bad.json().errors[0].path]).toEqual([400, 'entry.extra'])
  })

  it('TC-U-1946 restore when the name was taken meanwhile', async () => {
    const { app } = await fresh()
    await make(app, 'Dime')
    const empty = await make(app, 'Empty')
    const snapshot = (await call(app, 'DELETE', `/portfolios/${empty.id}`)).json().snapshot
    await make(app, 'empty')
    const res = await call(app, 'POST', '/portfolios/restore', { entry: snapshot })
    expect([res.statusCode, res.json().code]).toEqual([409, 'portfolio_exists'])
  })

  it('TC-U-1947 move all transactions', async () => {
    const { app, id } = await fresh()
    const [main, dime] = [await make(app, 'Main'), await make(app, 'Dime')]
    const [a, b] = [await seedStock(t.handle, id, 'A1947'), await seedStock(t.handle, id, 'B1947')]
    await fundFor(t.handle, id, main.id, 'USD', '10000')
    await fundFor(t.handle, id, dime.id, 'USD', '10000')
    await trade(app, a, main.id)
    await trade(app, a, main.id, { shares: '5', price: '120', date: '2026-01-11' })
    await trade(app, b, main.id, { shares: '2', price: '10' })
    await trade(app, a, dime.id, { shares: '1', price: '90', date: '2026-01-12' })
    const res = await call(app, 'POST', `/portfolios/${main.id}/move`, { to: dime.id })
    expect([res.statusCode, res.json()]).toEqual([200, { moved: 3, stocks: 2 }])
    const { items } = (await call(app, 'GET', '/portfolios')).json()
    const byName = Object.fromEntries(items.map((p: { name: string }) => [p.name, p]))
    expect([byName.Main.transactions, byName.Dime.transactions, byName.Dime.heldStocks]).toEqual([0, 4, 2])
    const rows = (await pool().query('select stock_id, portfolio_id, shares::text from app.portfolio_holdings where user_id=$1 order by stock_id', [id])).rows
    expect(rows.map((r) => r.portfolio_id)).toEqual([dime.id, dime.id])
    expect(rows.find((r) => r.stock_id === a)?.shares).toBe('16.0000')
    // Main's own deposit stays behind (a move carries trades only) and would keep it from being deleted
    await pool().query('delete from app.cash_entries where portfolio_id=$1', [main.id])
    expect((await call(app, 'DELETE', `/portfolios/${main.id}`)).statusCode).toBe(200)
    const empty = await call(app, 'POST', `/portfolios/${dime.id}/move`, { to: dime.id })
    expect(empty.statusCode).toBe(400)
  })

  it('TC-U-1948 move to itself or to a foreign portfolio; foreign ids are 404 everywhere', async () => {
    const { app } = await fresh()
    const other = await fresh()
    const dime = await make(app, 'Dime')
    const p2 = await make(other.app, 'P2')
    const self = await call(app, 'POST', `/portfolios/${dime.id}/move`, { to: dime.id })
    expect([self.statusCode, self.json().errors[0].path]).toEqual([400, 'to'])
    expect((await call(app, 'POST', `/portfolios/${dime.id}/move`, { to: p2.id })).statusCode).toBe(404)
    expect((await call(app, 'POST', `/portfolios/${p2.id}/move`, { to: dime.id })).statusCode).toBe(404)
    expect((await call(app, 'PATCH', `/portfolios/${p2.id}`, { name: 'X' })).statusCode).toBe(404)
    expect((await call(app, 'DELETE', `/portfolios/${p2.id}`)).statusCode).toBe(404)
    expect((await call(app, 'GET', '/portfolios')).json().items.map((p: { name: string }) => p.name)).toEqual(['Dime'])
    expect((await call(other.app, 'GET', '/portfolios')).json().items).toHaveLength(1)
  })

  it('TC-U-1949 limit of 50', async () => {
    const { app, id } = await fresh()
    await pool().query(
      "insert into app.portfolios (user_id, name, name_key) select $1, 'P' || g, 'p' || g from generate_series(1, 50) g",
      [id],
    )
    const res = await call(app, 'POST', '/portfolios', { currency: 'THB', name: 'One more' })
    expect([res.statusCode, res.json().code, res.json().limit]).toEqual([409, 'portfolio_limit', 50])
    const gone = (await call(app, 'GET', '/portfolios')).json().items[0]
    const snap = (await call(app, 'DELETE', `/portfolios/${gone.id}`)).json().snapshot
    await make(app, 'Fresh')
    const back = await call(app, 'POST', '/portfolios/restore', { entry: snap })
    expect([back.statusCode, back.json().code, back.json().limit]).toEqual([409, 'portfolio_limit', 50])
  })
})
