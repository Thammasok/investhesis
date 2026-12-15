import { BackupV7, BackupV12 } from '@investhesis/domain'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { fundFor, seedStock } from '../../../test/seed.ts'

// Portfolio currency v1.1 T-008: TC-A-2008..2016, 2018, 2020, 2026 (docs/features/portfolios/v1.1/test-cases.md). DB-backed.
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(newUserId(), { now: () => new Date('2026-12-05T11:00:00Z') })
})
afterAll(() => t.cleanup())

type Cur = 'USD' | 'THB'
type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
const call = (app: FastifyInstance, method: Method, url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const pool = () => t.handle.pool
const fresh = async () => {
  const id = newUserId()
  return { id, app: await t.appFor(id) }
}
/** Trades through the API need cash: every portfolio made here holds plenty of both currencies. */
const fundBoth = async (user: string, portfolio: string) => {
  for (const c of ['USD', 'THB'] as const) await fundFor(t.handle, user, portfolio, c, '1000000')
}
const make = async (app: FastifyInstance, name: string, currency: Cur) => {
  const id = (await call(app, 'POST', '/portfolios', { name, currency })).json().id as string
  await fundBoth((await pool().query('select user_id from app.portfolios where id=$1', [id])).rows[0].user_id as string, id)
  return id
}
const unset = async (user: string, name: string) => {
  const id = (await pool().query('insert into app.portfolios (user_id, name, name_key) values ($1,$2,$3) returning id', [user, name, name.toLowerCase()])).rows[0].id as string
  await fundBoth(user, id)
  return id
}
const buy = (portfolioId?: string, extra: Record<string, unknown> = {}) => ({ type: 'buy', date: '2026-12-01', shares: '5', price: '10', ...(portfolioId && { portfolioId }), ...extra })
const add = (app: FastifyInstance, stock: string, body: object) => call(app, 'POST', `/stocks/${stock}/transactions`, body)
const logOf = async (stock: string) => (await pool().query('select id, currency, portfolio_id from app.share_transactions where stock_id=$1 order by seq', [stock])).rows
const caches = async (user: string) => ({
  holdings: (await pool().query('select stock_id, shares::text, average_cost::text, cost_currency from app.holdings where user_id=$1 order by stock_id', [user])).rows,
  perPortfolio: (await pool().query('select portfolio_id, stock_id, shares::text, cost_currency from app.portfolio_holdings where user_id=$1 order by portfolio_id, stock_id', [user])).rows,
})
const stockRows = async (user: string) => (await pool().query('select count(*)::int n from app.stocks where user_id=$1', [user])).rows[0].n as number

type Row = { id: string; portfolio: Cur | null; log: Cur | null; outcome: 'ok' | 'unset' | 'mismatch'; logCurrency?: Cur; stored?: Cur }
const TABLE: Row[] = [
  { id: 'D1', portfolio: 'USD', log: null, outcome: 'ok', stored: 'USD' },
  { id: 'D2', portfolio: 'THB', log: null, outcome: 'ok', stored: 'THB' },
  { id: 'D3', portfolio: null, log: null, outcome: 'unset' },
  { id: 'D4', portfolio: 'USD', log: 'USD', outcome: 'ok', stored: 'USD' },
  { id: 'D5', portfolio: 'USD', log: 'THB', outcome: 'mismatch', logCurrency: 'THB' },
  { id: 'D6', portfolio: 'THB', log: 'USD', outcome: 'mismatch', logCurrency: 'USD' },
  { id: 'D7', portfolio: 'THB', log: 'THB', outcome: 'ok', stored: 'THB' },
  { id: 'D8', portfolio: null, log: 'USD', outcome: 'unset' },
  { id: 'D9', portfolio: null, log: 'THB', outcome: 'unset' },
]

describe('the decision table of a new trade', () => {
  it.each(TABLE)('TC-A-2008 $id portfolio $portfolio, log $log -> $outcome', async (row) => {
    const { id, app } = await fresh()
    const s = await seedStock(t.handle, id, `D${row.id}${id.slice(0, 5).toUpperCase()}`)
    if (row.log) await add(app, s, buy(await make(app, `Log ${row.log}`, row.log)))
    const target = row.portfolio ? await make(app, 'Target', row.portfolio) : await unset(id, 'Target')
    const before = [await logOf(s), await caches(id)]
    const res = await add(app, s, buy(target))
    const body = res.json()
    const expected = { ok: [201, row.stored], unset: [409, 'portfolio_currency_unset', target], mismatch: [409, 'currency_mismatch', row.logCurrency] }[row.outcome]
    const got = { ok: [res.statusCode, body.transaction?.currency], unset: [res.statusCode, body.code, body.portfolioId], mismatch: [res.statusCode, body.code, body.currency] }[row.outcome]
    expect(got).toEqual(expected)
    if (row.outcome === 'ok') return
    expect([await logOf(s), await caches(id)]).toEqual(before)
  })

  it('TC-A-2008 D10 no portfolios yet and no portfolioId: Main is created in the stock currency', async () => {
    const { id, app } = await fresh()
    // Since Portfolio Cash only `firstBuy.deposit` can create Main (a trade alone has no cash to start from).
    const res = await call(app, 'POST', '/stocks', { ticker: `D10${id.slice(0, 5).toUpperCase()}`, market: 'US', exchange: 'NASDAQ', name: 'n', firstBuy: buy(undefined, { deposit: '1000' }) })
    const first = (await call(app, 'GET', `/stocks/${res.json().id}/transactions`)).json().transactions[0]
    expect([res.statusCode, first.currency]).toEqual([201, 'USD'])
  })

  it('TC-A-2008 D11 firstBuy into a USD portfolio for a Thai stock is stored in USD', async () => {
    const { app } = await fresh()
    const p = await make(app, 'Dime', 'USD')
    const res = await call(app, 'POST', '/stocks', { ticker: 'D11', market: 'TH', exchange: 'SET', name: 'D11', firstBuy: buy(p, { price: '35' }) })
    expect(res.statusCode).toBe(201)
    expect((await call(app, 'GET', `/stocks/${res.json().id}/transactions`)).json().transactions[0].currency).toBe('USD')
  })

  it('TC-A-2008 D12 firstBuy into an unset portfolio is refused and no stock is created', async () => {
    const { id, app } = await fresh()
    const m = await unset(id, 'M')
    const before = await caches(id)
    const res = await call(app, 'POST', '/stocks', { ticker: 'D12', market: 'TH', exchange: 'SET', name: 'D12', firstBuy: buy(m, { price: '35' }) })
    expect([res.statusCode, res.json().code, await stockRows(id)]).toEqual([409, 'portfolio_currency_unset', 0])
    expect(await caches(id)).toEqual(before)
  })
})

describe('a currency in a trade body', () => {
  it.each<[string, unknown]>([['USD', 'USD'], ['THB', 'THB'], ['null', null], ['empty text', '']])(
    'TC-A-2009 %s is refused on add, edit and firstBuy and nothing is written',
    async (_, value) => {
      const { id, app } = await fresh()
      const s = await seedStock(t.handle, id, `E9${id.slice(0, 6).toUpperCase()}`)
      const p = await make(app, 'Dime', 'USD')
      const x = (await add(app, s, buy(p))).json().transaction.id as string
      const before = await logOf(s)
      const post = await add(app, s, buy(p, { currency: value }))
      const patch = await call(app, 'PATCH', `/stocks/${s}/transactions/${x}`, { currency: value })
      const first = await call(app, 'POST', '/stocks', { ticker: `FB${id.slice(0, 5).toUpperCase()}`, market: 'US', exchange: 'NASDAQ', name: 'FB', firstBuy: buy(p, { currency: value }) })
      for (const [res, path] of [[post, 'currency'], [patch, 'currency'], [first, 'firstBuy.currency']] as const) {
        expect([res.statusCode, res.json().code, res.json().errors.map((e: { path: string }) => e.path)]).toEqual([400, 'validation_failed', [path]])
      }
      expect(await logOf(s)).toEqual(before)
      expect(await stockRows(id)).toBe(1)
    },
  )

  it('TC-A-2009 a restore entry still carries its own currency and parses', async () => {
    const { id, app } = await fresh()
    const s = await seedStock(t.handle, id, `R9${id.slice(0, 6).toUpperCase()}`)
    const p = await make(app, 'Dime', 'USD')
    const x = (await add(app, s, buy(p))).json().transaction.id as string
    const del = await call(app, 'DELETE', `/stocks/${s}/transactions/${x}`)
    expect(del.json().snapshot.currency).toBe('USD')
    const back = await call(app, 'POST', `/stocks/${s}/transactions/restore`, { entry: del.json().snapshot })
    expect(back.statusCode).toBe(201)
  })

  it('TC-A-2027 a v1.0 trade body (currency, no portfolio change) is a 400 on path currency with no partial write', async () => {
    const { id, app } = await fresh()
    const s = await seedStock(t.handle, id, `O27${id.slice(0, 5).toUpperCase()}`)
    await make(app, 'Dime', 'USD')
    const res = await add(app, s, { type: 'buy', date: '2026-12-01', shares: '5', price: '10', currency: 'USD' })
    expect([res.statusCode, res.json().errors.map((e: { path: string }) => e.path)]).toEqual([400, ['currency']])
    expect(await logOf(s)).toEqual([])
  })
})

describe('mismatch, unset and the log', () => {
  it('TC-A-2010 a mismatch carries the log currency and writes nothing, in both directions', async () => {
    const { id, app } = await fresh()
    const [usd, thb] = [await make(app, 'Dime USD', 'USD'), await make(app, 'Dime THB', 'THB')]
    const a = await seedStock(t.handle, id, `M10A${id.slice(0, 5).toUpperCase()}`)
    const b = await seedStock(t.handle, id, `M10B${id.slice(0, 5).toUpperCase()}`)
    await add(app, a, buy(usd))
    await add(app, b, buy(thb))
    const before = [await logOf(a), await logOf(b), await caches(id)]
    const x = await add(app, a, buy(thb))
    const y = await add(app, b, buy(usd))
    expect([x.statusCode, x.json().code, x.json().currency, y.statusCode, y.json().code, y.json().currency]).toEqual([409, 'currency_mismatch', 'USD', 409, 'currency_mismatch', 'THB'])
    expect([await logOf(a), await logOf(b), await caches(id)]).toEqual(before)
  })

  it('TC-A-2011 an unset portfolio is refused, then fixed, then the same trade is accepted in the new currency', async () => {
    const { id, app } = await fresh()
    const s = await seedStock(t.handle, id, `U11${id.slice(0, 5).toUpperCase()}`)
    const m = await unset(id, 'M')
    const refused = await add(app, s, buy(m))
    expect([refused.statusCode, refused.json().code, refused.json().portfolioId, await logOf(s)]).toEqual([409, 'portfolio_currency_unset', m, []])
    expect((await call(app, 'PATCH', `/portfolios/${m}`, { currency: 'THB' })).statusCode).toBe(200)
    const ok = await add(app, s, buy(m))
    expect([ok.statusCode, ok.json().transaction.currency]).toEqual([201, 'THB'])
  })

  it('TC-A-2018 a sold-out log still fixes the stock currency; deleting every trade frees it', async () => {
    const { id, app } = await fresh()
    const usd = await make(app, 'Dime USD', 'USD')
    const thb = await make(app, 'Dime THB', 'THB')
    const s = await seedStock(t.handle, id, `L18${id.slice(0, 5).toUpperCase()}`)
    const b1 = (await add(app, s, buy(usd))).json().transaction.id as string
    const s1 = (await add(app, s, { type: 'sell', date: '2026-12-02', shares: '5', price: '11', portfolioId: usd })).json().transaction.id as string
    const blocked = await add(app, s, buy(thb))
    expect([blocked.statusCode, blocked.json().code, blocked.json().currency]).toEqual([409, 'currency_mismatch', 'USD'])
    // Deleting the buy first would leave a sell with no position (negative); the sell goes first.
    expect((await call(app, 'DELETE', `/stocks/${s}/transactions/${s1}`)).statusCode).toBe(200)
    expect((await call(app, 'DELETE', `/stocks/${s}/transactions/${b1}`)).statusCode).toBe(200)
    const freed = await add(app, s, buy(thb))
    expect([freed.statusCode, freed.json().transaction.currency]).toEqual([201, 'THB'])
  })
})

describe('edit, move and restore keep the stored currency', () => {
  it('TC-A-2012 editing or moving a trade never re-checks the portfolio and the caches follow the portfolio', async () => {
    const { id, app } = await fresh()
    const usd = await make(app, 'Dime USD', 'USD')
    const thb = await make(app, 'Dime THB', 'THB')
    const m = await unset(id, 'M')
    const s = await seedStock(t.handle, id, `E12${id.slice(0, 5).toUpperCase()}`)
    const x = (await add(app, s, buy(usd))).json().transaction.id as string
    const price = await call(app, 'PATCH', `/stocks/${s}/transactions/${x}`, { price: '12' })
    const toThb = await call(app, 'PATCH', `/stocks/${s}/transactions/${x}`, { portfolioId: thb })
    const toM = await call(app, 'PATCH', `/stocks/${s}/transactions/${x}`, { portfolioId: m, price: '13' })
    expect([price, toThb, toM].map((r) => [r.statusCode, r.json().transaction.currency])).toEqual([[200, 'USD'], [200, 'USD'], [200, 'USD']])
    expect((await logOf(s)).map((r) => [r.currency, r.portfolio_id])).toEqual([['USD', m]])
    expect((await caches(id)).perPortfolio.map((r) => r.portfolio_id)).toEqual([m])
    // a trade stored in M before it got a currency stays editable
    const edit = await call(app, 'PATCH', `/stocks/${s}/transactions/${x}`, { price: '14' })
    expect(edit.statusCode).toBe(200)
  })

  it('TC-A-2013 Move all is never refused and each trade keeps its currency', async () => {
    const { id, app } = await fresh()
    const m = await unset(id, 'M')
    const target = await make(app, 'T', 'THB') // moved trades need its cash
    const empty = await unset(id, 'N')
    const us = await seedStock(t.handle, id, `V13${id.slice(0, 5).toUpperCase()}`)
    const th = await seedStock(t.handle, id, `W13${id.slice(0, 5).toUpperCase()}`)
    for (const [stock, cur] of [[us, 'USD'], [th, 'THB']] as const) {
      await pool().query(
        "insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency) values ($1,$2,$3,'buy','2026-01-10',3,10,$4)",
        [id, stock, m, cur],
      )
    }
    const first = await call(app, 'POST', `/portfolios/${m}/move`, { to: target })
    expect([first.statusCode, first.json()]).toEqual([200, { moved: 2, stocks: 2 }])
    expect((await logOf(us))[0].currency).toBe('USD')
    expect((await logOf(th))[0].currency).toBe('THB')
    const back = await call(app, 'POST', `/portfolios/${target}/move`, { to: empty })
    expect([back.statusCode, back.json().moved]).toEqual([200, 2])
    expect((await pool().query('select currency from app.portfolios where id=$1', [target])).rows[0].currency).toBe('THB')
    // a portfolio with cash entries cannot be deleted: clear the test's own deposits first
    await pool().query('delete from app.cash_entries where portfolio_id=$1', [target])
    expect((await call(app, 'DELETE', `/portfolios/${target}`)).statusCode).toBe(200)
    expect((await caches(id)).holdings.map((h) => h.shares)).toEqual(['3.0000', '3.0000'])
  })

  it('TC-A-2014 restore of a trade is checked against the log only', async () => {
    const { id, app } = await fresh()
    const usd = await make(app, 'Dime USD', 'USD')
    const thb = await make(app, 'Dime THB', 'THB')
    const m = await unset(id, 'M')
    const s = await seedStock(t.handle, id, `T14${id.slice(0, 5).toUpperCase()}`)
    const x = (await add(app, s, buy(usd))).json().transaction.id as string
    const snap = (await call(app, 'DELETE', `/stocks/${s}/transactions/${x}`)).json().snapshot
    await add(app, s, buy(thb))
    const clash = await call(app, 'POST', `/stocks/${s}/transactions/restore`, { entry: snap })
    expect([clash.statusCode, clash.json().code]).toEqual([409, 'currency_mismatch'])
    // second case: empty log, the entry's portfolio is unset (moved there by Move all) - no portfolio currency check
    const { id: id2, app: app2 } = await fresh()
    const u2 = await make(app2, 'U', 'USD')
    const s2 = await seedStock(t.handle, id2, `T14B${id2.slice(0, 5).toUpperCase()}`)
    const y = (await add(app2, s2, buy(u2))).json().transaction.id as string
    const snap2 = (await call(app2, 'DELETE', `/stocks/${s2}/transactions/${y}`)).json().snapshot
    await pool().query("update app.portfolios set currency = null where id = $1", [u2])
    const ok = await call(app2, 'POST', `/stocks/${s2}/transactions/restore`, { entry: snap2 })
    expect([ok.statusCode, ok.json().transaction.currency]).toEqual([201, 'USD'])
    expect(m).toBeTruthy()
  })
})

describe('Main, firstBuy and the backup', () => {
  it('TC-A-2015 the auto-created Main takes the stock currency; later adds need portfolioId', async () => {
    for (const [market, exchange, want] of [['US', 'NASDAQ', 'USD'], ['TH', 'SET', 'THB']] as const) {
      const { app } = await fresh()
      // Since Portfolio Cash only `firstBuy.deposit` can create Main.
      const made = await call(app, 'POST', '/stocks', { ticker: `MN${want}`, market, exchange, name: 'n', firstBuy: buy(undefined, { deposit: '1000' }) })
      const first = (await call(app, 'GET', `/stocks/${made.json().id}/transactions`)).json().transactions[0]
      expect([made.statusCode, first.currency]).toEqual([201, want])
      const items = (await call(app, 'GET', '/portfolios')).json().items
      expect(items.map((p: { name: string; currency: string; transactions: number }) => [p.name, p.currency, p.transactions])).toEqual([['Main', want, 1]])
      const second = (await call(app, 'POST', '/stocks', { ticker: `MM${want}`, market, exchange, name: 'n' })).json().id as string
      const res2 = await add(app, second, buy())
      expect([res2.statusCode, res2.json().errors[0].path]).toEqual([400, 'portfolioId'])
    }
  })

  it('TC-A-2016 firstBuy follows the portfolio: set, unset and none', async () => {
    const { id, app } = await fresh()
    const body = (ticker: string, portfolioId?: string) => ({ ticker, market: 'TH', exchange: 'SET', name: ticker, firstBuy: buy(portfolioId, { price: '35', ...(portfolioId ? {} : { deposit: '1000' }) }) })
    // none: Main in THB
    const none = await call(app, 'POST', '/stocks', body('FB0'))
    expect(none.statusCode).toBe(201)
    expect((await call(app, 'GET', '/portfolios')).json().items.map((p: { currency: string }) => p.currency)).toEqual(['THB'])
    const p = await make(app, 'Dime', 'USD')
    const m = await unset(id, 'M')
    const ok = await call(app, 'POST', '/stocks', body('FB1', p))
    expect([ok.statusCode, (await logOf(ok.json().id))[0].currency]).toEqual([201, 'USD'])
    const bad = await call(app, 'POST', '/stocks', body('FB2', m))
    expect([bad.statusCode, bad.json().code]).toEqual([409, 'portfolio_currency_unset'])
    expect((await pool().query("select count(*)::int n from app.stocks where user_id=$1 and ticker='FB2'", [id])).rows[0].n).toBe(0)
  })

  it('TC-A-2020 backup v8 carries each portfolio currency, parses as v8 not v7, CSV unchanged', async () => {
    const { id, app } = await fresh()
    const p = await make(app, 'P', 'USD')
    const r = await make(app, 'R', 'THB')
    const m = await unset(id, 'M')
    const s = await seedStock(t.handle, id, `B20${id.slice(0, 5).toUpperCase()}`)
    await add(app, s, buy(p))
    await pool().query("insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency) values ($1,$2,$3,'buy','2026-01-10',1,1,'USD')", [id, s, m])
    const res = await call(app, 'GET', '/exports/backup.json')
    const body = BackupV12.parse(res.json())
    expect(body.formatVersion).toBe(12)
    expect(body.portfolios.map((x) => [x.name, x.currency])).toEqual([['M', null], ['P', 'USD'], ['R', 'THB']])
    expect(BackupV7.safeParse(res.json()).success).toBe(false)
    const csv = (await call(app, 'GET', '/exports/backup.csv')).payload.replace(/^﻿/, '')
    const header = csv.split('\r\n')[0] as string
    expect(header.split(',')).toHaveLength(27)
    expect(header).not.toMatch(/portfolio.?currency/i)
    expect(r).toBeTruthy()
  })
})

describe('OpenAPI', () => {
  it('TC-A-2026 portfolio schemas carry currency, trade bodies do not, the 409s are documented', async () => {
    const spec = (await t.app.inject('/openapi.json')).json()
    const text = JSON.stringify(spec)
    const post = spec.paths['/portfolios'].post
    const body = post.requestBody.content['application/json'].schema
    expect(body.required).toContain('currency')
    expect(JSON.stringify(body.properties.currency)).toContain('USD')
    const listItem = JSON.stringify(spec.paths['/portfolios'].get.responses['200'])
    expect(listItem).toContain('currency')
    expect(listItem).toContain('null')
    expect(Object.keys(spec.paths['/portfolios/{id}'].patch.responses)).toContain('409')
    const tx = spec.paths['/stocks/{id}/transactions']?.post ?? spec.paths['/stocks/{stockId}/transactions'].post
    expect(Object.keys(tx.responses)).toContain('409')
    const reqProps = JSON.stringify(tx.requestBody?.content?.['application/json']?.schema ?? {})
    expect(reqProps).not.toContain('"currency"')
    expect(text).toContain('bearerAuth')
  })
})
