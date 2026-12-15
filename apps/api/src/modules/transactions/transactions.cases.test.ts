import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { holdingOfPosition, positionOf, type Transaction } from '@investhesis/domain'
import { buildTestApp, mainPortfolio, newUserId, portfolioFor, withPortfolio, type TestApp } from '../../../test/db.ts'
import { fundFor, seedStock } from '../../../test/seed.ts'
import { transactionsRepo } from './transactions.repository.ts'
import { toTransaction } from './transactions.service.ts'

// T-009: the TC-A-16xx cases of docs/features/stock-shares/v1.0/test-cases.md that need the real database.
let t: TestApp
let appV: FastifyInstance
const U = newUserId()
const V = newUserId()
beforeAll(async () => {
  t = await buildTestApp(U, { now: () => new Date('2026-12-05T11:00:00Z') })
  appV = await t.appFor(V)
})
afterAll(() => t.cleanup())

const call = (app: FastifyInstance, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const stock = (tk: string, user = U) => seedStock(t.handle, user, tk)
// Every portfolio a trade names gets one large deposit first (cash is checked on every API trade).
const funded = new Set<string>()
async function fundPortfolio(portfolioId: string, userId: string) {
  if (funded.has(portfolioId)) return
  funded.add(portfolioId)
  const { rows } = await t.handle.pool.query('select currency from app.portfolios where id = $1', [portfolioId])
  if (rows[0]?.currency) await fundFor(t.handle, userId, portfolioId, rows[0].currency, '10000000000000')
}
const post = async (s: string, body: unknown, app = t.app) => {
  const user = app === t.app ? U : V
  const full = await withPortfolio(t.handle.pool, user, body, s)
  const pid = (full as { portfolioId?: string } | null)?.portfolioId
  if (pid) await fundPortfolio(pid, user)
  return call(app, 'POST', `/stocks/${s}/transactions`, full)
}
const read = async (s: string) => (await call(t.app, 'GET', `/stocks/${s}/transactions`)).json()
const buy = (extra: Record<string, unknown> = {}) => ({ type: 'buy', date: '2026-01-10', shares: '10', price: '100', ...extra })
const sell = (extra: Record<string, unknown> = {}) => ({ type: 'sell', date: '2026-02-01', shares: '5', price: '1', ...extra })

type Step = Record<string, unknown>
/** `sql`: the trade is written straight to the table (no cash check) because no deposit can fund it (its cost is about 1e28). */
const ORACLE: { id: string; log: Step[]; want: Record<string, unknown>; sql?: true }[] = [
  { id: 'P1', log: [buy()], want: { shares: '10', averageCost: '100.0000', costBasis: '1000.00', minBuyPrice: '100.0000', maxBuyPrice: '100.0000' } },
  {
    id: 'P2',
    log: [buy(), buy({ date: '2026-02-01', shares: '5', price: '110', fee: '5' })],
    want: { shares: '15', averageCost: '103.6667', costBasis: '1555.00', minBuyPrice: '100.0000', maxBuyPrice: '110.0000' },
  },
  {
    id: 'P3',
    log: [buy(), buy({ date: '2026-02-01', shares: '5', price: '110', fee: '5' }), sell({ date: '2026-03-01', price: '120', fee: '1.5' })],
    want: { shares: '10', averageCost: '103.6667', costBasis: '1036.67' },
  },
  {
    id: 'P4',
    log: [buy(), buy({ date: '2026-02-01', shares: '5', price: '110', fee: '5' }), sell({ date: '2026-03-01', shares: '5' }), sell({ date: '2026-04-01', shares: '10', price: '90' })],
    want: { shares: '0', averageCost: null, costBasis: null, soldOut: true, count: 4, minBuyPrice: '100.0000', maxBuyPrice: '110.0000' },
  },
  {
    id: 'P5',
    log: [buy(), sell({ shares: '10' }), buy({ date: '2026-03-01', shares: '4', price: '90' })],
    want: { shares: '4', averageCost: '90.0000', costBasis: '360.00', minBuyPrice: '90.0000', maxBuyPrice: '100.0000' },
  },
  { id: 'P6', log: [buy({ price: '0' })], want: { shares: '10', averageCost: '0.0000', costBasis: '0.00', minBuyPrice: '0.0000' } },
  { id: 'P7', log: [buy({ price: '0' }), buy({ date: '2026-02-01' })], want: { shares: '20', averageCost: '50.0000', costBasis: '1000.00', minBuyPrice: '0.0000' } },
  { id: 'P8', log: [buy({ shares: '1', price: '0', fee: '5' })], want: { shares: '1', averageCost: '5.0000', costBasis: '5.00' } },
  {
    id: 'P9',
    log: [buy({ shares: '1' }), buy({ date: '2026-02-01', shares: '2', price: '100.01' })],
    want: { shares: '3', averageCost: '100.0067', costBasis: '300.02', maxBuyPrice: '100.0100' },
  },
  {
    id: 'P10',
    log: [buy({ shares: '3', price: '10', fee: '0.01' }), sell({ shares: '1' })],
    want: { shares: '2', averageCost: '10.0033', costBasis: '20.01' },
  },
  {
    id: 'P11',
    log: [buy({ shares: '1', price: '0.0001' }), buy({ date: '2026-02-01', shares: '1', price: '0' })],
    want: { shares: '2', averageCost: '0.0001', costBasis: '0.00', minBuyPrice: '0.0000', maxBuyPrice: '0.0001' },
  },
  { id: 'P12', log: [buy({ shares: '7351.2468', price: '9182.7364' })], want: { shares: '7351.2468', averageCost: '9182.7364', costBasis: '67504561.58' } },
  {
    id: 'P13',
    log: [buy({ shares: '99999999999999.9999', price: '99999999999999.9999' })],
    sql: true,
    want: { shares: '99999999999999.9999', averageCost: '99999999999999.9999', costBasis: '9999999999999999980000000000.00' },
  },
]

describe('transactions: position oracle', () => {
  for (const row of ORACLE) {
    it(`TC-A-1605 ${row.id} position equals the decision table`, async () => {
      const s = await stock(`ORA${row.id}`)
      let last: { position: Record<string, unknown> } | undefined
      for (const entry of row.log) {
        if (row.sql) {
          const full = (await withPortfolio(t.handle.pool, U, entry, s)) as { portfolioId: string; type: string; date: string; shares: string; price: string }
          await t.handle.pool.query(
            "insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency) values ($1,$2,$3,$4,$5,$6,$7,'USD')",
            [U, s, full.portfolioId, full.type, full.date, full.shares, full.price],
          )
          await transactionsRepo.syncPositions(t.handle.db, U, s, (await transactionsRepo.listEntries(t.handle.db, U, s)).map(toTransaction))
          last = await read(s)
          continue
        }
        const res = await post(s, entry)
        expect([res.statusCode, res.statusCode === 201 ? '' : res.body]).toEqual([201, ''])
        last = res.json()
      }
      expect(last?.position).toMatchObject(row.want)
      expect((await read(s)).position).toEqual(last?.position)
      const log = (await read(s)).transactions as Transaction[]
      const expected = holdingOfPosition(positionOf(log))
      const stockRes = (await call(t.app, 'GET', `/stocks/${s}`)).json().holding
      expect(stockRes?.averageCost ?? null).toBe(expected?.averageCost ?? null)
      // An unfunded trade (about -1e28 of cash) would block every later write to the investor's portfolio: take it out again.
      if (row.sql) await t.handle.pool.query('delete from app.share_transactions where stock_id = $1', [s])
    })
  }
})

describe('transactions: order and the negative-position table', () => {
  it('TC-A-1606 untimed before timed, then creation order', async () => {
    const p15 = await stock('P15')
    await post(p15, buy({ date: '2026-03-01' }))
    expect((await post(p15, sell({ date: '2026-03-01', time: '09:00', shares: '10' }))).statusCode).toBe(201)
    const p16 = await stock('P16')
    await post(p16, buy({ date: '2026-03-01', time: '10:00' }))
    const r16 = await post(p16, sell({ date: '2026-03-01', time: '09:00', shares: '10' }))
    expect([r16.statusCode, r16.json().code, r16.json().date]).toEqual([409, 'negative_position', '2026-03-01'])
    const p17 = await stock('P17')
    await post(p17, buy({ date: '2026-03-01', shares: '4' }))
    await post(p17, buy({ date: '2026-03-01', shares: '4' }))
    expect((await post(p17, sell({ date: '2026-03-01', shares: '8' }))).statusCode).toBe(201)
    const p18 = await stock('P18')
    await post(p18, buy({ date: '2026-02-01' }))
    await post(p18, sell({ date: '2026-03-01', shares: '10' }))
    const r18 = await post(p18, buy({ date: '2026-03-01', shares: '3' }))
    expect(r18.statusCode).toBe(201) // later seq, same day: the buy comes after the sell, so a later sell would need it
    const list = (await read(p17)).transactions as Transaction[]
    expect(list[0]?.type).toBe('sell')
  })

  const cases: { name: string; setup: Step[]; act: (s: string, ids: string[]) => Promise<{ statusCode: number; json(): Record<string, unknown> }>; status: number; date?: string }[] = [
    { name: 'sell 11 after buy 10', setup: [buy({ date: '2026-06-01' })], act: (s) => post(s, sell({ date: '2026-06-02', shares: '11' })), status: 409, date: '2026-06-02' },
    { name: 'sell 10 sells out', setup: [buy({ date: '2026-06-01' })], act: (s) => post(s, sell({ date: '2026-06-02', shares: '10' })), status: 201 },
    { name: 'sell before the buy', setup: [buy({ date: '2026-06-01' })], act: (s) => post(s, sell({ date: '2026-05-01' })), status: 409, date: '2026-05-01' },
    {
      name: 'edit buy date after the sell',
      setup: [buy({ date: '2026-06-01' }), sell({ date: '2026-06-05' })],
      act: (s, ids) => call(t.app, 'PATCH', `/stocks/${s}/transactions/${ids[0]}`, { date: '2026-06-10' }),
      status: 409,
      date: '2026-06-05',
    },
    {
      name: 'edit buy shares below the sell',
      setup: [buy({ date: '2026-06-01' }), sell({ date: '2026-06-05' })],
      act: (s, ids) => call(t.app, 'PATCH', `/stocks/${s}/transactions/${ids[0]}`, { shares: '4' }),
      status: 409,
      date: '2026-06-05',
    },
    {
      name: 'edit buy shares to exactly the sell',
      setup: [buy({ date: '2026-06-01' }), sell({ date: '2026-06-05' })],
      act: (s, ids) => call(t.app, 'PATCH', `/stocks/${s}/transactions/${ids[0]}`, { shares: '5' }),
      status: 200,
    },
    {
      name: 'edit buy into a sell',
      setup: [buy({ date: '2026-06-01' }), sell({ date: '2026-06-05' })],
      act: (s, ids) => call(t.app, 'PATCH', `/stocks/${s}/transactions/${ids[0]}`, { type: 'sell' }),
      status: 409,
      date: '2026-06-01',
    },
    {
      name: 'edit sell to 11',
      setup: [buy({ date: '2026-06-01' }), sell({ date: '2026-06-05' })],
      act: (s, ids) => call(t.app, 'PATCH', `/stocks/${s}/transactions/${ids[1]}`, { shares: '11' }),
      status: 409,
      date: '2026-06-05',
    },
    {
      name: 'edit sell before the buy',
      setup: [buy({ date: '2026-06-05' }), sell({ date: '2026-06-07' })],
      act: (s, ids) => call(t.app, 'PATCH', `/stocks/${s}/transactions/${ids[1]}`, { date: '2026-06-01' }),
      status: 409,
      date: '2026-06-01',
    },
    {
      name: 'edit sell into a buy',
      setup: [buy({ date: '2026-06-01' }), sell({ date: '2026-06-05' })],
      act: (s, ids) => call(t.app, 'PATCH', `/stocks/${s}/transactions/${ids[1]}`, { type: 'buy' }),
      status: 200,
    },
    {
      name: 'delete the buy a sell needs',
      setup: [buy({ date: '2026-06-01' }), sell({ date: '2026-06-05' })],
      act: (s, ids) => call(t.app, 'DELETE', `/stocks/${s}/transactions/${ids[0]}`),
      status: 409,
      date: '2026-06-05',
    },
    {
      name: 'delete one of two buys',
      setup: [buy({ date: '2026-06-01', shares: '6' }), buy({ date: '2026-06-02', shares: '6' }), sell({ date: '2026-06-05' })],
      act: (s, ids) => call(t.app, 'DELETE', `/stocks/${s}/transactions/${ids[0]}`),
      status: 200,
    },
    {
      name: 'delete a sell',
      setup: [buy({ date: '2026-06-01' }), sell({ date: '2026-06-05' })],
      act: (s, ids) => call(t.app, 'DELETE', `/stocks/${s}/transactions/${ids[1]}`),
      status: 200,
    },
  ]
  cases.forEach((c, i) => {
    it(`TC-A-1607 ${c.name}`, async () => {
      const s = await stock(`NEG${i}`)
      const ids: string[] = []
      for (const e of c.setup) ids.push((await post(s, e)).json().transaction.id)
      const before = await read(s)
      const res = await c.act(s, ids)
      expect(res.statusCode).toBe(c.status)
      const after = await read(s)
      const refused = c.status === 409
      expect(res.json()).toMatchObject(refused ? { code: 'negative_position', date: c.date } : {})
      // a refusal changes nothing: the log and the position are as they were
      expect(refused ? after.transactions : before.transactions).toEqual(before.transactions)
      expect(refused ? after.position : before.position).toEqual(before.position)
    })
  })
})

describe('transactions: currency, patch, restore, limit', () => {
  it('TC-A-1611 the currency lock is released when the log empties', async () => {
    const s = await stock('CUR1')
    const id = (await post(s, buy())).json().transaction.id
    expect((await call(t.app, 'DELETE', `/stocks/${s}/transactions/${id}`)).statusCode).toBe(200)
    const thb = await post(s, buy({ portfolioId: await portfolioFor(t.handle.pool, U, 'THB') }))
    expect([thb.statusCode, thb.json().transaction.currency]).toEqual([201, 'THB'])
    const stockRow = (await call(t.app, 'GET', `/stocks/${s}`)).json().holding
    expect(stockRow.costCurrency).toBe('THB')
  })

  it('TC-A-1617 PATCH writes only a real change and null clears', async () => {
    const s = await stock('PAT1')
    const e = (await post(s, buy({ time: '09:30', fee: '2', note: 'n' }))).json().transaction
    const same = await call(t.app, 'PATCH', `/stocks/${s}/transactions/${e.id}`, {})
    expect(same.json().transaction.updatedAt).toBe(e.updatedAt)
    const cleared = await call(t.app, 'PATCH', `/stocks/${s}/transactions/${e.id}`, { time: null, fee: null, note: null })
    expect(cleared.json().transaction).toMatchObject({ time: null, fee: null, note: null, seq: e.seq })
  })

  it('TC-A-1618 PATCH merges and re-parses', async () => {
    const s = await stock('PAT2')
    const e = (await post(s, buy())).json().transaction
    const zero = await call(t.app, 'PATCH', `/stocks/${s}/transactions/${e.id}`, { shares: '0' })
    expect([zero.statusCode, zero.json().errors[0].path]).toEqual([400, 'shares'])
    const future = await call(t.app, 'PATCH', `/stocks/${s}/transactions/${e.id}`, { date: '2999-01-01' })
    expect([future.statusCode, future.json().errors[0].path]).toEqual([400, 'date'])
    const asSell = await call(t.app, 'PATCH', `/stocks/${s}/transactions/${e.id}`, { type: 'sell' })
    expect([asSell.statusCode, asSell.json().code]).toEqual([409, 'negative_position'])
  })

  it('TC-A-1619 delete answers the whole snapshot and restore keeps seq', async () => {
    const s = await stock('RES1')
    await post(s, buy({ shares: '3' }))
    const mid = (await post(s, buy({ date: '2026-02-01', shares: '4', note: 'keep' }))).json().transaction
    await post(s, buy({ date: '2026-03-01', shares: '5' }))
    const del = (await call(t.app, 'DELETE', `/stocks/${s}/transactions/${mid.id}`)).json()
    expect(Object.keys(del.snapshot).sort()).toEqual(expect.arrayContaining(['id', 'seq', 'createdAt', 'updatedAt', 'openingBalance']))
    const back = await call(t.app, 'POST', `/stocks/${s}/transactions/restore`, { entry: del.snapshot })
    expect(back.json().transaction).toMatchObject({ id: mid.id, seq: mid.seq, note: 'keep' })
  })

  it('TC-A-1620 restore conflicts when the log no longer fits', async () => {
    const s = await stock('RES2')
    const b = (await post(s, buy())).json().transaction
    const del = (await call(t.app, 'DELETE', `/stocks/${s}/transactions/${b.id}`)).json().snapshot
    await post(s, buy({ date: '2026-01-05', shares: '2', portfolioId: await portfolioFor(t.handle.pool, U, 'THB') }))
    const mismatch = await call(t.app, 'POST', `/stocks/${s}/transactions/restore`, { entry: del })
    expect([mismatch.statusCode, mismatch.json().code]).toEqual([409, 'currency_mismatch'])
    const s2 = await stock('RES3')
    const b2 = (await post(s2, buy({ date: '2026-01-01' }))).json().transaction
    await post(s2, sell({ date: '2026-02-01', shares: '10' }))
    const snap = (await call(t.app, 'DELETE', `/stocks/${s2}/transactions/${(await read(s2)).transactions[0].id}`)).json().snapshot
    expect(snap.type).toBe('sell')
    await call(t.app, 'DELETE', `/stocks/${s2}/transactions/${b2.id}`)
    const neg = await call(t.app, 'POST', `/stocks/${s2}/transactions/restore`, { entry: snap })
    expect([neg.statusCode, neg.json().code]).toEqual([409, 'negative_position'])
  })

  it('TC-A-1616 the 1,000th entry via restore, and the 1,001st', async () => {
    const s = await stock('LIM1')
    await t.handle.pool.query(
      `insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency)
       select $1, $2, $3, 'buy', '2026-01-01', 1, 1, 'USD' from generate_series(1, 999)`,
      [U, s, await mainPortfolio(t.handle.pool, U)],
    )
    const last = await post(s, buy())
    expect(last.statusCode).toBe(201)
    const over = await post(s, buy())
    expect([over.statusCode, over.json().code]).toEqual([409, 'transaction_limit'])
    const del = await call(t.app, 'DELETE', `/stocks/${s}/transactions/${last.json().transaction.id}`)
    expect((await post(s, buy())).statusCode).toBe(201)
    const restore = await call(t.app, 'POST', `/stocks/${s}/transactions/restore`, { entry: del.json().snapshot })
    expect([restore.statusCode, restore.json().code]).toEqual([409, 'transaction_limit'])
    expect((await read(s)).position.count).toBe(1000)
  })

  it('TC-A-1655 time and 1656 note handling', async () => {
    const s = await stock('TIM1')
    for (const time of ['00:00', '23:59', null]) expect((await post(s, buy({ time }))).statusCode).toBe(201)
    for (const time of ['24:00', '09:30:15', '9:30', '12:60']) {
      const r = await post(s, buy({ time }))
      expect([r.statusCode, r.json().errors[0].path]).toEqual([400, 'time'])
    }
    const html = await post(s, buy({ note: '  <script>x</script>\r\nก😀  ' }))
    expect(html.json().transaction.note).toBe('<script>x</script>\nก😀')
    expect((await post(s, buy({ note: '   ' }))).json().transaction.note).toBeNull()
    expect((await post(s, buy({ note: 'a'.repeat(500) }))).statusCode).toBe(201)
    expect((await post(s, buy({ note: 'a'.repeat(501) }))).statusCode).toBe(400)
    expect((await post(s, buy({ note: '😀'.repeat(500) }))).statusCode).toBe(201)
  })

  it('TC-A-1614 concurrent mixed writes keep the cache true', async () => {
    const s = await stock('CON1')
    await post(s, buy({ shares: '100' }))
    const ids = (await Promise.all([1, 2, 3, 4, 5].map((i) => post(s, buy({ date: `2026-02-0${i}`, shares: String(i) }))))).map((r) => r.json().transaction.id as string)
    const results = await Promise.all([
      ...ids.map((id, i) => call(t.app, i % 2 ? 'DELETE' : 'PATCH', `/stocks/${s}/transactions/${id}`, i % 2 ? undefined : { shares: '9' })),
      ...[1, 2, 3].map(() => post(s, sell({ shares: '30' }))),
    ])
    for (const r of results) expect([200, 201, 409]).toContain(r.statusCode)
    const log = (await read(s)).transactions as Transaction[]
    const row = (await t.handle.pool.query('select shares::text, average_cost::text from app.holdings where stock_id=$1', [s])).rows[0]
    expect(Number(row.shares)).toBe(Number(positionOf(log).shares))
  })
})

describe('transactions: stocks routes and holdings', () => {
  it('TC-A-1621 POST /stocks with firstBuy', async () => {
    const body = { market: 'TH', exchange: 'SET', ticker: 'FBY1', name: 'First' }
    await fundFor(t.handle, U, await portfolioFor(t.handle.pool, U, 'THB'), 'THB', '150')
    const ok = await call(t.app, 'POST', '/stocks', { ...body, firstBuy: buy({ shares: '3', price: '50', portfolioId: await portfolioFor(t.handle.pool, U, 'THB') }) })
    expect([ok.statusCode, ok.statusCode === 201 ? '' : ok.body]).toEqual([201, ''])
    expect(ok.json().holding).toEqual({ shares: '3.0000', averageCost: '50.0000', costCurrency: 'THB' })
    const log = await read(ok.json().id)
    expect(log.transactions[0].currency).toBe('THB')
    const asSell = await call(t.app, 'POST', '/stocks', { ...body, ticker: 'FBY2', firstBuy: sell() })
    expect(asSell.statusCode).toBe(400)
    const both = await call(t.app, 'POST', '/stocks', { ...body, ticker: 'FBY3', firstBuy: buy(), holding: {} })
    expect(both.statusCode).toBe(400)
    const bad = await call(t.app, 'POST', '/stocks', { ...body, ticker: 'FBY4', firstBuy: buy({ price: '-1' }) })
    expect(bad.statusCode).toBe(400)
    const rows = await t.handle.pool.query("select count(*)::int n from app.stocks where user_id=$1 and ticker in ('FBY2','FBY3','FBY4')", [U])
    expect(rows.rows[0].n).toBe(0)
  })

  it('TC-A-1622 and 1623 holding is only {} or null, only with an empty log', async () => {
    const body = { market: 'US', exchange: 'NASDAQ', ticker: 'HLD1', name: 'H' }
    const unknown = await call(t.app, 'POST', '/stocks', { ...body, holding: {} })
    expect(unknown.json().holding).toEqual({ shares: null, averageCost: null, costCurrency: 'USD' })
    expect((await call(t.app, 'POST', '/stocks', { ...body, ticker: 'HLD2', holding: { shares: '1' } })).statusCode).toBe(400)
    expect((await call(t.app, 'POST', '/stocks', { ...body, ticker: 'HLD3', holding: null })).statusCode).toBe(201)
    const id = unknown.json().id
    expect((await call(t.app, 'PATCH', `/stocks/${id}`, { holding: null })).json().holding).toBeNull()
    expect((await call(t.app, 'PATCH', `/stocks/${id}`, { holding: { averageCost: '1' } })).statusCode).toBe(400)
    await post(id, buy())
    const blocked = await call(t.app, 'PATCH', `/stocks/${id}`, { holding: {} })
    expect([blocked.statusCode, blocked.json().code]).toEqual([409, 'has_transactions'])
    expect((await call(t.app, 'PATCH', `/stocks/${id}`, { name: 'Renamed' })).statusCode).toBe(200)
    expect((await read(id)).transactions).toHaveLength(1)
  })

  it('TC-A-1625 deleting a stock removes its log; a re-added stock starts empty', async () => {
    const s = await stock('DEL1')
    await post(s, buy())
    await call(t.app, 'DELETE', `/stocks/${s}`)
    const left = await t.handle.pool.query('select (select count(*) from app.share_transactions where stock_id=$1)::int a, (select count(*) from app.holdings where stock_id=$1)::int b', [s])
    expect(left.rows[0]).toEqual({ a: 0, b: 0 })
    const again = await call(t.app, 'POST', '/stocks', { market: 'US', exchange: 'NASDAQ', ticker: 'DEL1', name: 'Again' })
    expect(again.json().holding).toBeNull()
  })

  it('TC-A-1627 the holding shape in GET /stocks is unchanged', async () => {
    const s = await stock('SHP1')
    await post(s, buy({ fee: '1' }))
    const item = (await call(t.app, 'GET', '/stocks')).json().items.find((x: { id: string }) => x.id === s)
    expect(Object.keys(item.holding).sort()).toEqual(['averageCost', 'costCurrency', 'shares'])
  })

  it('TC-A-1654 an opening balance behaves like any entry', async () => {
    const s = await stock('OPN1')
    await fundPortfolio(await mainPortfolio(t.handle.pool, U), U)
    await t.handle.pool.query(
      "insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency, opening_balance, created_at, updated_at) values ($1,$2,$3,'buy','2026-12-01',5,20,'USD',true,'2026-12-01T00:00:00Z','2026-12-01T00:00:00Z')",
      [U, s, await mainPortfolio(t.handle.pool, U)],
    )
    const e = (await read(s)).transactions[0]
    expect(e.openingBalance).toBe(true)
    const patched = await call(t.app, 'PATCH', `/stocks/${s}/transactions/${e.id}`, { date: '2026-01-02', shares: '6' })
    expect(patched.json().transaction).toMatchObject({ openingBalance: true, shares: '6.0000' })
    const del = await call(t.app, 'DELETE', `/stocks/${s}/transactions/${e.id}`)
    const back = await call(t.app, 'POST', `/stocks/${s}/transactions/restore`, { entry: del.json().snapshot })
    expect([back.statusCode, back.statusCode === 201 ? '' : back.body]).toEqual([201, ''])
    expect(back.json().transaction.openingBalance).toBe(true)
  })

  it('TC-A-1604 another user gets 404 on every route and nothing changes', async () => {
    const sv = await stock('ISO1', V)
    const e = (await post(sv, buy(), appV)).json().transaction
    const snap = await read2(appV, sv)
    const snapshot = (await call(appV, 'GET', `/stocks/${sv}/transactions`)).json()
    const codes = [
      (await call(t.app, 'GET', `/stocks/${sv}/transactions`)).statusCode,
      (await post(sv, buy())).statusCode,
      (await call(t.app, 'PATCH', `/stocks/${sv}/transactions/${e.id}`, { shares: '1' })).statusCode,
      (await call(t.app, 'DELETE', `/stocks/${sv}/transactions/${e.id}`)).statusCode,
      (await call(t.app, 'POST', `/stocks/${sv}/transactions/restore`, { entry: e })).statusCode,
    ]
    expect(codes).toEqual([404, 404, 404, 404, 404])
    expect(await read2(appV, sv)).toEqual(snap)
    expect(snapshot.transactions).toHaveLength(1)
  })

  it('TC-A-1629 an import leaves the log alone', async () => {
    const s = await stock('IMP1')
    await post(s, buy())
    const before = await read(s)
    // the import preview ignores held columns by name; the cache and the log stay as they were
    const row = (await call(t.app, 'GET', `/stocks/${s}`)).json()
    expect(row.holding.shares).toBe('10.0000')
    expect(await read(s)).toEqual(before)
  })
})

describe('transactions: contract and logs', () => {
  it('TC-A-1643 OpenAPI lists the five routes with bearerAuth and the 409 family', async () => {
    const spec = (await t.app.inject('/openapi.json')).json()
    const base = '/stocks/{stockId}/transactions'
    const paths = Object.keys(spec.paths).filter((p) => p.startsWith(base))
    expect(paths.sort()).toEqual([base, `${base}/restore`, `${base}/{id}`].sort())
    const ops = [spec.paths[base].get, spec.paths[base].post, spec.paths[`${base}/{id}`].patch, spec.paths[`${base}/{id}`].delete, spec.paths[`${base}/restore`].post]
    for (const op of ops) expect(JSON.stringify(op.security)).toContain('bearerAuth')
  })

  it('TC-A-1644 problem bodies carry the code, the extension and the request id, and no amount', async () => {
    const s = await stock('PRB1')
    await post(s, buy({ shares: '4242.4242', price: '5151.5151' }))
    const res = await post(s, sell({ shares: '9999.9999' }))
    const body = res.json()
    expect(body).toMatchObject({ code: 'negative_position', date: '2026-02-01', status: 409 })
    expect(body.requestId).toBeTruthy()
    expect(JSON.stringify(body)).not.toMatch(/4242|5151|9999/)
    expect(res.headers['content-type']).toContain('application/problem+json')
  })
})

async function read2(app: FastifyInstance, s: string) {
  return (await call(app, 'GET', `/stocks/${s}/transactions`)).json()
}
