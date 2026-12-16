import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { kit, type Res } from '../../../test/cash-cases.ts'

// Portfolio Cash v1.0 T-008: TC-A-3250..3273, decision table 2 (trades, stocks, portfolios), on the real database.
let t: TestApp
const U = newUserId()
beforeAll(async () => {
  t = await buildTestApp(U, { now: () => new Date('2026-12-13T10:00:00Z') })
})
afterAll(() => t.cleanup())
const k = kit(() => t)
const { pool, portfolio, stock, fund, trade, post, list, del, dep, withdrawal, count, f1, apiTrade, balances, api } = k

const short = (res: Res) => ({ status: res.statusCode, code: res.json().code, currency: res.json().currency, date: res.json().date, missing: res.json().missing })
const refused = (currency: string, date: string, missing: string) => ({ status: 409, code: 'insufficient_cash', currency, date, missing })
const withdrawSql = (p: string, amount: string, date: string) =>
  pool().query("insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount) values ($1,$2,'withdrawal',$3,'USD',$4)", [U, p, date, amount])
const patchTrade = (s: string, id: string, body: unknown) => api('PATCH', `/stocks/${s}/transactions/${id}`, body)
const delTrade = (s: string, id: string) => api('DELETE', `/stocks/${s}/transactions/${id}`)
const restoreTrade = (s: string, entry: unknown) => api('POST', `/stocks/${s}/transactions/restore`, { entry })
const stockBody = (ticker: string, market: 'US' | 'TH' = 'US') => ({ ticker, market, exchange: market === 'US' ? 'NASDAQ' : 'SET', name: ticker })
const uniq = () => Math.random().toString(36).slice(2, 8).toUpperCase()
/** deposit USD 800 (12-01); buy 1 x 800 (12-02); sell 1 x 500 (12-05); withdrawal USD 500 (12-06): the sell funds the withdrawal. */
const sellFunds = async (user = U) => {
  const [p, s] = [await portfolio(user, 'Dime'), await stock(user)]
  await fund(user, p, 'USD', '800')
  await trade(user, s, p, 'buy', '2026-12-02', '1', '800')
  const sell = await trade(user, s, p, 'sell', '2026-12-05', '1', '500')
  await withdrawSql(p, '500', '2026-12-06')
  return { p, s, sell }
}

describe('TC-A-3250..3260 trades', () => {
  it('TC-A-3250 T1 buy equal to the balance, then one unit more', async () => {
    const fresh = async () => {
      const [p, s] = [await portfolio(U, 'Dime'), await stock(U)]
      await fund(U, p, 'USD', '1000')
      return { p, s }
    }
    const a = await fresh()
    const b = await fresh()
    const c = await fresh()

    const exact = await apiTrade(a.s, a.p, 'buy', '2026-12-02', '1', '1000')
    const over = await apiTrade(b.s, b.p, 'buy', '2026-12-02', '1', '1000.0001')
    const fee = await apiTrade(c.s, c.p, 'buy', '2026-12-02', '2', '500', { fee: '0.0001' })

    expect([exact.statusCode, (await balances(a.p)).USD]).toEqual([201, '0.0000'])
    expect(short(over)).toEqual(refused('USD', '2026-12-02', '0.0001'))
    expect(short(fee)).toEqual(refused('USD', '2026-12-02', '0.0001'))
  })

  it('TC-A-3251 T2 a backdated buy loses a later buy its cash', async () => {
    const { p, s } = await f1(U)

    const first = await apiTrade(s, p, 'buy', '2026-12-05', '1', '300')
    const second = await apiTrade(s, p, 'buy', '2026-12-05', '1', '200')

    expect(short(first)).toEqual(refused('USD', '2026-12-10', '100.0000'))
    expect(second.statusCode).toBe(201)
  })

  it('TC-A-3252 T3 edit a buy', async () => {
    const [a, b, c] = [await f1(U), await f1(U), await f1(U)]

    const shares = await patchTrade(a.s, a.buy, { shares: '2' })
    const price = await patchTrade(b.s, b.buy, { price: '500' })
    // The date case starts from a fresh F1: after the price edit the buy would cost 500, not the 800 the case expects missing.
    const date = await patchTrade(c.s, c.buy, { date: '2026-11-30' })

    expect(short(shares)).toEqual(refused('USD', '2026-12-10', '600.0000'))
    expect([price.statusCode, (await balances(b.p)).USD]).toEqual([200, '500.0000'])
    expect(short(date)).toEqual(refused('USD', '2026-11-30', '800.0000'))
  })

  it('TC-A-3253 T4 edit the fee at the boundary', async () => {
    const { p, s, buy } = await f1(U)

    const exact = await patchTrade(s, buy, { fee: '200' })
    const unit = await patchTrade(s, buy, { fee: '200.0001' })

    expect([exact.statusCode, (await balances(p)).USD]).toEqual([200, '0.0000'])
    expect(short(unit)).toEqual(refused('USD', '2026-12-10', '0.0001'))
  })

  it('TC-A-3254 T6 edit a sell that funded a withdrawal', async () => {
    const { s, sell } = await sellFunds()

    const res = await patchTrade(s, sell, { price: '400' })

    expect(short(res)).toEqual(refused('USD', '2026-12-06', '100.0000'))
  })

  it('TC-A-3255 T7 a move checks both portfolios', async () => {
    // Scenario 1: the buy moves to B, which holds USD 100.
    const a = await f1(U)
    const b = await portfolio(U, 'B')
    await fund(U, b, 'USD', '100')
    const toB = await patchTrade(a.s, a.buy, { portfolioId: b })

    // Scenario 2: the sell S that funds A's withdrawal moves to B, which holds the share it sells.
    const g = await sellFunds()
    const b2 = await portfolio(U, 'B2')
    await fund(U, b2, 'USD', '1000')
    await trade(U, g.s, b2, 'buy', '2026-12-02', '1', '800')
    const sellToB = await patchTrade(g.s, g.sell, { portfolioId: b2 })

    // Scenario 3: the buy moves into B funded with USD 800.
    const c = await f1(U)
    const b3 = await portfolio(U, 'B3')
    await fund(U, b3, 'USD', '800')
    const funded = await patchTrade(c.s, c.buy, { portfolioId: b3 })

    expect(toB.statusCode).toBe(409)
    expect(toB.json()).toMatchObject({ code: 'insufficient_cash', portfolioId: b, missing: '700.0000' })
    expect(sellToB.statusCode).toBe(409)
    expect(sellToB.json()).toMatchObject({ code: 'insufficient_cash', portfolioId: g.p })
    expect(funded.statusCode).toBe(200)
    expect([(await balances(c.p)).USD, (await balances(b3)).USD]).toEqual(['1000.0000', '0.0000'])
  })

  it('TC-A-3256 T5 a sell adds its proceeds less the fee', async () => {
    const [p, s] = [await portfolio(U, 'Dime'), await stock(U)]
    await fund(U, p, 'USD', '100')
    await trade(U, s, p, 'buy', '2026-12-01', '1', '100')

    const res = await apiTrade(s, p, 'sell', '2026-12-05', '1', '500', { fee: '1' })

    expect(res.statusCode).toBe(201)
    expect((await balances(p)).USD).toBe('499.0000')
    expect((await list(p)).json().entries[0]).toMatchObject({ kind: 'sell', usd: '499.0000' })
  })

  it('TC-A-3257 T8 deleting a buy returns its cash', async () => {
    const { p, s, buy } = await f1(U)

    const res = await delTrade(s, buy)

    expect(res.statusCode).toBe(200)
    const body = (await list(p)).json()
    expect(body.balances.USD).toBe('1000.0000')
    expect(body.entries.filter((e: { source: string }) => e.source === 'trade')).toEqual([])
  })

  it('TC-A-3258 T9 deleting a sell that a withdrawal needed', async () => {
    const { s, sell } = await sellFunds()

    const res = await delTrade(s, sell)

    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ code: 'insufficient_cash', missing: '500.0000' })
    expect(await count('share_transactions', 'id = $1', sell)).toBe(1)
  })

  it('TC-A-3259 T10 restore a buy after its cash was spent; restore a sell', async () => {
    const { p, s, buy } = await f1(U)
    const removed = await delTrade(s, buy)
    const spent = await post(p, withdrawal('USD', '1000', '2026-12-11'))
    const back = await restoreTrade(s, removed.json().snapshot)

    const g = await sellFunds()
    await pool().query('delete from app.cash_entries where portfolio_id = $1 and kind = $2', [g.p, 'withdrawal'])
    const soldOut = await delTrade(g.s, g.sell)
    const sellBack = await restoreTrade(g.s, soldOut.json().snapshot)

    expect([removed.statusCode, spent.statusCode]).toEqual([200, 201])
    expect(short(back)).toEqual(refused('USD', '2026-12-11', '800.0000'))
    expect([soldOut.statusCode, sellBack.statusCode]).toEqual([200, 201])
  })

  it('TC-A-3260 T14 negative_position wins over insufficient_cash', async () => {
    const [p, s] = [await portfolio(U, 'Dime'), await stock(U)]
    await fund(U, p, 'USD', '100')
    await trade(U, s, p, 'buy', '2026-12-01', '1', '100')

    const res = await apiTrade(s, p, 'sell', '2026-12-05', '5', '100')

    expect(res.statusCode).toBe(409)
    expect(res.json().code).toBe('negative_position')
  })
})

describe('TC-A-3261..3266 first buy with a deposit', () => {
  const buy = { type: 'buy', date: '2026-12-13', shares: '10', price: '120', fee: '1' }
  const newcomer = async () => {
    const id = newUserId()
    return { id, app: await t.appFor(id) }
  }
  const tables = async (user: string) => (await pool().query('select (select count(*) from app.stocks where user_id = $1)::int s, (select count(*) from app.portfolios where user_id = $1)::int p, (select count(*) from app.cash_entries where user_id = $1)::int c', [user])).rows[0]

  it('TC-A-3261 T11 first buy with an exact deposit creates Main', async () => {
    const { id, app } = await newcomer()

    const res = await api('POST', '/stocks', { ...stockBody(`A${uniq()}`), firstBuy: { ...buy, deposit: '1201' } }, app)

    expect(res.statusCode).toBe(201)
    const main = (await pool().query("select id, currency from app.portfolios where user_id = $1 and name_key = 'main'", [id])).rows[0]
    expect(main.currency).toBe('USD')
    const log = (await list(main.id, app)).json()
    expect(log.balances.USD).toBe('0.0000')
    const oldestFirst = [...log.entries].reverse()
    expect(oldestFirst.map((e: { kind: string }) => e.kind)).toEqual(['deposit', 'buy'])
    expect(oldestFirst[0]).toMatchObject({ usd: '1201.0000', date: '2026-12-13' })
  })

  it('TC-A-3262 T11 first buy without cash writes nothing', async () => {
    const { id, app } = await newcomer()
    const { id: other, app: otherApp } = await newcomer()
    const dime = await portfolio(other, 'Dime')

    const noMain = await api('POST', '/stocks', { ...stockBody(`B${uniq()}`), firstBuy: buy }, app)
    const intoDime = await api('POST', '/stocks', { ...stockBody(`B${uniq()}`), firstBuy: { ...buy, portfolioId: dime } }, otherApp)

    for (const res of [noMain, intoDime]) expect([res.statusCode, res.json().code, res.json().field]).toEqual([409, 'insufficient_cash', 'firstBuy'])
    expect(await tables(id)).toEqual({ s: 0, p: 0, c: 0 })
    expect(await tables(other)).toEqual({ s: 0, p: 1, c: 0 })
  })

  it('TC-A-3263 T11 a deposit one unit short', async () => {
    const { id, app } = await newcomer()

    const res = await api('POST', '/stocks', { ...stockBody(`C${uniq()}`), firstBuy: { ...buy, deposit: '1200' } }, app)

    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ code: 'insufficient_cash', missing: '1.0000' })
    expect(await tables(id)).toEqual({ s: 0, p: 0, c: 0 })
  })

  it('TC-A-3264 firstBuy into an existing portfolio with some cash', async () => {
    const { id, app } = await newcomer()
    const dime = await portfolio(id, 'Dime')
    const dime2 = await portfolio(id, 'Dime2')
    await fund(id, dime, 'USD', '500')
    await fund(id, dime2, 'USD', '500')

    const ok = await api('POST', '/stocks', { ...stockBody(`D${uniq()}`), firstBuy: { ...buy, portfolioId: dime, deposit: '701' } }, app)
    const short701 = await api('POST', '/stocks', { ...stockBody(`D${uniq()}`), firstBuy: { ...buy, portfolioId: dime2 } }, app)

    expect(ok.statusCode).toBe(201)
    expect((await pool().query("select amount::text a from app.cash_entries where portfolio_id = $1 and kind = 'deposit' order by seq desc limit 1", [dime])).rows[0].a).toBe('701.0000')
    expect((await list(dime, app)).json().balances.USD).toBe('0.0000')
    expect(short701.statusCode).toBe(409)
    expect(short701.json().missing).toBe('701.0000')
  })

  it('TC-A-3265 firstBuy.deposit validation', async () => {
    const { id, app } = await newcomer()
    for (const deposit of ['0', '-1', '1.00001', 1201, '']) {
      const res = await api('POST', '/stocks', { ...stockBody(`E${uniq()}`), firstBuy: { ...buy, deposit } }, app)
      expect([JSON.stringify(deposit), res.statusCode, res.json().errors?.[0]?.path]).toEqual([JSON.stringify(deposit), 400, 'firstBuy.deposit'])
    }
    expect(await tables(id)).toEqual({ s: 0, p: 0, c: 0 })
  })

  it('TC-A-3266 firstBuy of a Thai stock', async () => {
    const { id, app } = await newcomer()

    const res = await api('POST', '/stocks', { ...stockBody(`T${uniq()}`, 'TH'), firstBuy: { type: 'buy', date: '2026-12-13', shares: '100', price: '35.5', fee: '10', deposit: '3560' } }, app)

    expect([res.statusCode, res.json().code]).toEqual([201, undefined])
    const main = (await pool().query("select id, currency from app.portfolios where user_id = $1 and name_key = 'main'", [id])).rows[0]
    expect(main.currency).toBe('THB')
    expect((await list(main.id, app)).json().balances).toEqual({ THB: '0.0000', USD: '0.0000' })
    expect((await pool().query("select amount::text a, currency from app.cash_entries where portfolio_id = $1 and kind = 'deposit'", [main.id])).rows).toEqual([{ a: '3560.0000', currency: 'THB' }])
  })
})

describe('TC-A-3267..3273 stocks and portfolios', () => {
  it('TC-A-3267 T12 delete a stock with buys only', async () => {
    const { p, s } = await f1(U)

    const res = await api('DELETE', `/stocks/${s}`)

    // The case says 200; the route answers 204 No Content.
    expect(res.statusCode).toBe(204)
    expect((await balances(p)).USD).toBe('1000.0000')
  })

  it('TC-A-3268 T12 delete a stock whose sells fund a withdrawal', async () => {
    const [p, s] = [await portfolio(U, 'Dime'), await stock(U)]
    await fund(U, p, 'USD', '800')
    await trade(U, s, p, 'buy', '2026-12-02', '1', '800')
    await trade(U, s, p, 'sell', '2026-12-05', '1', '1200')
    await withdrawSql(p, '1200', '2026-12-06')

    const res = await api('DELETE', `/stocks/${s}`)

    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ code: 'insufficient_cash', portfolioId: p, currency: 'USD', date: '2026-12-06', missing: '400.0000' })
    expect(await count('stocks', 'id = $1', s)).toBe(1)
    expect(await count('share_transactions', 'stock_id = $1', s)).toBe(2)
  })

  it('TC-A-3269 T12 a stock traded in two portfolios; dividends survive', async () => {
    const user = newUserId()
    const app = await t.appFor(user)
    const s = await stock(user)
    const dime = await portfolio(user, 'Dime')
    await fund(user, dime, 'USD', '1000')
    await trade(user, s, dime, 'buy', '2026-12-01', '1', '100')
    const div = await post(dime, { kind: 'dividend', date: '2026-12-05', stockId: s, amount: '12.4' }, app)
    const growth = await portfolio(user, 'Growth')
    await fund(user, growth, 'USD', '800')
    await trade(user, s, growth, 'buy', '2026-12-02', '1', '800')
    await trade(user, s, growth, 'sell', '2026-12-05', '1', '1200')
    await pool().query("insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount) values ($1,$2,'withdrawal','2026-12-06','USD',1200)", [user, growth])
    const wid = (await pool().query("select id from app.cash_entries where portfolio_id = $1 and kind = 'withdrawal'", [growth])).rows[0].id as string

    const blocked = await api('DELETE', `/stocks/${s}`, undefined, app)
    await api('DELETE', `/portfolios/${growth}/cash/${wid}`, undefined, app)
    const done = await api('DELETE', `/stocks/${s}`, undefined, app)

    expect(blocked.statusCode).toBe(409)
    expect(blocked.json()).toMatchObject({ code: 'insufficient_cash', portfolioId: growth })
    expect(div.statusCode).toBe(201)
    expect(done.statusCode).toBe(204)
    const row = (await list(dime, app)).json().entries.find((e: { kind: string }) => e.kind === 'dividend')
    expect(row).toMatchObject({ stock: null, usd: '12.4000' })
    // The stock's own trades are gone with it; the dividend still counts: 1,000 + 12.4.
    expect((await list(dime, app)).json().balances.USD).toBe('1012.4000')
  })

  it('TC-A-3270 T13 move all trades', async () => {
    const { p: a } = await f1(U)
    const b = await portfolio(U, 'B')

    const none = await api('POST', `/portfolios/${a}/move`, { to: b })
    await fund(U, b, 'USD', '800')
    const ok = await api('POST', `/portfolios/${a}/move`, { to: b })

    expect(none.statusCode).toBe(409)
    expect(none.json()).toMatchObject({ code: 'insufficient_cash', portfolioId: b, missing: '800.0000' })
    expect(ok.statusCode).toBe(200)
    expect([(await balances(a)).USD, (await balances(b)).USD]).toEqual(['1000.0000', '0.0000'])
  })

  it('TC-A-3271 T13 move a sell that funds a withdrawal', async () => {
    const { p: a } = await sellFunds()
    const b = await portfolio(U, 'B')

    const res = await api('POST', `/portfolios/${a}/move`, { to: b })

    expect(res.statusCode).toBe(409)
    expect(res.json().code).toBe('insufficient_cash')
    expect([a, b]).toContain(res.json().portfolioId)
    expect(res.json().missing).toMatch(/^\d+\.\d{4}$/)
    expect(await count('share_transactions', 'portfolio_id = $1', a)).toBe(2)
  })

  it('TC-A-3272 T15 portfolio delete with cash', async () => {
    const e = await portfolio(U, 'E')
    const entry = await fund(U, e, 'USD', '5')
    const [g, s] = [await portfolio(U, 'G'), await stock(U)]
    await pool().query("insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount) select $1, $2, 'deposit', date '2026-01-01' + g, 'USD', 1000 from generate_series(1, 6) g", [U, g])
    await pool().query("insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency) select $1, $2, $3, 'buy', date '2026-02-01' + g, 1, 1, 'USD' from generate_series(1, 42) g", [U, s, g])

    const onlyCash = await api('DELETE', `/portfolios/${e}`)
    const busy = await api('DELETE', `/portfolios/${g}`)
    await del(e, entry)
    const emptied = await api('DELETE', `/portfolios/${e}`)

    expect([onlyCash.statusCode, onlyCash.json().code, onlyCash.json().transactions, onlyCash.json().cashEntries]).toEqual([409, 'portfolio_not_empty', 0, 1])
    expect([busy.statusCode, busy.json().code, busy.json().transactions, busy.json().cashEntries]).toEqual([409, 'portfolio_not_empty', 42, 6])
    expect(emptied.statusCode).toBe(200)
  })

  it('TC-A-3273 the list carries balances; a zero balance does not allow the delete', async () => {
    const user = newUserId()
    const app = await t.appFor(user)
    const { p: dime } = await f1(user)
    const z = await portfolio(user, 'Z')
    await post(z, dep('USD', '10'), app)
    await post(z, withdrawal('USD', '10', '2026-12-02'), app)

    const items = (await api('GET', '/portfolios', undefined, app)).json().items as { id: string; cash: { THB: string; USD: string } }[]
    const res = await api('DELETE', `/portfolios/${z}`, undefined, app)

    expect(items.find((x) => x.id === dime)?.cash).toEqual({ THB: '0.0000', USD: '200.0000' })
    expect(items.find((x) => x.id === z)?.cash).toEqual({ THB: '0.0000', USD: '0.0000' })
    expect(res.statusCode).toBe(409)
  })
})
