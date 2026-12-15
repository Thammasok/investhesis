import type { FastifyInstance } from 'fastify'
import { BackupV12 } from '@investhesis/domain'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { fundFor, seedStock } from '../../../test/seed.ts'

// Portfolio Cash v1.0 T-004: the balance rule on trades, stocks and portfolios, and backup v12.
let t: TestApp
const U = newUserId()
beforeAll(async () => {
  t = await buildTestApp(U, { now: () => new Date('2026-12-13T10:00:00Z') })
})
afterAll(() => t.cleanup())

const pool = () => t.handle.pool
const call = (app: FastifyInstance, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const portfolio = async (user: string, name: string, currency: 'USD' | 'THB' | null = 'USD'): Promise<string> =>
  (await pool().query('insert into app.portfolios (user_id, name, name_key, currency) values ($1,$2,$3,$4) returning id', [user, name, name.toLowerCase(), currency])).rows[0].id
const deposit = (pid: string, amount: string, date = '2026-12-01', currency = 'USD', app = t.app) =>
  call(app, 'POST', `/portfolios/${pid}/cash`, { kind: 'deposit', date, currency, amount })
const withdraw = (pid: string, amount: string, date: string, currency = 'USD') => call(t.app, 'POST', `/portfolios/${pid}/cash`, { kind: 'withdrawal', date, currency, amount })
const trade = (stockId: string, pid: string, type: 'buy' | 'sell', date: string, shares: string, price: string, fee?: string) =>
  call(t.app, 'POST', `/stocks/${stockId}/transactions`, { type, date, shares, price, portfolioId: pid, ...(fee !== undefined && { fee }) })
const balances = async (pid: string) => (await call(t.app, 'GET', `/portfolios/${pid}/cash`)).json().balances
const problem = (res: { statusCode: number; json(): Record<string, unknown> }) => ({ status: res.statusCode, ...res.json() })

describe('trades are checked against cash', () => {
  it('TC-U-3230 a buy needs cash, a sell adds it', async () => {
    const p = await portfolio(U, 'Buys')
    const s = await seedStock(t.handle, U, 'CR3230')
    await deposit(p, '1000')

    const first = await trade(s, p, 'buy', '2026-12-02', '2', '450', '1')
    const second = await trade(s, p, 'buy', '2026-12-03', '1', '200')
    const sold = await trade(s, p, 'sell', '2026-12-04', '1', '500', '1')
    const third = await trade(s, p, 'buy', '2026-12-05', '1', '200')

    expect([first.statusCode, second.statusCode, sold.statusCode, third.statusCode]).toEqual([201, 409, 201, 201])
    expect(second.json()).toMatchObject({ code: 'insufficient_cash', portfolioId: p, currency: 'USD', date: '2026-12-03', missing: '101.0000' })
    expect((await balances(p)).USD).toBe('398.0000')
    expect((await pool().query('select count(*)::int n from app.share_transactions where portfolio_id = $1', [p])).rows[0].n).toBe(3)
  })

  it('TC-U-3231 backdating a buy is checked against the later trades', async () => {
    const p = await portfolio(U, 'Backdate')
    const s = await seedStock(t.handle, U, 'CR3231')
    await deposit(p, '1000')
    await trade(s, p, 'buy', '2026-12-10', '1', '800')

    const res = await trade(s, p, 'buy', '2026-12-05', '1', '300')

    expect(problem(res)).toMatchObject({ status: 409, code: 'insufficient_cash', date: '2026-12-10', missing: '100.0000' })
  })

  it('TC-U-3232 deleting a sell is checked, and a restore too', async () => {
    const p = await portfolio(U, 'Sells')
    const s = await seedStock(t.handle, U, 'CR3232')
    await deposit(p, '500')
    await trade(s, p, 'buy', '2026-12-02', '1', '500')
    const sell = (await trade(s, p, 'sell', '2026-12-03', '1', '500')).json().transaction
    await withdraw(p, '500', '2026-12-04')

    const res = await call(t.app, 'DELETE', `/stocks/${s}/transactions/${sell.id}`)

    expect(problem(res)).toMatchObject({ status: 409, code: 'insufficient_cash', missing: '500.0000' })
    expect((await pool().query('select count(*)::int n from app.share_transactions where id = $1', [sell.id])).rows[0].n).toBe(1)
  })

  it('a trade edit is checked, and a restore needs the cash again', async () => {
    const p = await portfolio(U, 'Edits')
    const s = await seedStock(t.handle, U, 'CR3232B')
    await deposit(p, '1000')
    const buy = (await trade(s, p, 'buy', '2026-12-02', '1', '600')).json().transaction

    const dearer = await call(t.app, 'PATCH', `/stocks/${s}/transactions/${buy.id}`, { price: '1100' })
    const removed = await call(t.app, 'DELETE', `/stocks/${s}/transactions/${buy.id}`)
    await withdraw(p, '1000', '2026-12-03')
    const back = await call(t.app, 'POST', `/stocks/${s}/transactions/restore`, { entry: removed.json().snapshot })

    expect(problem(dearer)).toMatchObject({ status: 409, code: 'insufficient_cash', missing: '100.0000' })
    expect([removed.statusCode, back.statusCode, back.json().code]).toEqual([200, 409, 'insufficient_cash'])
  })

  it('TC-U-3233 moving a trade checks both portfolios', async () => {
    const [a, b] = [await portfolio(U, 'MoveA'), await portfolio(U, 'MoveB')]
    const s = await seedStock(t.handle, U, 'CR3233')
    await deposit(a, '1000')
    await deposit(b, '100')
    const buy = (await trade(s, a, 'buy', '2026-12-02', '1', '800')).json().transaction

    const res = await call(t.app, 'PATCH', `/stocks/${s}/transactions/${buy.id}`, { portfolioId: b })

    expect(problem(res)).toMatchObject({ status: 409, code: 'insufficient_cash', portfolioId: b, missing: '700.0000' })
  })
})

describe('stocks and portfolios are checked against cash', () => {
  it('TC-U-3234 a first buy with a deposit creates Main and funds it; without one it is refused and writes nothing', async () => {
    const [funded, bare] = [newUserId(), newUserId()]
    const [fApp, bApp] = [await t.appFor(funded), await t.appFor(bare)]
    const stock = (ticker: string) => ({ ticker, market: 'US', exchange: 'NASDAQ', name: ticker })
    const buy = { type: 'buy', date: '2026-12-13', shares: '10', price: '120', fee: '1' }

    const ok = await call(fApp, 'POST', '/stocks', { ...stock('CR3234'), firstBuy: { ...buy, deposit: '1201' } })
    const refused = await call(bApp, 'POST', '/stocks', { ...stock('CR3234'), firstBuy: buy })

    expect(ok.statusCode).toBe(201)
    const main = (await pool().query("select id, currency from app.portfolios where user_id = $1 and name_key = 'main'", [funded])).rows[0]
    expect(main.currency).toBe('USD')
    const log = (await call(fApp, 'GET', `/portfolios/${main.id}/cash`)).json()
    expect(log.balances.USD).toBe('0.0000')
    expect(log.entries.map((e: { kind: string }) => e.kind)).toEqual(['buy', 'deposit'])
    expect(problem(refused)).toMatchObject({ status: 409, code: 'insufficient_cash', field: 'firstBuy' })
    expect((await pool().query('select (select count(*) from app.stocks where user_id = $1)::int s, (select count(*) from app.portfolios where user_id = $1)::int p', [bare])).rows[0]).toEqual({ s: 0, p: 0 })
    const bad = await call(bApp, 'POST', '/stocks', { ...stock('CR3234X'), firstBuy: { ...buy, deposit: '0' } })
    expect([bad.statusCode, bad.json().errors[0].path]).toEqual([400, 'firstBuy.deposit'])
  })

  it('TC-U-3235 deleting a stock whose sells fund a withdrawal is refused', async () => {
    const p = await portfolio(U, 'DeleteStock')
    const s = await seedStock(t.handle, U, 'CR3235')
    // Without the stock's trades only the deposit of 100 is left against the withdrawal of 400: 300 short.
    await deposit(p, '100')
    await trade(s, p, 'buy', '2026-12-02', '1', '100')
    await trade(s, p, 'sell', '2026-12-03', '1', '400')
    await withdraw(p, '400', '2026-12-04')

    const res = await call(t.app, 'DELETE', `/stocks/${s}`)

    expect(problem(res)).toMatchObject({ status: 409, code: 'insufficient_cash', portfolioId: p, currency: 'USD', missing: '300.0000' })
    expect((await pool().query('select count(*)::int n from app.stocks where id = $1', [s])).rows[0].n).toBe(1)
  })

  it('TC-U-3236 a portfolio with cash is not empty, a move is checked and the list carries the cash', async () => {
    const [e, a, b] = [await portfolio(U, 'OnlyCash'), await portfolio(U, 'FromA'), await portfolio(U, 'ToB')]
    const s = await seedStock(t.handle, U, 'CR3236')
    await deposit(e, '5')
    await deposit(a, '1000')
    await trade(s, a, 'buy', '2026-12-02', '1', '800')

    const del = await call(t.app, 'DELETE', `/portfolios/${e}`)
    const move = await call(t.app, 'POST', `/portfolios/${a}/move`, { to: b })
    const list = (await call(t.app, 'GET', '/portfolios')).json().items as { id: string; cash: { THB: string; USD: string } }[]

    expect(problem(del)).toMatchObject({ status: 409, code: 'portfolio_not_empty', transactions: 0, cashEntries: 1 })
    expect(problem(move)).toMatchObject({ status: 409, code: 'insufficient_cash', portfolioId: b })
    expect(list.find((x) => x.id === a)?.cash).toEqual({ THB: '0.0000', USD: '200.0000' })
    expect(list.find((x) => x.id === e)?.cash).toEqual({ THB: '0.0000', USD: '5.0000' })
  })

  it('TC-U-3237 backup v12 carries the cash entries and no trade rows, and the CSV is unchanged', async () => {
    const user = newUserId()
    const app = await t.appFor(user)
    const p = await portfolio(user, 'Backup', 'THB')
    const s = await seedStock(t.handle, user, 'CR3237')
    await deposit(p, '200000', '2026-12-01', 'THB', app)
    await call(app, 'POST', `/portfolios/${p}/cash`, { kind: 'conversion', date: '2026-12-02', from: 'THB', amount: '100000', rate: '35.2' })
    await fundFor(t.handle, user, p, 'USD', '1000')
    await call(app, 'POST', `/stocks/${s}/transactions`, { type: 'buy', date: '2026-12-03', shares: '1', price: '100', portfolioId: p })
    await call(app, 'POST', `/portfolios/${p}/cash`, { kind: 'dividend', date: '2026-12-04', stockId: s, amount: '2.5' })

    const res = await call(app, 'GET', '/exports/backup.json')
    const backup = BackupV12.parse(res.json())

    expect(backup.formatVersion).toBe(12)
    expect(backup.cash.map((c) => c.kind).sort()).toEqual(['conversion', 'deposit', 'deposit', 'dividend'].sort())
    expect(JSON.stringify(backup)).not.toContain(user)
    expect(backup.cash.every((c) => !('userId' in c) && !('seq' in c))).toBe(true)
    const csv = await call(app, 'GET', '/exports/backup.csv')
    expect(csv.statusCode).toBe(200)
    expect(csv.body).not.toContain('2.5000')
  })
})

describe('the first trade of an investor with no portfolio', () => {
  it('TC-U-3234 a trade alone cannot create Main: it is refused and writes nothing; firstBuy.deposit is the way', async () => {
    const user = newUserId()
    const app = await t.appFor(user)
    const s = await seedStock(t.handle, user, 'CR3234B')

    const res = await call(app, 'POST', `/stocks/${s}/transactions`, { type: 'buy', date: '2026-12-02', shares: '1', price: '10' })

    expect(problem(res)).toMatchObject({ status: 409, code: 'insufficient_cash', missing: '10.0000' })
    expect((await pool().query('select (select count(*) from app.portfolios where user_id = $1)::int p, (select count(*) from app.share_transactions where user_id = $1)::int t', [user])).rows[0]).toEqual({ p: 0, t: 0 })
  })

  it('a portfolio balance above 1e14 is listed, not an overflow', async () => {
    const p = await portfolio(U, 'Huge')
    for (let i = 0; i < 2; i++) await fundFor(t.handle, U, p, 'USD', '99999999999999.9999')

    const list = (await call(t.app, 'GET', '/portfolios')).json().items as { id: string; cash: { USD: string } }[]

    expect(list.find((x) => x.id === p)?.cash.USD).toBe('199999999999999.9998')
  })
})
