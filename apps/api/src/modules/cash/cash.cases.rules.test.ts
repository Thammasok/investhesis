import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { kit, type Res } from '../../../test/cash-cases.ts'

// Portfolio Cash v1.0 T-008: TC-A-3230..3248, decision table 1 (the balance rule for cash entries), on the real database.
let clock = new Date('2026-12-13T10:00:00Z')
let t: TestApp
const U = newUserId()
beforeAll(async () => {
  t = await buildTestApp(U, { now: () => clock })
})
afterAll(() => t.cleanup())
const k = kit(() => t)
const { pool, portfolio, stock, fund, trade, post, list, patch, del, restore, dep, withdrawal, count, f1, f2, apiTrade, balances } = k

const short = (res: Res) => {
  const b = res.json()
  return { status: res.statusCode, code: b.code, currency: b.currency, date: b.date, missing: b.missing }
}
const refused = (currency: string, date: string, missing: string) => ({ status: 409, code: 'insufficient_cash', currency, date, missing })
const conv = (from: string, amount: string, rate: string, date = '2026-12-05') => ({ kind: 'conversion', date, from, amount, rate })

describe('TC-A-3230..3236 deposits and withdrawals', () => {
  it('TC-A-3230 D1 delete the deposit a later buy needs', async () => {
    const { p, deposit } = await f1(U)

    const res = await del(p, deposit)

    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ portfolioId: p, ...refused('USD', '2026-12-10', '800.0000') })
    expect(await count('cash_entries', 'id = $1', deposit)).toBe(1)
    expect((await balances(p)).USD).toBe('200.0000')
  })

  it('TC-A-3231 D2 delete a deposit after the buy', async () => {
    const { p } = await f1(U)
    const later = (await post(p, dep('USD', '500', '2026-12-11'))).json().entry.id

    const res = await del(p, later)

    expect(res.statusCode).toBe(200)
    expect(res.json().balances.USD).toBe('200.0000')
    expect(res.json().snapshot).toMatchObject({ id: later, amount: '500.0000' })
  })

  it('TC-A-3232 D3, D4 edit the amount', async () => {
    const { p, deposit } = await f1(U)

    const down = await patch(p, deposit, { amount: '700' })
    const up = await patch(p, deposit, { amount: '1500' })

    expect(short(down)).toEqual(refused('USD', '2026-12-10', '100.0000'))
    expect(up.statusCode).toBe(200)
    expect(up.json().balances.USD).toBe('700.0000')
  })

  it('TC-A-3233 D5, D6 edit the date', async () => {
    const { p, deposit } = await f1(U)

    const past = await patch(p, deposit, { date: '2026-12-11' })
    const stays = await patch(p, deposit, { date: '2026-12-09' })

    expect(short(past)).toEqual(refused('USD', '2026-12-10', '800.0000'))
    expect(stays.statusCode).toBe(200)
    expect(stays.json().entry.date).toBe('2026-12-09')
  })

  it('TC-A-3234 D8, D9, D9b withdrawal before the buy', async () => {
    const { p } = await f1(U)

    const big = await post(p, withdrawal('USD', '300', '2026-12-05'))
    const unit = await post(p, withdrawal('USD', '200.0001', '2026-12-05'))
    const exact = await post(p, withdrawal('USD', '200', '2026-12-05'))

    expect(short(big)).toEqual(refused('USD', '2026-12-10', '100.0000'))
    expect(short(unit)).toEqual(refused('USD', '2026-12-10', '0.0001'))
    expect(exact.statusCode).toBe(201)
    expect(exact.json().balances.USD).toBe('0.0000')
  })

  it('TC-A-3235 D10 withdrawal after the buy', async () => {
    const { p } = await f1(U)

    const unit = await post(p, withdrawal('USD', '200.0001', '2026-12-11'))
    const exact = await post(p, withdrawal('USD', '200', '2026-12-11'))

    expect(short(unit)).toEqual(refused('USD', '2026-12-11', '0.0001'))
    expect(exact.statusCode).toBe(201)
    expect(exact.json().balances.USD).toBe('0.0000')
  })

  it('TC-A-3236 D11 edit a withdrawal', async () => {
    const { p } = await f1(U)
    const w = (await post(p, withdrawal('USD', '150', '2026-12-11'))).json().entry.id

    const up = await patch(p, w, { amount: '200.0001' })
    const down = await patch(p, w, { amount: '100' })

    expect(short(up)).toEqual(refused('USD', '2026-12-11', '0.0001'))
    expect(down.statusCode).toBe(200)
    expect(down.json().balances.USD).toBe('100.0000')
  })
})

describe('TC-A-3237 restore of a withdrawal', () => {
  it('TC-A-3237 D12 delete then restore a withdrawal after the cash was spent', async () => {
    const [p, s] = [await portfolio(U, 'Dime'), await stock(U)]
    await fund(U, p, 'USD', '1000')
    const w = (await post(p, withdrawal('USD', '200', '2026-12-05'))).json().entry.id
    await trade(U, s, p, 'buy', '2026-12-10', '1', '800')

    const removed = await del(p, w)
    const spent = await apiTrade(s, p, 'buy', '2026-12-12', '1', '200')
    const back = await restore(p, removed.json().snapshot)

    expect([removed.statusCode, removed.json().balances.USD]).toEqual([200, '200.0000'])
    expect(spent.statusCode).toBe(201)
    expect(short(back)).toEqual(refused('USD', '2026-12-12', '200.0000'))
    expect(await count('cash_entries', 'id = $1', w)).toBe(0)
  })
})

describe('TC-A-3238..3242 conversions', () => {
  it('TC-A-3238 D13 conversion that pays THB', async () => {
    const p = await portfolio(U, 'Dime')
    await fund(U, p, 'THB', '35200')

    const over = await post(p, conv('THB', '35201', '35.2'))
    const exact = await post(p, conv('THB', '35200', '35.2'))

    expect(short(over)).toEqual(refused('THB', '2026-12-05', '1.0000'))
    expect([exact.statusCode, exact.json().balances]).toEqual([201, { THB: '0.0000', USD: '1000.0000' }])
  })

  it('TC-A-3239 D14 conversion that pays USD before a buy', async () => {
    const { p } = await f1(U)

    const big = await post(p, conv('USD', '300', '35'))
    const ok = await post(p, conv('USD', '200', '35'))

    expect(short(big)).toEqual(refused('USD', '2026-12-10', '100.0000'))
    expect([ok.statusCode, ok.json().balances]).toEqual([201, { THB: '7000.0000', USD: '0.0000' }])
  })

  it('TC-A-3240 D15 delete the conversion that funded a buy', async () => {
    const { p, conv: id } = await f2(U)

    const res = await del(p, id)

    expect(short(res)).toEqual(refused('USD', '2026-12-10', '800.0000'))
    expect(await count('cash_entries', 'id = $1', id)).toBe(1)
  })

  it('TC-A-3241 D16 edit the rate', async () => {
    const { p, conv: id } = await f2(U)

    const low = await patch(p, id, { rate: '45' })
    const exact = await patch(p, id, { rate: '44' })
    const high = await patch(p, id, { rate: '30' })

    expect(short(low)).toEqual(refused('USD', '2026-12-10', '17.7778'))
    expect([exact.statusCode, exact.json().entry.amountReceived]).toEqual([200, '800.0000'])
    expect([high.statusCode, high.json().entry.amountReceived]).toEqual([200, '1173.3333'])
  })

  it('TC-A-3242 D17 edit the amount and direction of a conversion', async () => {
    const { p, conv: id } = await f2(U)

    const amount = await patch(p, id, { amount: '35300' })
    const from = await patch(p, id, { from: 'USD' })

    expect(amount.statusCode).toBe(409)
    expect(amount.json()).toMatchObject({ code: 'insufficient_cash', currency: 'THB', missing: '100.0000' })
    expect(from.statusCode).toBe(409)
    expect(from.json()).toMatchObject({ code: 'insufficient_cash', currency: 'USD' })
  })
})

describe('TC-A-3243..3248 dividends, opening, restore, no-op', () => {
  // F3: deposit USD 800 on 12-01; buy ADBE 1 x 800 on 12-02; dividend USD 200 on 12-05 (API); buy ADBE 1 x 200 on 12-10.
  it('TC-A-3243 D18 dividend that funded a later buy', async () => {
    const [p, s] = [await portfolio(U, 'Dime'), await stock(U)]
    await fund(U, p, 'USD', '800')
    await trade(U, s, p, 'buy', '2026-12-02', '1', '800')
    const div = (await post(p, { kind: 'dividend', date: '2026-12-05', stockId: s, amount: '200' })).json().entry.id
    await trade(U, s, p, 'buy', '2026-12-10', '1', '200')

    const removed = await del(p, div)
    const less = await patch(p, div, { amount: '150' })
    const more = await patch(p, div, { amount: '250' })

    expect(removed.json().missing).toBe('200.0000')
    expect(removed.statusCode).toBe(409)
    expect([less.statusCode, less.json().missing]).toEqual([409, '50.0000'])
    expect(more.statusCode).toBe(200)
  })

  it('TC-A-3244 D18b dividend after the last outflow', async () => {
    const [p, s] = [await portfolio(U, 'Dime'), await stock(U)]
    await fund(U, p, 'USD', '1000')
    await trade(U, s, p, 'buy', '2026-12-02', '1', '800')
    const div = (await post(p, { kind: 'dividend', date: '2026-12-11', stockId: s, amount: '50' })).json().entry.id

    const edited = await patch(p, div, { amount: '10' })
    const removed = await del(p, div)

    expect(edited.statusCode).toBe(200)
    expect([removed.statusCode, removed.json().balances.USD]).toEqual([200, '200.0000'])
  })

  // F4 (SQL): opening USD 800 on 2026-12-10 and buy ADBE 1 x 800 on 2026-12-10, no times.
  const f4 = async () => {
    const [p, s] = [await portfolio(U, 'Dime'), await stock(U)]
    const open = (
      await pool().query("insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount) values ($1,$2,'opening','2026-12-10','USD',800) returning id", [U, p])
    ).rows[0].id as string
    await trade(U, s, p, 'buy', '2026-12-10', '1', '800')
    return { p, open }
  }

  it('TC-A-3245 D19 delete and edit the opening deposit', async () => {
    const { p, open } = await f4()

    const removed = await del(p, open)
    const less = await patch(p, open, { amount: '799.9999' })
    const later = await patch(p, open, { date: '2026-12-11' })

    expect(short(removed)).toEqual(refused('USD', '2026-12-10', '800.0000'))
    expect(short(less)).toEqual(refused('USD', '2026-12-10', '0.0001'))
    expect(short(later)).toEqual(refused('USD', '2026-12-10', '800.0000'))
  })

  it('TC-A-3246 D19 edit up and note only', async () => {
    const { p, open } = await f4()

    const up = await patch(p, open, { amount: '900' })
    const note = await patch(p, open, { note: 'Starting cash' })
    const currency = await patch(p, open, { currency: 'THB' })

    expect([up.statusCode, note.statusCode]).toEqual([200, 200])
    expect(note.json().entry.note).toBe('Starting cash')
    expect([currency.statusCode, currency.json().errors[0].path]).toEqual([400, 'currency'])
  })

  it('TC-A-3247 D20 restore of suppliers and duplicates', async () => {
    const { p } = await f1(U)
    const extra = (await post(p, dep('USD', '500', '2026-12-11'))).json().entry

    const removed = await del(p, extra.id)
    const back = await restore(p, removed.json().snapshot)
    const again = await restore(p, removed.json().snapshot)

    expect(removed.statusCode).toBe(200)
    expect(back.statusCode).toBe(201)
    expect(back.json().entry).toMatchObject({ id: extra.id, seq: extra.seq, createdAt: extra.createdAt })
    expect([again.statusCode, again.json().code]).toEqual([409, 'cash_entry_exists'])
  })

  it('TC-A-3248 an unchanged PATCH writes nothing', async () => {
    const p = await portfolio(U, 'Dime')
    clock = new Date('2026-12-13T10:00:00Z')
    const e = (await post(p, dep('USD', '1000'))).json().entry
    clock = new Date('2026-12-13T11:00:00Z')

    const same = await patch(p, e.id, { amount: '1000.0000' })
    const noteNull = await patch(p, e.id, { note: null })

    expect(e.note).toBeNull()
    expect([same.statusCode, same.json().entry.updatedAt]).toEqual([200, e.updatedAt])
    expect([noteNull.statusCode, noteNull.json().entry.updatedAt]).toEqual([200, e.updatedAt])
    expect((await list(p)).json().entries).toHaveLength(1)
    clock = new Date('2026-12-13T10:00:00Z')
  })
})
