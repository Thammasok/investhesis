import { BackupV12 } from '@investhesis/domain'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { fundFor, seedStock } from '../../../test/seed.ts'

// Portfolio currency v1.1 T-008: TC-A-2000..2006, 2017, 2019, 2029
// (docs/features/portfolios/v1.1/test-cases.md). DB-backed. The 409 extensions sit at the top level of the problem body.
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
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
const make = async (app: FastifyInstance, name: string, currency: Cur) =>
  (await call(app, 'POST', '/portfolios', { name, currency })).json() as { id: string; updatedAt: string; currency: Cur }
/** A migrated portfolio: no currency yet. */
const unset = async (user: string, name: string) =>
  (await pool().query('insert into app.portfolios (user_id, name, name_key) values ($1,$2,$3) returning id', [user, name, name.toLowerCase()])).rows[0].id as string
/** `n` trades straight into the table (any currency, the API is not under test here). */
async function addTrades(user: string, portfolioId: string, n: number, tag: string, currency: Cur = 'USD') {
  for (let i = 0; i < n; i++) {
    const stock = await seedStock(t.handle, user, `K${tag}${i}${user.slice(0, 4).toUpperCase()}`)
    await pool().query(
      "insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency) values ($1,$2,$3,'buy','2026-01-10',1,1,$4)",
      [user, stock, portfolioId, currency],
    )
  }
}
const currencyOf = async (id: string) => (await pool().query('select currency from app.portfolios where id=$1', [id])).rows[0].currency as Cur | null
const buy = (portfolioId: string, extra: Record<string, unknown> = {}) => ({ type: 'buy', date: '2026-01-10', shares: '5', price: '10', portfolioId, ...extra })
/** Empties a user between race rounds: stocks (and their trades) first, then portfolios. */
async function wipe(user: string) {
  await pool().query('delete from app.cash_entries where user_id=$1', [user])
  await pool().query('delete from app.stocks where user_id=$1', [user])
  await pool().query('delete from app.portfolios where user_id=$1', [user])
}

describe('portfolio currency on create and read', () => {
  it('TC-A-2000 create with each currency and read it back', async () => {
    const { app } = await fresh()
    const usd = await call(app, 'POST', '/portfolios', { name: 'Dime USD', currency: 'USD' })
    const thb = await call(app, 'POST', '/portfolios', { name: 'Dime THB', description: 'Thai account', currency: 'THB' })
    expect([usd.statusCode, usd.json().currency, thb.statusCode, thb.json().currency]).toEqual([201, 'USD', 201, 'THB'])
    const items = (await call(app, 'GET', '/portfolios')).json().items
    expect(items.map((p: { name: string; currency: string }) => [p.name, p.currency])).toEqual([['Dime THB', 'THB'], ['Dime USD', 'USD']])
    for (const p of items) expect([p.heldStocks, p.transactions, p.costBasis]).toEqual([0, 0, { USD: null, THB: null }])
  })

  it.each<[string, unknown]>([
    ['missing', undefined],
    ['null', null],
    ['empty text', ''],
    ['EUR', 'EUR'],
    ['lower case', 'usd'],
    ['mixed case', 'Thb'],
    ['a number', 1],
    ['an array', ['USD']],
    ['a leading space', ' USD'],
  ])('TC-A-2001 create refuses a currency that is %s', async (_, value) => {
    const { app } = await fresh()
    const body: Record<string, unknown> = { name: 'Dime' }
    if (value !== undefined) body['currency'] = value
    const res = await call(app, 'POST', '/portfolios', body)
    expect(res.statusCode).toBe(400)
    expect(res.json().code).toBe('validation_failed')
    expect(res.json().errors.map((e: { path: string }) => e.path)).toEqual(['currency'])
    expect((await call(app, 'GET', '/portfolios')).json().items).toEqual([])
  })

  it.each<[string, unknown]>([['null', null], ['empty text', ''], ['EUR', 'EUR'], ['lower case', 'usd'], ['zero', 0]])(
    'TC-A-2001 patch refuses a currency that is %s and changes nothing',
    async (_, value) => {
      const { app } = await fresh()
      const p = await make(app, 'Dime', 'USD')
      const res = await call(app, 'PATCH', `/portfolios/${p.id}`, { currency: value })
      expect(res.statusCode).toBe(400)
      expect(res.json().errors.map((e: { path: string }) => e.path)).toEqual(['currency'])
      expect(await currencyOf(p.id)).toBe('USD')
    },
  )

  it('TC-A-2001 an unknown key is still refused on its own path next to a good currency', async () => {
    const { app } = await fresh()
    const res = await call(app, 'POST', '/portfolios', { name: 'Dime', currency: 'USD', userId: 'x' })
    expect([res.statusCode, res.json().errors.map((e: { path: string }) => e.path)]).toEqual([400, ['userId']])
  })

  it('TC-A-2027 a v1.0 client body is refused on path currency, with the problem format and no partial write', async () => {
    const { id, app } = await fresh()
    const res = await call(app, 'POST', '/portfolios', { name: 'Old client', description: 'v1.0' })
    expect([res.statusCode, res.headers['content-type']]).toEqual([400, expect.stringContaining('application/problem+json')])
    expect(res.json().errors[0].path).toBe('currency')
    expect((await pool().query('select count(*)::int n from app.portfolios where user_id=$1', [id])).rows[0].n).toBe(0)
  })
})

describe('the lock rule', () => {
  it('TC-A-2002 over the state table with 0, 1, 2 and 3 trades', async () => {
    const { id, app } = await fresh()
    const e = await make(app, 'E', 'USD')
    const u1 = await make(app, 'U1', 'USD')
    const u2 = await make(app, 'U2', 'THB')
    const m = await unset(id, 'M')
    const m0 = await unset(id, 'M0')
    await addTrades(id, u1.id, 1, 'A')
    await addTrades(id, u2.id, 2, 'B', 'THB')
    await addTrades(id, m, 3, 'C')
    const patch = (pid: string, currency: Cur) => call(app, 'PATCH', `/portfolios/${pid}`, { currency })

    const same = await patch(e.id, 'USD')
    expect([same.statusCode, same.json().updatedAt]).toEqual([200, e.updatedAt])
    const changed = await patch(e.id, 'THB')
    expect([changed.statusCode, changed.json().currency, changed.json().updatedAt > e.updatedAt]).toEqual([200, 'THB', true])

    const lockedU1 = await patch(u1.id, 'THB')
    expect([lockedU1.statusCode, lockedU1.json().code, lockedU1.json().currency, lockedU1.json().transactions]).toEqual([409, 'portfolio_currency_locked', 'USD', 1])
    const sameU1 = await patch(u1.id, 'USD')
    expect([sameU1.statusCode, sameU1.json().updatedAt]).toEqual([200, u1.updatedAt])
    const lockedU2 = await patch(u2.id, 'USD')
    expect([lockedU2.statusCode, lockedU2.json().currency, lockedU2.json().transactions]).toEqual([409, 'THB', 2])
    expect((await patch(u2.id, 'THB')).statusCode).toBe(200)

    const first = await patch(m, 'THB')
    const second = await patch(m, 'USD')
    expect([first.statusCode, first.json().currency, second.statusCode, second.json().code, second.json().transactions]).toEqual([200, 'THB', 409, 'portfolio_currency_locked', 3])
    expect([(await patch(m0, 'USD')).statusCode, await currencyOf(m0)]).toEqual([200, 'USD'])
  })

  it('TC-A-2002 a portfolio whose only stock is sold out is still locked, and emptying it unlocks it', async () => {
    const { id, app } = await fresh()
    const p = await make(app, 'P', 'USD')
    const other = await make(app, 'Other', 'USD')
    await fundFor(t.handle, id, p.id, 'USD', '1000')
    await fundFor(t.handle, id, other.id, 'USD', '1000')
    const s = await seedStock(t.handle, id, `SO${id.slice(0, 6).toUpperCase()}`)
    await call(app, 'POST', `/stocks/${s}/transactions`, buy(p.id))
    await call(app, 'POST', `/stocks/${s}/transactions`, { type: 'sell', date: '2026-01-11', shares: '5', price: '11', portfolioId: p.id })
    const locked = await call(app, 'PATCH', `/portfolios/${p.id}`, { currency: 'THB' })
    expect([locked.statusCode, locked.json().transactions]).toEqual([409, 2])
    expect((await call(app, 'POST', `/portfolios/${p.id}/move`, { to: other.id })).statusCode).toBe(200)
    const unlocked = await call(app, 'PATCH', `/portfolios/${p.id}`, { currency: 'THB' })
    expect([unlocked.statusCode, unlocked.json().currency]).toEqual([200, 'THB'])
  })

  it('TC-A-2003 a refused patch is all or nothing', async () => {
    const { id, app } = await fresh()
    const p = await make(app, 'Dime', 'USD')
    await addTrades(id, p.id, 1, 'D')
    const before = (await pool().query('select name, description, currency, updated_at from app.portfolios where id=$1', [p.id])).rows[0]
    const res = await call(app, 'PATCH', `/portfolios/${p.id}`, { name: 'Renamed', description: 'x', currency: 'THB' })
    expect([res.statusCode, res.json().code, typeof res.json().requestId]).toEqual([409, 'portfolio_currency_locked', 'string'])
    expect((await pool().query('select name, description, currency, updated_at from app.portfolios where id=$1', [p.id])).rows[0]).toEqual(before)
  })
})

describe('isolation', () => {
  it('TC-A-2004 another investor id is a 404 on patch and as a trade portfolio, a restore of it is refused, and lists never leak', async () => {
    const a = await fresh()
    const b = await fresh()
    const bp = await make(b.app, 'B only', 'THB')
    const stock = await seedStock(t.handle, a.id, `ISO${a.id.slice(0, 5).toUpperCase()}`)
    const patch = await call(a.app, 'PATCH', `/portfolios/${bp.id}`, { currency: 'USD' })
    expect([patch.statusCode, patch.json().code]).toEqual([404, 'not_found'])
    await make(a.app, 'A own', 'USD')
    const trade = await call(a.app, 'POST', `/stocks/${stock}/transactions`, buy(bp.id))
    expect([trade.statusCode, trade.json().field]).toEqual([404, 'portfolioId'])
    const snap = (await call(b.app, 'GET', '/portfolios')).json().items[0]
    const restore = await call(a.app, 'POST', '/portfolios/restore', { entry: { id: snap.id, name: snap.name, description: null, currency: 'USD', createdAt: snap.createdAt, updatedAt: snap.updatedAt } })
    expect([restore.statusCode, restore.json().code]).toEqual([409, 'portfolio_restore_exists'])
    expect(await currencyOf(bp.id)).toBe('THB')
    const list = (await call(a.app, 'GET', '/portfolios')).json().items.map((p: { name: string }) => p.name)
    expect(list).toEqual(['A own'])
    const backup = BackupV12.parse((await call(a.app, 'GET', '/exports/backup.json')).json())
    expect(backup.portfolios.map((p) => p.name)).toEqual(['A own'])
  })
})

describe('races', () => {
  it('TC-A-2005 a currency change against a trade add on an empty portfolio ends in one consistent outcome (50 rounds)', async () => {
    const { id, app } = await fresh()
    const seen = new Set<string>()
    for (let i = 0; i < 50; i++) {
      const p = await make(app, `P${i}`, 'USD')
      const s = await seedStock(t.handle, id, `R5${i}`)
      // cash in both currencies: the trade is in USD or in THB, whichever side of the currency change it lands on
      await fundFor(t.handle, id, p.id, 'USD', '1000')
      await fundFor(t.handle, id, p.id, 'THB', '1000')
      const [patch, add] = await Promise.all([
        call(app, 'PATCH', `/portfolios/${p.id}`, { currency: 'THB' }),
        call(app, 'POST', `/stocks/${s}/transactions`, buy(p.id)),
      ])
      const stored = (await pool().query('select currency from app.share_transactions where stock_id=$1', [s])).rows.map((r) => r.currency)
      const final = await currencyOf(p.id)
      // 200: the change came first (trade in THB); 409: the trade came first and the lock refused.
      const outcome = patch.statusCode === 200 ? ['patch-first', add.statusCode, stored, final] : ['trade-first', patch.statusCode, patch.json().code, add.statusCode, stored, final]
      const expected = patch.statusCode === 200 ? ['patch-first', 201, ['THB'], 'THB'] : ['trade-first', 409, 'portfolio_currency_locked', 201, ['USD'], 'USD']
      expect(outcome).toEqual(expected)
      seen.add(String(outcome[0]))
      await wipe(id)
    }
    expect(seen.size).toBeGreaterThan(0)
  })

  it('TC-A-2006 setting a migrated portfolio currency against a trade add never stores a foreign currency (50 rounds)', async () => {
    const { id, app } = await fresh()
    for (let i = 0; i < 50; i++) {
      const m = await unset(id, `M${i}`)
      const s = await seedStock(t.handle, id, `R6${i}`)
      await fundFor(t.handle, id, m, 'USD', '1000')
      // a portfolio list exists, so the id is required: fine.
      const [patch, add] = await Promise.all([
        call(app, 'PATCH', `/portfolios/${m}`, { currency: 'USD' }),
        call(app, 'POST', `/stocks/${s}/transactions`, buy(m)),
      ])
      expect(patch.statusCode).toBe(200)
      expect(await currencyOf(m)).toBe('USD')
      const got = add.statusCode === 409 ? [409, add.json().code] : [add.statusCode, add.json().transaction.currency]
      expect([[409, 'portfolio_currency_unset'], [201, 'USD']]).toContainEqual(got)
      await wipe(id)
    }
  })

  it('TC-A-2019 two writes racing across currencies on one stock: exactly one wins (30 rounds)', async () => {
    const { id, app } = await fresh()
    const [a, b] = [await make(app, 'A', 'USD'), await make(app, 'B', 'THB')]
    await fundFor(t.handle, id, a.id, 'USD', '100000')
    await fundFor(t.handle, id, b.id, 'THB', '100000')
    for (let i = 0; i < 30; i++) {
      const s = await seedStock(t.handle, id, `R19${i}`)
      const [x, y] = await Promise.all([
        call(app, 'POST', `/stocks/${s}/transactions`, buy(a.id)),
        call(app, 'POST', `/stocks/${s}/transactions`, buy(b.id)),
      ])
      expect([x.statusCode, y.statusCode].sort()).toEqual([201, 409])
      const loser = x.statusCode === 409 ? x : y
      expect(loser.json().code).toBe('currency_mismatch')
      const log = (await pool().query('select distinct currency from app.share_transactions where stock_id=$1', [s])).rows
      expect(log).toHaveLength(1)
    }
  })
})

describe('delete, restore and limits', () => {
  it('TC-A-2017 the snapshot carries the currency, restore returns it, and a bad entry is a 400 on entry.currency', async () => {
    const { id, app } = await fresh()
    const a = await make(app, 'A', 'USD')
    const b = await make(app, 'B', 'THB')
    const q = await unset(id, 'Q')
    await make(app, 'Keep', 'USD')
    const before = new Map<string, unknown>()
    const snaps: { id: string; currency: Cur | null; name: string }[] = []
    for (const pid of [a.id, b.id, q]) {
      const del = await call(app, 'DELETE', `/portfolios/${pid}`)
      expect(del.statusCode).toBe(200)
      snaps.push(del.json().snapshot)
      before.set(pid, del.json().snapshot)
    }
    expect(snaps.map((s) => s.currency)).toEqual(['USD', 'THB', null])
    const bad = [
      { ...snaps[0], currency: undefined },
      { ...snaps[0], currency: 'EUR' },
      { ...snaps[0], currency: 'usd' },
    ]
    for (const entry of bad) {
      const res = await call(app, 'POST', '/portfolios/restore', { entry })
      expect([res.statusCode, res.json().errors.map((e: { path: string }) => e.path)]).toEqual([400, ['entry.currency']])
    }
    for (const s of snaps) expect((await call(app, 'POST', '/portfolios/restore', { entry: s })).statusCode).toBe(201)
    const rows = (await pool().query("select id, name, description, currency, created_at, updated_at from app.portfolios where user_id=$1 and name <> 'Keep' order by name", [id])).rows
    expect(rows.map((r) => [r.id, r.currency])).toEqual(snaps.map((s) => [s.id, s.currency]))
    for (const r of rows) expect(r.created_at.toISOString()).toBe((before.get(r.id) as { createdAt: string }).createdAt)
    const taken = await call(app, 'POST', '/portfolios', { name: 'a', currency: 'THB' })
    expect([taken.statusCode, taken.json().code]).toEqual([409, 'portfolio_exists'])
  })

  it('TC-A-2029 the 51st portfolio is refused, and a taken name stays taken whatever its currency', async () => {
    const { app } = await fresh()
    for (let i = 0; i < 50; i++) expect((await call(app, 'POST', '/portfolios', { name: i === 0 ? 'Name 60 ' + 'x'.repeat(52) : `P${i}`, currency: i % 2 ? 'USD' : 'THB' })).statusCode).toBe(201)
    const over = await call(app, 'POST', '/portfolios', { name: 'One more', currency: 'USD' })
    expect([over.statusCode, over.json().code]).toEqual([409, 'portfolio_limit'])
    const dup = await call(app, 'POST', '/portfolios', { name: 'P1', currency: 'THB' })
    expect([dup.statusCode, dup.json().code]).toEqual([409, 'portfolio_exists'])
  })

  it('TC-A-2029 a name at 60 code points is accepted with a currency', async () => {
    const { app } = await fresh()
    const res = await call(app, 'POST', '/portfolios', { name: '😀'.repeat(60), currency: 'THB' })
    expect([res.statusCode, res.json().currency]).toEqual([201, 'THB'])
  })
})
