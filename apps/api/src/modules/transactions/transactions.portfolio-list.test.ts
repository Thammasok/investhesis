import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

const logs: string[] = []
const capture = { write: (line: string) => void logs.push(line) }
let t: TestApp
const U = newUserId()
beforeAll(async () => {
  t = await buildTestApp(U, { logStream: capture, now: () => new Date('2026-12-05T11:00:00Z') })
})
afterAll(() => t.cleanup())

const pool = () => t.handle.pool
const portfolio = async (user: string, name: string): Promise<string> =>
  (await pool().query("insert into app.portfolios (user_id, name, name_key, currency) values ($1,$2,$3,'USD') returning id", [user, name, name.toLowerCase()])).rows[0].id
const trade = (user: string, stock: string, pf: string, type: 'buy' | 'sell', date: string, time: string | null = null, extra: { shares?: string; price?: string; fee?: string | null; note?: string | null } = {}) =>
  pool().query(
    `insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, trade_time, shares, price, fee, currency, note)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'USD',$10)`,
    [user, stock, pf, type, date, time, extra.shares ?? '1', extra.price ?? '1', extra.fee ?? null, extra.note ?? null],
  )
const get = (id: string, app = t.app) => app.inject({ method: 'GET', url: `/portfolios/${id}/transactions` })

describe('GET /portfolios/{id}/transactions', () => {
  it('TC-U-2200 every trade of the portfolio, across stocks, newest first', async () => {
    const p = await portfolio(U, 'P2200')
    const q = await portfolio(U, 'Q2200')
    const nvda = await seedStock(t.handle, U, 'NVDA2200')
    const aapl = await seedStock(t.handle, U, 'AAPL2200')
    const msft = await seedStock(t.handle, U, 'MSFT2200')
    await trade(U, nvda, p, 'buy', '2026-11-01')
    await trade(U, aapl, p, 'buy', '2026-11-01', '10:30:00')
    await trade(U, nvda, p, 'sell', '2026-11-20')
    await trade(U, msft, q, 'buy', '2026-11-25')
    const res = await get(p)
    expect(res.statusCode).toBe(200)
    const rows = res.json().transactions as { type: string; date: string; time: string | null; stock: { id: string; ticker: string; name: string; market: string } }[]
    expect(rows.map((r) => `${r.stock.ticker} ${r.type} ${r.date}${r.time ? ' ' + r.time : ''}`)).toEqual([
      'NVDA2200 sell 2026-11-20',
      'AAPL2200 buy 2026-11-01 10:30',
      'NVDA2200 buy 2026-11-01',
    ])
    expect(rows[0]?.stock).toEqual({ id: nvda, ticker: 'NVDA2200', name: 'NVDA2200', market: 'US' })
  })

  it('TC-U-2201 same date and time are ordered by seq, newest first, across stocks', async () => {
    const p = await portfolio(U, 'P2201')
    const nvda = await seedStock(t.handle, U, 'NVDA2201')
    const aapl = await seedStock(t.handle, U, 'AAPL2201')
    await trade(U, nvda, p, 'buy', '2026-11-01')
    await trade(U, aapl, p, 'buy', '2026-11-01')
    const rows = (await get(p)).json().transactions as { stock: { ticker: string } }[]
    expect(rows.map((r) => r.stock.ticker)).toEqual(['AAPL2201', 'NVDA2201'])
  })

  it('TC-U-2202 an empty portfolio', async () => {
    const p = await portfolio(U, 'P2202')
    const res = await get(p)
    expect([res.statusCode, res.json()]).toEqual([200, { transactions: [] }])
  })

  it('TC-U-2203 another user\'s portfolio is not found', async () => {
    const b = newUserId()
    const pb = await portfolio(b, 'PB2203')
    const sb = await seedStock(t.handle, b, 'B2203')
    await trade(b, sb, pb, 'buy', '2026-11-01')
    const res = await get(pb)
    expect([res.statusCode, res.json().code, typeof res.json().requestId]).toEqual([404, 'not_found', 'string'])
    expect(res.body).not.toContain('B2203')
    await pool().query('delete from app.share_transactions where user_id=$1', [b])
    await pool().query('delete from app.portfolios where user_id=$1', [b])
    await pool().query('delete from app.stocks where user_id=$1', [b])
  })

  it('TC-U-2204 bad id and unknown id', async () => {
    const bad = await get('not-a-uuid')
    expect([bad.statusCode, bad.json().code]).toEqual([400, 'validation_failed'])
    const unknown = await get('7d1c1c3e-6a55-4c0e-9a0b-2f0b1a4e8c11')
    expect([unknown.statusCode, unknown.json().code]).toEqual([404, 'not_found'])
  })

  it('TC-U-2205 the shape keeps the decimals as strings', async () => {
    const p = await portfolio(U, 'P2205')
    const s = await seedStock(t.handle, U, 'S2205')
    await trade(U, s, p, 'buy', '2026-11-01', null, { shares: '10.5', price: '180.25', fee: '1.5', note: 'add on dip' })
    const [row] = (await get(p)).json().transactions
    expect(row).toMatchObject({ shares: '10.5000', price: '180.2500', fee: '1.5000', currency: 'USD', note: 'add on dip', openingBalance: false, portfolioId: p })
  })

  it('TC-U-2206 no secret in the log', async () => {
    const p = await portfolio(U, 'P2206')
    const s = await seedStock(t.handle, U, 'S2206')
    await pool().query("update app.stocks set name='SENTINEL-NAME' where id=$1", [s])
    await trade(U, s, p, 'buy', '2026-11-01', null, { shares: '10.5', price: '180.25', note: 'SENTINEL-NOTE' })
    logs.length = 0
    const res = await get(p)
    expect(res.statusCode).toBe(200)
    expect(logs.length).toBeGreaterThan(0)
    for (const needle of ['SENTINEL-NOTE', 'SENTINEL-NAME', '10.5000', '180.2500']) {
      expect(logs.filter((l) => l.includes(needle))).toEqual([])
    }
  })

  it('appears in the OpenAPI document with bearer auth', async () => {
    const spec = (await t.app.inject({ method: 'GET', url: '/openapi.json' })).json()
    expect(spec.paths['/portfolios/{id}/transactions'].get.security).toEqual([{ bearerAuth: [] }])
  })
})
