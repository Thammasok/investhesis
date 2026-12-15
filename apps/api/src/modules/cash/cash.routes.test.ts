import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

// Portfolio Cash v1.0 T-003: the five cash routes on the real database.
let clock = new Date('2026-12-13T10:00:00Z')
const logs: string[] = []
let t: TestApp
const U = newUserId()
const V = newUserId()
beforeAll(async () => {
  t = await buildTestApp(U, { now: () => clock, logStream: { write: (l: string) => void logs.push(l) } })
})
afterAll(() => t.cleanup())

const pool = () => t.handle.pool
const call = (app: FastifyInstance, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const portfolio = async (user: string, name: string, currency: 'USD' | 'THB' | null = 'USD'): Promise<string> =>
  (await pool().query('insert into app.portfolios (user_id, name, name_key, currency) values ($1,$2,$3,$4) returning id', [user, name, name.toLowerCase(), currency])).rows[0].id
const buy = (user: string, stockId: string, portfolioId: string, date: string, shares: string, price: string, currency = 'USD') =>
  pool().query(
    "insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency) values ($1,$2,$3,'buy',$4,$5,$6,$7)",
    [user, stockId, portfolioId, date, shares, price, currency],
  )
const fund = (user: string, portfolioId: string, currency: string, amount: string, date = '2026-01-01') =>
  pool().query("insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount) values ($1,$2,'deposit',$3,$4,$5)", [user, portfolioId, date, currency, amount])
const deposit = (currency: string, amount: string, date = '2026-12-01') => ({ kind: 'deposit', date, currency, amount })
const post = (pid: string, body: unknown, app = t.app) => call(app, 'POST', `/portfolios/${pid}/cash`, body)
const list = (pid: string, app = t.app) => call(app, 'GET', `/portfolios/${pid}/cash`)
const stringsOf = (v: unknown): string[] =>
  typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(stringsOf) : v !== null && typeof v === 'object' ? Object.values(v).flatMap(stringsOf) : []
const rowsOf = async (pid: string) => (await pool().query('select count(*)::int n from app.cash_entries where portfolio_id = $1', [pid])).rows[0].n as number

describe('cash routes: add and list', () => {
  it('TC-U-3220 a deposit is added and listed with running balances', async () => {
    const p = await portfolio(U, 'Deposit')

    const added = await post(p, deposit('THB', '50000'))
    const listed = await list(p)

    expect(added.statusCode).toBe(201)
    expect(added.json().balances).toEqual({ THB: '50000.0000', USD: '0.0000' })
    expect(added.json().entry).toMatchObject({ kind: 'deposit', currency: 'THB', amount: '50000.0000', portfolioId: p, stockId: null, rate: null, amountReceived: null })
    expect(listed.json().balances).toEqual({ THB: '50000.0000', USD: '0.0000' })
    expect(listed.json().entries).toHaveLength(1)
    expect(listed.json().entries[0]).toMatchObject({ source: 'cash', kind: 'deposit', thb: '50000.0000', usd: null, balanceThb: '50000.0000', balanceUsd: '0.0000', stock: null })
  })

  it('TC-U-3221 a withdrawal past the balance is refused and writes nothing', async () => {
    const p = await portfolio(U, 'Withdraw')
    await post(p, deposit('THB', '50000'))

    const res = await post(p, { kind: 'withdrawal', date: '2026-12-02', currency: 'THB', amount: '60000' })

    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ code: 'insufficient_cash', portfolioId: p, currency: 'THB', date: '2026-12-02', missing: '10000.0000' })
    expect((await list(p)).json().entries).toHaveLength(1)
  })

  it('TC-U-3222 a conversion stores the received amount and moves both balances', async () => {
    const p = await portfolio(U, 'Convert')
    await post(p, deposit('THB', '100000'))

    const res = await post(p, { kind: 'conversion', date: '2026-12-02', from: 'THB', amount: '100000', rate: '35.2' })

    expect(res.statusCode).toBe(201)
    expect(res.json().entry).toMatchObject({ kind: 'conversion', currency: 'THB', amount: '100000.0000', rate: '35.200000', amountReceived: '2840.9091' })
    expect(res.json().balances).toEqual({ THB: '0.0000', USD: '2840.9091' })
    const back = await post(p, { kind: 'conversion', date: '2026-12-03', from: 'USD', amount: '100', rate: '35.2' })
    expect([back.json().entry.amountReceived, back.json().balances]).toEqual(['3520.0000', { THB: '3520.0000', USD: '2740.9091' }])
  })

  it('TC-U-3225 dividends: a traded stock in the portfolio currency; other stocks and unset currencies are refused', async () => {
    const p = await portfolio(U, 'Dividends')
    const q = await portfolio(U, 'NoCurrency', null)
    const [adbe, ko] = [await seedStock(t.handle, U, 'CDV01'), await seedStock(t.handle, U, 'CDV02')]
    await fund(U, p, 'USD', '2000')
    await buy(U, adbe, p, '2026-01-10', '1', '1000')

    const ok = await post(p, { kind: 'dividend', date: '2026-12-01', stockId: adbe, amount: '12.4' })
    const notHeld = await post(p, { kind: 'dividend', date: '2026-12-01', stockId: ko, amount: '5' })
    const unset = await post(q, { kind: 'dividend', date: '2026-12-01', stockId: adbe, amount: '5' })

    expect([ok.statusCode, notHeld.statusCode, unset.statusCode]).toEqual([201, 409, 409])
    expect(ok.json().entry).toMatchObject({ kind: 'dividend', currency: 'USD', stockId: adbe, amount: '12.4000' })
    expect(ok.json().balances.USD).toBe('1012.4000')
    expect(notHeld.json().code).toBe('dividend_stock_not_in_portfolio')
    expect(unset.json().code).toBe('portfolio_currency_unset')
    expect((await list(p)).json().entries.find((e: { kind: string }) => e.kind === 'dividend').stock).toMatchObject({ id: adbe, ticker: 'CDV01' })
  })

  it('validation: strict bodies, the date rule, opening refused', async () => {
    const p = await portfolio(U, 'Validate')
    const bad = async (body: unknown) => {
      const res = await post(p, body)
      return [res.statusCode, res.json().code, res.json().errors?.[0]?.path]
    }
    expect(await bad({ ...deposit('USD', '10'), rate: '1' })).toEqual([400, 'validation_failed', 'rate'])
    expect(await bad({ ...deposit('USD', '0') })).toEqual([400, 'validation_failed', 'amount'])
    expect(await bad({ ...deposit('USD', '10', '2026-12-30') })).toEqual([400, 'validation_failed', 'date'])
    expect(await bad({ kind: 'opening', date: '2026-12-01', currency: 'USD', amount: '10' })).toEqual([400, 'validation_failed', 'kind'])
    expect(await bad({ ...deposit('USD', '10'), note: `a${'\u0000'}b` })).toEqual([400, 'validation_failed', 'note'])
    expect(await rowsOf(p)).toBe(0)
  })
})

describe('cash routes: delete, restore, edit', () => {
  it('TC-U-3223 deleting a deposit that a later buy needs is refused', async () => {
    const p = await portfolio(U, 'Needed')
    const s = await seedStock(t.handle, U, 'CND01')
    const dep = (await post(p, deposit('USD', '1000'))).json().entry.id
    await buy(U, s, p, '2026-12-10', '1', '800')

    const res = await call(t.app, 'DELETE', `/portfolios/${p}/cash/${dep}`)

    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ code: 'insufficient_cash', currency: 'USD', date: '2026-12-10', missing: '800.0000' })
    expect(await rowsOf(p)).toBe(1)
  })

  it('TC-U-3224 delete then restore (Undo), and a second restore is refused', async () => {
    const p = await portfolio(U, 'Undo', 'THB')
    await post(p, deposit('THB', '10'))
    const b = (await post(p, deposit('THB', '20', '2026-12-02'))).json().entry

    const removed = await call(t.app, 'DELETE', `/portfolios/${p}/cash/${b.id}`)
    const restored = await call(t.app, 'POST', `/portfolios/${p}/cash/restore`, { entry: removed.json().snapshot })
    const again = await call(t.app, 'POST', `/portfolios/${p}/cash/restore`, { entry: removed.json().snapshot })

    expect(removed.statusCode).toBe(200)
    expect(removed.json().snapshot).toMatchObject({ id: b.id, seq: b.seq, amount: '20.0000' })
    expect(removed.json().balances.THB).toBe('10.0000')
    expect(restored.statusCode).toBe(201)
    expect(restored.json().entry).toMatchObject({ id: b.id, seq: b.seq, createdAt: b.createdAt })
    expect(restored.json().balances.THB).toBe('30.0000')
    expect([again.statusCode, again.json().code]).toEqual([409, 'cash_entry_exists'])
  })

  it('TC-U-3227 a patch writes only on change and is checked again', async () => {
    const p = await portfolio(U, 'Patch')
    const s = await seedStock(t.handle, U, 'CPT01')
    clock = new Date('2026-12-13T10:00:00Z')
    const dep = (await post(p, deposit('USD', '1000'))).json().entry
    await buy(U, s, p, '2026-12-10', '1', '800')
    clock = new Date('2026-12-13T11:00:00Z')

    const same = await call(t.app, 'PATCH', `/portfolios/${p}/cash/${dep.id}`, { amount: '1000.0000' })
    const smaller = await call(t.app, 'PATCH', `/portfolios/${p}/cash/${dep.id}`, { amount: '700' })
    const note = await call(t.app, 'PATCH', `/portfolios/${p}/cash/${dep.id}`, { note: 'salary' })

    expect([same.statusCode, same.json().entry.updatedAt]).toEqual([200, dep.updatedAt])
    expect([smaller.statusCode, smaller.json().code, smaller.json().missing]).toEqual([409, 'insufficient_cash', '100.0000'])
    expect(note.statusCode).toBe(200)
    expect(note.json().entry.note).toBe('salary')
    expect(note.json().entry.updatedAt).toBe('2026-12-13T11:00:00.000Z')
    clock = new Date('2026-12-13T10:00:00Z')
  })

  it('a conversion edit recomputes the received amount, and a patch carries only the fields of its own kind', async () => {
    const p = await portfolio(U, 'EditConv', 'THB')
    await post(p, deposit('THB', '100000'))
    const conv = (await post(p, { kind: 'conversion', date: '2026-12-02', from: 'THB', amount: '70400', rate: '35.2' })).json().entry

    const edited = await call(t.app, 'PATCH', `/portfolios/${p}/cash/${conv.id}`, { rate: '35' })
    const wrong = await call(t.app, 'PATCH', `/portfolios/${p}/cash/${conv.id}`, { stockId: conv.id })

    expect(edited.json().entry).toMatchObject({ rate: '35.000000', amountReceived: '2011.4286' })
    expect([wrong.statusCode, wrong.json().errors[0].path]).toEqual([400, 'stockId'])
  })
})

describe('cash routes: edge cases', () => {
  it('a conversion that would receive nothing is refused, and so is a restore of a malformed snapshot', async () => {
    const p = await portfolio(U, 'Edges', 'THB')
    await post(p, deposit('THB', '10'))
    const tiny = await post(p, { kind: 'conversion', date: '2026-12-02', from: 'THB', amount: '0.0001', rate: '35' })
    const snap = (await call(t.app, 'DELETE', `/portfolios/${p}/cash/${(await list(p)).json().entries[0].id}`)).json().snapshot
    const paths = async (entry: unknown) => (await call(t.app, 'POST', `/portfolios/${p}/cash/restore`, entry === undefined ? {} : { entry })).json().errors?.map((e: { path: string }) => e.path)

    expect([tiny.statusCode, tiny.json().errors[0].path]).toEqual([400, 'amount'])
    expect(await paths(undefined)).toEqual(['entry'])
    expect(await paths({ ...snap, bad: 1 })).toEqual(['entry.bad'])
    expect(await paths({ ...snap, portfolioId: snap.id })).toEqual(['entry.portfolioId'])
    expect(await paths({ ...snap, kind: 'bonus' })).toEqual(['entry.kind'])
    expect(await paths({ ...snap, amount: '0' })).toEqual(['entry.amount'])
  })

  it('an opening entry is restored with its kind, and a dividend whose stock is gone comes back without it', async () => {
    const p = await portfolio(U, 'Opening', 'THB')
    // created_at is set explicitly: the column default is the real clock, which the test clock (2026-12-13) is behind.
    await pool().query("insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount, created_at, updated_at) values ($1,$2,'opening','2026-01-01','THB',500,'2026-12-01','2026-12-01')", [U, p])
    const open = (await list(p)).json().entries[0]

    const removed = await call(t.app, 'DELETE', `/portfolios/${p}/cash/${open.id}`)
    const back = await call(t.app, 'POST', `/portfolios/${p}/cash/restore`, { entry: removed.json().snapshot })

    expect([back.statusCode, back.json().entry.kind, back.json().entry.amount]).toEqual([201, 'opening', '500.0000'])
    const patched = await call(t.app, 'PATCH', `/portfolios/${p}/cash/${open.id}`, { amount: '600', note: 'start' })
    expect([patched.json().entry.amount, patched.json().entry.note]).toEqual(['600.0000', 'start'])

    const q = await portfolio(U, 'Gone')
    const s = await seedStock(t.handle, U, 'CGN01')
    await fund(U, q, 'USD', '100')
    await buy(U, s, q, '2026-01-10', '1', '10')
    const div = (await post(q, { kind: 'dividend', date: '2026-12-01', stockId: s, amount: '3' })).json().entry
    const snap = (await call(t.app, 'DELETE', `/portfolios/${q}/cash/${div.id}`)).json().snapshot
    await pool().query('delete from app.stocks where id = $1', [s])
    const again = await call(t.app, 'POST', `/portfolios/${q}/cash/restore`, { entry: snap })
    expect([again.statusCode, again.json().entry.stockId, again.json().entry.stock]).toEqual([201, null, null])
  })
})

describe('cash routes: isolation, limits and races', () => {
  it('TC-U-3226 another investor sees only 404', async () => {
    const p = await portfolio(U, 'Private')
    const e = (await post(p, deposit('USD', '5'))).json().entry.id
    const b = await t.appFor(V)
    const bp = await portfolio(V, 'Theirs')
    const aStock = await seedStock(t.handle, U, 'CIS01')

    const codes = (
      await Promise.all([
        list(p, b),
        call(b, 'PATCH', `/portfolios/${p}/cash/${e}`, { note: 'x' }),
        call(b, 'DELETE', `/portfolios/${p}/cash/${e}`),
        post(p, deposit('USD', '1'), b),
        post(bp, { kind: 'dividend', date: '2026-12-01', stockId: aStock, amount: '1' }, b),
      ])
    ).map((r) => r.statusCode)

    expect(codes).toEqual([404, 404, 404, 404, 404])
    expect(await rowsOf(p)).toBe(1)
    expect(await rowsOf(bp)).toBe(0)
  })

  it('TC-U-3228 the limit of 5,000 entries and two parallel withdrawals', async () => {
    const full = await portfolio(U, 'Full')
    await pool().query(
      "insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount) select $1, $2, 'deposit', date '2026-01-01', 'USD', 1 from generate_series(1, 5000)",
      [U, full],
    )
    const race = await portfolio(U, 'Race', 'THB')
    await post(race, deposit('THB', '100'))

    const over = await post(full, deposit('USD', '1'))
    const both = await Promise.all([1, 2].map(() => post(race, { kind: 'withdrawal', date: '2026-12-02', currency: 'THB', amount: '60' })))

    expect([over.statusCode, over.json().code, over.json().limit]).toEqual([409, 'cash_entry_limit', 5000])
    expect(both.map((r) => r.statusCode).sort()).toEqual([201, 409])
    expect(both.find((r) => r.statusCode === 409)?.json().code).toBe('insufficient_cash')
    expect((await list(race)).json().balances.THB).toBe('40.0000')
  })
})

describe('cash routes: contract and privacy', () => {
  it('the five routes are in the OpenAPI spec behind bearerAuth', async () => {
    const spec = (await t.app.inject({ method: 'GET', url: '/openapi.json' })).json()
    const ops = [
      ['get', '/portfolios/{id}/cash'],
      ['post', '/portfolios/{id}/cash'],
      ['patch', '/portfolios/{id}/cash/{entryId}'],
      ['delete', '/portfolios/{id}/cash/{entryId}'],
      ['post', '/portfolios/{id}/cash/restore'],
    ] as const
    for (const [method, path] of ops) expect({ op: `${method} ${path}`, security: spec.paths[path]?.[method]?.security }).toEqual({ op: `${method} ${path}`, security: [{ bearerAuth: [] }] })
  })

  it('no amount, rate, note or balance reaches a log line', async () => {
    const p = await portfolio(U, 'Logs', 'THB')
    logs.length = 0

    const a = await post(p, { ...deposit('THB', '123456.7891'), note: 'SENTINEL-NOTE-77' })
    await post(p, { kind: 'conversion', date: '2026-12-02', from: 'THB', amount: '4242.4242', rate: '35.123456', note: 'SENTINEL-NOTE-78' })
    await post(p, { kind: 'withdrawal', date: '2026-12-03', currency: 'THB', amount: '999999999', note: 'SENTINEL-NOTE-79' })
    const snap = (await call(t.app, 'DELETE', `/portfolios/${p}/cash/${a.json().entry.id}`)).json().snapshot
    await call(t.app, 'POST', `/portfolios/${p}/cash/restore`, { entry: snap })
    await list(p)

    expect(logs.length).toBeGreaterThan(0)
    // Only string values count: a number such as responseTime (1.67349999999999) can contain any run of digits by chance.
    const texts = logs.flatMap((l) => stringsOf(JSON.parse(l)))
    for (const secret of ['123456.7891', '4242.4242', '35.123456', '999999999', 'SENTINEL-NOTE']) expect({ secret, texts: texts.filter((x) => x.includes(secret)) }).toEqual({ secret, texts: [] })
  })
})
