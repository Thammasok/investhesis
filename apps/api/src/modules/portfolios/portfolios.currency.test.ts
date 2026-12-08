import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'
import { ensureDefaultPortfolio } from './portfolios.repository.ts'

// Portfolios v1.1 T-003: TC-U-2020..2027 (currency on create, the lock rule, restore, Main). DB-backed.
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

const pool = () => t.handle.pool
const fresh = async () => {
  const id = newUserId()
  return { id, app: await t.appFor(id) }
}
const post = (app: FastifyInstance, payload: object) => app.inject({ method: 'POST', url: '/portfolios', payload })
const patch = (app: FastifyInstance, id: string, payload: object) => app.inject({ method: 'PATCH', url: `/portfolios/${id}`, payload })
/** Trades go straight into the table: the transactions API is T-004's. */
async function addTrades(user: string, portfolioId: string, n: number, tag: string) {
  const stock = await seedStock(t.handle, user, `CU${tag}${user.slice(0, 5).toUpperCase()}`)
  for (let i = 0; i < n; i++) {
    await pool().query(
      "insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency) values ($1,$2,$3,'buy','2026-01-10',1,1,'USD')",
      [user, stock, portfolioId],
    )
  }
}

describe('portfolio currency', () => {
  it('TC-U-2020 create stores and returns the currency', async () => {
    const { app } = await fresh()
    const res = await post(app, { name: 'Dime THB', currency: 'THB' })
    expect([res.statusCode, res.json().currency]).toEqual([201, 'THB'])
    const items = (await app.inject({ method: 'GET', url: '/portfolios' })).json().items
    expect(items.map((p: { currency: string }) => p.currency)).toEqual(['THB'])
  })

  it('TC-U-2021 create without a currency is refused', async () => {
    const { app } = await fresh()
    const res = await post(app, { name: 'Dime' })
    expect(res.statusCode).toBe(400)
    expect(res.json().errors[0].path).toBe('currency')
    expect((await app.inject({ method: 'GET', url: '/portfolios' })).json().items).toEqual([])
  })

  it('TC-U-2022 an empty portfolio can change currency', async () => {
    const { app } = await fresh()
    const p = (await post(app, { name: 'P', currency: 'USD' })).json()
    const res = await patch(app, p.id, { currency: 'THB' })
    expect([res.statusCode, res.json().currency]).toEqual([200, 'THB'])
    expect(res.json().updatedAt > p.updatedAt).toBe(true)
  })

  it('TC-U-2023 a used portfolio currency is locked', async () => {
    const { app, id } = await fresh()
    const p = (await post(app, { name: 'P', currency: 'USD' })).json()
    await addTrades(id, p.id, 2, 'A')
    const res = await patch(app, p.id, { currency: 'THB' })
    expect([res.statusCode, res.json().code, res.json().currency, res.json().transactions]).toEqual([409, 'portfolio_currency_locked', 'USD', 2])
    const row = (await pool().query('select currency, updated_at from app.portfolios where id=$1', [p.id])).rows[0]
    expect(row.currency).toBe('USD')
    expect(row.updated_at.toISOString()).toBe(p.updatedAt)
  })

  it('TC-U-2024 sending the same currency on a locked portfolio is no change', async () => {
    const { app, id } = await fresh()
    const p = (await post(app, { name: 'P', currency: 'USD' })).json()
    await addTrades(id, p.id, 2, 'B')
    const res = await patch(app, p.id, { name: 'Dime 2', currency: 'USD' })
    expect([res.statusCode, res.json().name, res.json().currency]).toEqual([200, 'Dime 2', 'USD'])
  })

  it('TC-U-2025 a migrated portfolio with trades can be given a currency once', async () => {
    const { app, id } = await fresh()
    const m = (await pool().query("insert into app.portfolios (user_id, name, name_key) values ($1,'M','m') returning id", [id])).rows[0].id as string
    await addTrades(id, m, 5, 'C')
    const first = await patch(app, m, { currency: 'THB' })
    const second = await patch(app, m, { currency: 'USD' })
    expect([first.statusCode, first.json().currency, second.statusCode, second.json().code]).toEqual([200, 'THB', 409, 'portfolio_currency_locked'])
  })

  it('TC-U-2026 delete and restore keep the currency', async () => {
    const { app, id } = await fresh()
    const p = (await post(app, { name: 'P', currency: 'THB' })).json()
    const q = (await pool().query("insert into app.portfolios (user_id, name, name_key) values ($1,'Q','q') returning id", [id])).rows[0].id as string
    await post(app, { name: 'Keep', currency: 'USD' })
    const snaps = []
    for (const target of [p.id, q]) {
      const del = await app.inject({ method: 'DELETE', url: `/portfolios/${target}` })
      expect(del.statusCode).toBe(200)
      snaps.push(del.json().snapshot)
    }
    expect(snaps.map((s) => s.currency)).toEqual(['THB', null])
    for (const snap of snaps) expect((await app.inject({ method: 'POST', url: '/portfolios/restore', payload: { entry: snap } })).statusCode).toBe(201)
    const rows = (await pool().query("select id, currency from app.portfolios where user_id=$1 and name <> 'Keep' order by name", [id])).rows
    expect(rows.map((r) => r.currency)).toEqual(['THB', null])
  })

  it('TC-U-2027 the auto-created Main takes the given currency', async () => {
    const { id } = await fresh()
    const made = await t.handle.db.transaction((tx) => ensureDefaultPortfolio(tx, id, 'USD'))
    const rows = (await pool().query('select id, name, currency from app.portfolios where user_id=$1', [id])).rows
    expect(rows).toEqual([{ id: made, name: 'Main', currency: 'USD' }])
  })
})
