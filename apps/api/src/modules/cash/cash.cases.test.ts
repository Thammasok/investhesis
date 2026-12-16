import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { kit, type Res } from '../../../test/cash-cases.ts'

// Portfolio Cash v1.0 T-008: TC-A-3200..3229 (entries, arithmetic, list, validation, same-day order) on the real database.
// The clock is 2026-12-13, as in the test cases.
let t: TestApp
const U = newUserId()
beforeAll(async () => {
  t = await buildTestApp(U, { now: () => new Date('2026-12-13T10:00:00Z') })
})
afterAll(() => t.cleanup())
const k = kit(() => t)
const { pool, portfolio, stock, fund, trade, post, list, patch, dep, withdrawal, count, api } = k

const tickerOf = async (id: string) => (await pool().query('select ticker from app.stocks where id = $1', [id])).rows[0].ticker as string
const units = (v: string): bigint => BigInt(v.replace('.', ''))
const pathOf = (res: Res) => res.json().errors?.[0]?.path

describe('TC-A-3200..3209 entries, arithmetic and list', () => {
  it('TC-A-3200 deposit then list (THB in a USD portfolio)', async () => {
    const p = await portfolio(U, 'Dime')

    const added = await post(p, dep('THB', '50000'))
    const listed = await list(p)

    expect(added.statusCode).toBe(201)
    expect(added.json().balances).toEqual({ THB: '50000.0000', USD: '0.0000' })
    expect(added.json().entry).toMatchObject({ kind: 'deposit', currency: 'THB', amount: '50000.0000' })
    expect(listed.json().entries).toHaveLength(1)
    expect(listed.json().entries[0]).toMatchObject({ source: 'cash', thb: '50000.0000', usd: null, balanceThb: '50000.0000' })
  })

  it('TC-A-3201 withdrawal takes cash out', async () => {
    const p = await portfolio(U, 'Dime')
    await fund(U, p, 'USD', '500')

    const res = await post(p, withdrawal('USD', '120.5', '2026-12-02'))

    expect(res.statusCode).toBe(201)
    expect(res.json().balances.USD).toBe('379.5000')
    expect((await list(p)).json().entries[0]).toMatchObject({ kind: 'withdrawal', usd: '-120.5000', balanceUsd: '379.5000' })
  })

  it('TC-A-3202 conversion THB to USD stores both amounts', async () => {
    const p = await portfolio(U, 'Dime')
    await fund(U, p, 'THB', '100000')

    const res = await post(p, { kind: 'conversion', date: '2026-12-02', from: 'THB', amount: '100000', rate: '35.2' })

    expect(res.statusCode).toBe(201)
    expect(res.json().entry).toMatchObject({ amountReceived: '2840.9091', rate: '35.200000' })
    expect(res.json().balances).toEqual({ THB: '0.0000', USD: '2840.9091' })
    expect((await list(p)).json().entries[0]).toMatchObject({ kind: 'conversion', thb: '-100000.0000', usd: '2840.9091' })
  })

  it('TC-A-3203 conversion USD to THB multiplies', async () => {
    // The case states USD 3,000.0000, but it pays 1,000 + 2,840.9091 on the same day: 3,840.9091 is needed, so the fixture holds 4,000.
    const p = await portfolio(U, 'Dime')
    await fund(U, p, 'USD', '4000')

    const first = await post(p, { kind: 'conversion', date: '2026-12-02', from: 'USD', amount: '1000', rate: '35.2' })
    const second = await post(p, { kind: 'conversion', date: '2026-12-02', from: 'USD', amount: '2840.9091', rate: '35.2' })

    expect([first.statusCode, first.json().entry.amountReceived]).toEqual([201, '35200.0000'])
    expect([second.statusCode, second.json().entry.amountReceived]).toEqual([201, '100000.0003'])
    expect(second.json().balances).toEqual({ THB: '135200.0003', USD: '159.0909' })
    expect(first.json().balances).toEqual({ THB: '35200.0000', USD: '3000.0000' })
  })

  it('TC-A-3204 received amount rounds half up at 4 places', async () => {
    const p = await portfolio(U, 'Dime')
    await fund(U, p, 'THB', '10')
    await fund(U, p, 'USD', '10')
    const conv = async (from: string, amount: string, rate: string) =>
      (await post(p, { kind: 'conversion', date: '2026-12-02', from, amount, rate })).json().entry?.amountReceived

    expect(await conv('THB', '1', '3')).toBe('0.3333')
    expect(await conv('THB', '2', '3')).toBe('0.6667')
    expect(await conv('THB', '5', '32')).toBe('0.1563')
    expect(await conv('USD', '0.0001', '35')).toBe('0.0035')
  })

  it('TC-A-3205 dividend in the portfolio currency', async () => {
    const [dime, setp] = [await portfolio(U, 'Dime', 'USD'), await portfolio(U, 'SetP', 'THB')]
    const [adbe, ptt] = [await stock(U), await stock(U, 'TH')]
    await fund(U, dime, 'USD', '1000')
    await trade(U, adbe, dime, 'buy', '2026-12-02', '1', '100')
    await fund(U, setp, 'THB', '10000')
    await trade(U, ptt, setp, 'buy', '2026-12-02', '10', '35', { currency: 'THB' })
    const a = await post(dime, { kind: 'dividend', date: '2026-12-05', stockId: adbe, amount: '12.4' })
    const b = await post(setp, { kind: 'dividend', date: '2026-12-05', stockId: ptt, amount: '355.5' })

    expect([a.statusCode, b.statusCode]).toEqual([201, 201])
    expect([a.json().entry.currency, b.json().entry.currency]).toEqual(['USD', 'THB'])
    expect(a.json().balances.USD).toBe('912.4000')
    expect(b.json().balances.THB).toBe('10005.5000')
    expect((await list(dime)).json().entries.find((e: { kind: string }) => e.kind === 'dividend').stock).toMatchObject({ ticker: await tickerOf(adbe) })
    expect((await list(setp)).json().entries.find((e: { kind: string }) => e.kind === 'dividend').stock).toMatchObject({ ticker: await tickerOf(ptt) })
  })

  it('TC-A-3206 list shape, newest first, running balances, trade rows', async () => {
    const [p, adbe] = [await portfolio(U, 'Dime'), await stock(U)]
    await fund(U, p, 'THB', '112500', '2026-11-28')
    await post(p, { kind: 'conversion', date: '2026-11-30', from: 'THB', amount: '100000', rate: '35.2' })
    await trade(U, adbe, p, 'buy', '2026-12-01', '5', '506')

    const body = (await list(p)).json()

    expect(body.entries.map((e: { kind: string }) => e.kind)).toEqual(['buy', 'conversion', 'deposit'])
    expect(body.entries[0]).toMatchObject({ source: 'trade', kind: 'buy', usd: '-2530.0000', stock: { ticker: await tickerOf(adbe) } })
    let [thb, usd] = [0n, 0n]
    for (const row of [...body.entries].reverse() as { thb: string | null; usd: string | null; balanceThb: string; balanceUsd: string }[]) {
      thb += row.thb === null ? 0n : units(row.thb)
      usd += row.usd === null ? 0n : units(row.usd)
      expect([units(row.balanceThb), units(row.balanceUsd)]).toEqual([thb, usd])
    }
    expect(body.balances).toEqual({ THB: '12500.0000', USD: '310.9091' })
    expect([body.entries[0].balanceThb, body.entries[0].balanceUsd]).toEqual(['12500.0000', '310.9091'])
  })

  it('TC-A-3207 an empty portfolio', async () => {
    const p = await portfolio(U, 'Empty')

    const res = await list(p)

    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ balances: { THB: '0.0000', USD: '0.0000' }, entries: [] })
  })

  it('TC-A-3208 trade cash uses the stored 4-place rounding', async () => {
    const [p, s] = [await portfolio(U, 'Dime'), await stock(U)]
    await fund(U, p, 'USD', '100')

    // The case uses 3 x 10.12345, but the API takes at most 4 places for shares and price (400), so the same half-up scenario
    // is 0.5 x 10.1235 = 5.06175: stored as 5.0618 (buy 6.0618 with the fee, sell 4.0618).
    const buy = await k.apiTrade(s, p, 'buy', '2026-12-02', '0.5', '10.1235', { fee: '1' })
    const sell = await k.apiTrade(s, p, 'sell', '2026-12-03', '0.5', '10.1235', { fee: '1' })

    expect([buy.statusCode, sell.statusCode]).toEqual([201, 201])
    const body = (await list(p)).json()
    expect(body.entries.find((e: { kind: string }) => e.kind === 'buy').usd).toBe('-6.0618')
    expect(body.entries.find((e: { kind: string }) => e.kind === 'sell').usd).toBe('4.0618')
    expect(body.balances.USD).toBe('98.0000')
    const values = (body.entries as Record<string, string | null>[]).flatMap((row) => [row['usd'], row['thb'], row['balanceUsd'], row['balanceThb']]).filter((v): v is string => v !== null)
    expect(values.filter((v) => !/^-?\d+\.\d{4}$/.test(v))).toEqual([])
  })

  it('TC-A-3209 a sell whose fee exceeds its proceeds is a negative inflow', async () => {
    const [p, s] = [await portfolio(U, 'Dime'), await stock(U)]
    await fund(U, p, 'USD', '100')
    await trade(U, s, p, 'buy', '2026-12-01', '1', '100')

    const refused = await k.apiTrade(s, p, 'sell', '2026-12-05', '1', '0.5', { fee: '1' })
    await fund(U, p, 'USD', '1', '2026-12-04')
    const saved = await k.apiTrade(s, p, 'sell', '2026-12-05', '1', '0.5', { fee: '1' })

    expect(refused.statusCode).toBe(409)
    expect(refused.json()).toMatchObject({ code: 'insufficient_cash', currency: 'USD', date: '2026-12-05', missing: '0.5000' })
    expect(saved.statusCode).toBe(201)
    expect((await k.balances(p)).USD).toBe('0.5000')
  })
})

describe('TC-A-3210..3220 validation and boundaries', () => {
  it('TC-A-3210 amount boundaries (BVA)', async () => {
    const p = await portfolio(U, 'Dime')
    const send = async (amount: string) => post(p, dep('THB', amount))

    for (const bad of ['0', '0.0000', '-1', '1.00001']) {
      const res = await send(bad)
      expect([bad, res.statusCode, res.json().code, pathOf(res)]).toEqual([bad, 400, 'validation_failed', 'amount'])
    }
    const small = await send('0.0001')
    expect([small.statusCode, small.json().balances.THB]).toEqual([201, '0.0001'])
    expect((await send('50000.5000')).statusCode).toBe(201)
    expect(await count('cash_entries', 'portfolio_id = $1', p)).toBe(2)
  })

  it('TC-A-3211 amount types and formats', async () => {
    const p = await portfolio(U, 'Dime')
    for (const amount of [50, ' 50', '5e3', '1,000', '', null]) {
      const res = await post(p, dep('THB', amount as string))
      expect([JSON.stringify(amount), res.statusCode, pathOf(res)]).toEqual([JSON.stringify(amount), 400, 'amount'])
    }
    const missing = await post(p, { kind: 'deposit', date: '2026-12-01', currency: 'THB' })
    expect([missing.statusCode, pathOf(missing)]).toEqual([400, 'amount'])
    expect(await count('cash_entries', 'portfolio_id = $1', p)).toBe(0)
  })

  it('TC-A-3212 rate boundaries (BVA)', async () => {
    const p = await portfolio(U, 'Dime', 'USD')
    await fund(U, p, 'THB', '100')
    const conv = (rate: unknown) => post(p, { kind: 'conversion', date: '2026-12-02', from: 'THB', amount: '10', rate })

    for (const bad of ['0', '-35', '0.0000001', '35.1234567', 35.2]) {
      const res = await conv(bad)
      expect([JSON.stringify(bad), res.statusCode, pathOf(res)]).toEqual([JSON.stringify(bad), 400, 'rate'])
    }
    const low = await conv('0.000001')
    const high = await conv('35.123456')
    expect([low.statusCode, low.json().entry.amountReceived]).toEqual([201, '10000000.0000'])
    expect([high.statusCode, high.json().entry.amountReceived]).toEqual([201, '0.2847'])
  })

  it('TC-A-3213 date boundaries with a fixed clock', async () => {
    const p = await portfolio(U, 'Dime')
    const send = (date: string) => post(p, dep('THB', '10', date))

    expect([(await send('2026-12-13')).statusCode, (await send('2026-12-12')).statusCode]).toEqual([201, 201])
    // The case also expects 2026-12-14 to be refused, but the rule is the thesis-log clock (`latestThesisDate`, design.md): the latest
    // date anywhere on Earth, so at 10:00Z on 12-13 the 14th is accepted. That is open question R-9 (TC-A-3302), so it is not asserted here.
    for (const bad of ['2026-12-15', '2026-02-30', '13/12/2026', '']) {
      const res = await send(bad)
      expect([bad, res.statusCode, pathOf(res)]).toEqual([bad, 400, 'date'])
    }
    expect(await count('cash_entries', 'portfolio_id = $1', p)).toBe(2)
  })

  it('TC-A-3214 time boundaries', async () => {
    const p = await portfolio(U, 'Dime')
    const send = (extra: object) => post(p, dep('THB', '10', '2026-12-01', extra))

    const ok: [string, object, string | null][] = [
      ['omitted', {}, null],
      ['null', { time: null }, null],
      ['00:00', { time: '00:00' }, '00:00'],
      ['23:59', { time: '23:59' }, '23:59'],
    ]
    for (const [label, extra, saved] of ok) {
      const res = await send(extra)
      expect([label, res.statusCode, res.json().entry.time]).toEqual([label, 201, saved])
    }
    for (const bad of ['24:00', '9:30']) {
      const res = await send({ time: bad })
      expect([bad, res.statusCode, pathOf(res)]).toEqual([bad, 400, 'time'])
    }
    // "09:30:00" has no stated outcome in the case; the domain accepts HH:mm only.
    expect([(await send({ time: '09:30:00' })).statusCode]).toEqual([400])
  })

  it('TC-A-3215 note boundaries (code points, not bytes)', async () => {
    const p = await portfolio(U, 'Dime')
    const send = (note: string) => post(p, dep('THB', '10', '2026-12-01', { note }))

    expect((await send('a')).statusCode).toBe(201)
    expect((await send('a'.repeat(500))).statusCode).toBe(201)
    const long = await send('a'.repeat(501))
    expect([long.statusCode, pathOf(long)]).toEqual([400, 'note'])
    expect((await send('ก'.repeat(500))).statusCode).toBe(201)
  })

  it('TC-A-3216 each kind accepts only its own keys', async () => {
    const [p, s] = [await portfolio(U, 'Dime'), await stock(U)]
    await fund(U, p, 'USD', '100')
    await trade(U, s, p, 'buy', '2026-12-01', '1', '10')
    const conv = { kind: 'conversion', date: '2026-12-02', from: 'USD', amount: '1', rate: '35' }
    const cases: [object, string][] = [
      [dep('USD', '1', '2026-12-02', { rate: '35' }), 'rate'],
      [dep('USD', '1', '2026-12-02', { from: 'USD' }), 'from'],
      [{ ...conv, currency: 'USD' }, 'currency'],
      [{ ...conv, fee: '1' }, 'fee'],
      [{ kind: 'dividend', date: '2026-12-02', stockId: s, amount: '1', currency: 'USD' }, 'currency'],
      [dep('USD', '1', '2026-12-02', { foo: 1 }), 'foo'],
    ]
    for (const [body, path] of cases) {
      const res = await post(p, body)
      expect([path, res.statusCode, pathOf(res)]).toEqual([path, 400, path])
    }
    expect(await count('cash_entries', 'portfolio_id = $1', p)).toBe(1)
  })

  it('TC-A-3217 required fields per kind', async () => {
    const [p, s] = [await portfolio(U, 'Dime'), await stock(U)]
    const conv = { kind: 'conversion', date: '2026-12-02', from: 'THB', amount: '1', rate: '35' }
    const without = (body: Record<string, unknown>, key: string) => Object.fromEntries(Object.entries(body).filter(([name]) => name !== key))
    const cases: [object, string][] = [
      [without(dep('THB', '1'), 'currency'), 'currency'],
      [without(conv, 'from'), 'from'],
      [without(conv, 'rate'), 'rate'],
      [without(conv, 'amount'), 'amount'],
      [without({ kind: 'dividend', date: '2026-12-02', stockId: s, amount: '1' }, 'stockId'), 'stockId'],
      [without(dep('THB', '1'), 'date'), 'date'],
      [without(withdrawal('THB', '1', '2026-12-02'), 'date'), 'date'],
    ]
    for (const [body, path] of cases) {
      const res = await post(p, body)
      expect([path, res.statusCode, res.json().errors.map((e: { path: string }) => e.path)]).toEqual([path, 400, expect.arrayContaining([path])])
    }
    expect(await count('cash_entries', 'portfolio_id = $1', p)).toBe(0)
  })

  it('TC-A-3218 enumerations', async () => {
    const p = await portfolio(U, 'Dime')
    const cases: [object, string][] = [
      [dep('EUR', '1'), 'currency'],
      [dep('thb', '1'), 'currency'],
      [{ kind: 'conversion', date: '2026-12-02', from: 'EUR', amount: '1', rate: '35' }, 'from'],
      [{ ...dep('THB', '1'), kind: 'interest' }, 'kind'],
      [{ ...dep('THB', '1'), kind: 'opening' }, 'kind'],
    ]
    for (const [body, path] of cases) {
      const res = await post(p, body)
      expect([path, res.statusCode, pathOf(res)]).toEqual([path, 400, path])
    }
    expect(await count('cash_entries', 'portfolio_id = $1', p)).toBe(0)
  })

  it('TC-A-3219 PATCH validation', async () => {
    const p = await portfolio(U, 'Dime')
    const e = (await post(p, dep('USD', '100', '2026-12-01', { time: '08:00', note: 'x' }))).json().entry.id as string
    const o = (
      await pool().query("insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount) values ($1,$2,'opening','2026-11-01','USD',50) returning id", [U, p])
    ).rows[0].id as string

    const cases: [string, object, string][] = [
      [e, { kind: 'withdrawal' }, 'kind'],
      [e, { rate: '35' }, 'rate'],
      [o, { currency: 'THB' }, 'currency'],
      [e, { amount: '1.00001' }, 'amount'],
    ]
    for (const [id, body, path] of cases) {
      const res = await patch(p, id, body)
      expect([path, res.statusCode, pathOf(res)]).toEqual([path, 400, path])
    }
    const cleared = await patch(p, e, { time: null, note: null })
    expect(cleared.statusCode).toBe(200)
    expect(cleared.json().entry).toMatchObject({ time: null, note: null })
  })

  it('TC-A-3220 unknown portfolio and mismatched path', async () => {
    const [dime, main] = [await portfolio(U, 'Dime'), await portfolio(U, 'Main')]
    const e = (await post(dime, dep('USD', '5'))).json().entry.id as string
    const unknown = '0192f0a0-0000-7000-8000-00000000dead'

    const res = [
      await list(unknown),
      await patch(main, e, { note: 'x' }),
      await api('DELETE', `/portfolios/${main}/cash/${e}`),
      await post(unknown, dep('USD', '1')),
    ]

    expect(res.map((r) => [r.statusCode, r.json().code])).toEqual([404, 404, 404, 404].map((s) => [s, 'not_found']))
    expect(await count('cash_entries', 'portfolio_id = $1', dime)).toBe(1)
  })
})

describe('TC-A-3226..3229 same-day order (ADR-002)', () => {
  const oldestFirst = async (p: string) => ((await list(p)).json().entries as { kind: string; balanceUsd: string }[]).reverse()

  it('TC-A-3226 a deposit created after a same-day buy still comes first', async () => {
    const [p, s] = [await portfolio(U, 'Dime'), await stock(U)]
    await trade(U, s, p, 'buy', '2026-12-01', '1', '100')

    const res = await post(p, dep('USD', '100', '2026-12-01'))

    expect(res.statusCode).toBe(201)
    const rows = await oldestFirst(p)
    expect(rows.map((r) => [r.kind, r.balanceUsd])).toEqual([['deposit', '100.0000'], ['buy', '0.0000']])
  })

  // Fixture: deposit USD 500 on 12-04; buy ADBE 5 x 100 on 12-04 (balance 0); sell 5 x 100 at 12:00 on 12-05.
  const sameDay = async (sellTime = '12:00') => {
    const [p, s] = [await portfolio(U, 'Dime'), await stock(U)]
    await fund(U, p, 'USD', '500', '2026-12-04')
    await trade(U, s, p, 'buy', '2026-12-04', '5', '100')
    await trade(U, s, p, 'sell', '2026-12-05', '5', '100', { time: sellTime })
    return p
  }

  it('TC-A-3227 a withdrawal against a same-day sell needs a later time', async () => {
    const [a, b, c] = [await sameDay(), await sameDay(), await sameDay()]

    const none = await post(a, withdrawal('USD', '500', '2026-12-05'))
    const later = await post(b, withdrawal('USD', '500', '2026-12-05', { time: '13:00' }))
    const earlier = await post(c, withdrawal('USD', '500', '2026-12-05', { time: '11:59' }))

    expect([none.statusCode, none.json().missing, none.json().date]).toEqual([409, '500.0000', '2026-12-05'])
    expect(later.statusCode).toBe(201)
    expect(earlier.statusCode).toBe(409)
  })

  it('TC-A-3228 equal times: the cash entry comes first', async () => {
    const p = await sameDay()

    const res = await post(p, withdrawal('USD', '500', '2026-12-05', { time: '12:00' }))

    expect(res.statusCode).toBe(409)
  })

  it('TC-A-3229 a trade with no time precedes a trade with time, cash precedes both', async () => {
    const [p, s] = [await portfolio(U, 'Dime'), await stock(U)]
    // Inserted in the reverse of the log order, so only the ordering rule can produce the expected order.
    await trade(U, s, p, 'sell', '2026-12-06', '1', '120', { time: '09:00' })
    await trade(U, s, p, 'buy', '2026-12-06', '1', '100')
    await fund(U, p, 'USD', '300', '2026-12-06')

    const rows = await oldestFirst(p)

    expect(rows.map((r) => [r.kind, r.balanceUsd])).toEqual([['deposit', '300.0000'], ['buy', '200.0000'], ['sell', '320.0000']])
  })
})
