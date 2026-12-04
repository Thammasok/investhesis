import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chainSnapshot, seedManagedChain, seedMembership } from '../../../test/chains.ts'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { csv } from '../../../test/fixtures/imports/build.ts'
import { filePart, multipart } from '../../../test/multipart.ts'
import { seedStock } from '../../../test/seed.ts'
import * as real from './chains.repository.ts'
import * as stocksRepo from '../stocks/stocks.repository.ts'
import { chainsRepo } from './chain-refs.ts'

// Value chains v2.0 T-012: TC-A-1334..1338 (all or nothing under an injected fault). DB-backed.
type Armed = { fn: string; after: boolean; on?: number } | null
const fault: { armed: Armed; calls: number } = { armed: null, calls: 0 }

/** Each repository function runs for real, then throws when it is the armed one (so the work before the throw is the work to roll back). */
function faulty(): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [name, fn] of Object.entries(real)) {
    if (typeof fn !== 'function') continue
    out[name] = async (...args: unknown[]) => {
      const armed = fault.armed
      const hit = armed?.fn === name && ++fault.calls >= (armed.on ?? 1)
      if (hit && !armed.after) throw new Error(`boom before ${name}`)
      const result = await (fn as (...a: unknown[]) => unknown)(...args)
      if (hit && armed.after) throw new Error(`boom after ${name}`)
      return result
    }
  }
  return out
}

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(undefined, { chainsRepo: faulty() as never })
})
afterAll(() => t.cleanup())

// The chains routes take the repository from `AppDeps.chainsRepo`; the stock and import routes use the shared `chainsRepo`
// object of chain-refs, so a fault there is set on that object (as TC-U-1431 does).
const globalOriginals = new Map<string, unknown>()
const STOCK_SIDE = new Set(['setStockMemberships', 'insertChain', 'insertMembers'])
const arm = (fn: string, after = true, on = 1, shared = false) => {
  fault.armed = { fn, after, on }
  fault.calls = 0
  if (shared && STOCK_SIDE.has(fn)) {
    const original = (chainsRepo as Record<string, unknown>)[fn] as (...a: unknown[]) => Promise<unknown>
    globalOriginals.set(fn, original)
    ;(chainsRepo as Record<string, unknown>)[fn] = async (...args: unknown[]) => {
      const hit = ++fault.calls >= on
      const result = await original(...args)
      if (hit) throw new Error(`boom after ${fn}`)
      return result
    }
  }
}
const disarm = () => {
  fault.armed = null
  for (const [fn, original] of globalOriginals) (chainsRepo as Record<string, unknown>)[fn] = original
  globalOriginals.clear()
}
const as = async () => {
  const userId = newUserId()
  return { userId, app: await t.appFor(userId) }
}
const q = <T = Record<string, unknown>>(text: string, params: unknown[] = []) => t.handle.pool.query(text, params).then((r) => r.rows as T[])
const stocksOf = (userId: string) => q('select id, ticker, updated_at from app.stocks where user_id = $1 order by id', [userId])

describe('TC-A-1334..1338 all or nothing', () => {
  it.each(['copyMembers', 'deleteChain', 'closeOrderGap', 'updateChain'])('TC-A-1334 a merge that fails after %s changes nothing, and a clean retry works', async (fn) => {
    const { userId, app } = await as()
    const a = await seedManagedChain(t.handle, userId, 'AI semis', 0, 'from A')
    const b = await seedManagedChain(t.handle, userId, 'AI & Semis', 1)
    await seedManagedChain(t.handle, userId, 'Tail', 2)
    const shared = await seedStock(t.handle, userId, 'SH')
    for (const s of [shared, await seedStock(t.handle, userId, 'A1'), await seedStock(t.handle, userId, 'A2')]) await seedMembership(t.handle, userId, a, s, 'Upstream')
    for (const s of [shared, ...(await Promise.all([1, 2, 3, 4].map((i) => seedStock(t.handle, userId, `B${i}`))))]) await seedMembership(t.handle, userId, b, s, 'Midstream')
    const before = await chainSnapshot(t.handle, userId)

    arm(fn)
    const res = await app.inject({ method: 'PATCH', url: `/chains/${a}`, payload: { name: 'AI & Semis', merge: true } })
    disarm()

    expect(res.statusCode).toBe(500)
    expect(res.json().requestId).toBeTruthy()
    expect(await chainSnapshot(t.handle, userId)).toEqual(before)
    const retry = await app.inject({ method: 'PATCH', url: `/chains/${a}`, payload: { name: 'AI & Semis', merge: true } })
    expect(retry.statusCode).toBe(200)
  })

  it.each(['listMembers', 'deleteChain', 'closeOrderGap'])('TC-A-1335 a delete that fails after %s changes nothing; a retry returns the snapshot', async (fn) => {
    const { userId, app } = await as()
    const ai = await seedManagedChain(t.handle, userId, 'AI & Semis', 0)
    await seedManagedChain(t.handle, userId, 'Oil & Gas', 1)
    for (let i = 0; i < 6; i++) await seedMembership(t.handle, userId, ai, await seedStock(t.handle, userId, `D${i}`), 'Upstream')
    const before = await chainSnapshot(t.handle, userId)

    arm(fn)
    const res = await app.inject({ method: 'DELETE', url: `/chains/${ai}` })
    disarm()

    expect(res.statusCode).toBe(500)
    expect(await chainSnapshot(t.handle, userId)).toEqual(before)
    const retry = await app.inject({ method: 'DELETE', url: `/chains/${ai}` })
    expect(retry.statusCode).toBe(200)
    expect(retry.json().members).toHaveLength(6)
  })

  it('TC-A-1335 a restore that fails after the chain insert leaves no chain and no membership', async () => {
    const { userId, app } = await as()
    const ai = await seedManagedChain(t.handle, userId, 'AI & Semis', 0)
    for (let i = 0; i < 3; i++) await seedMembership(t.handle, userId, ai, await seedStock(t.handle, userId, `D${i}`), null)
    const snap = (await app.inject({ method: 'DELETE', url: `/chains/${ai}` })).json()
    const before = await chainSnapshot(t.handle, userId)

    arm('insertChain')
    const res = await app.inject({ method: 'POST', url: '/chains/restore', payload: snap })
    disarm()

    expect(res.statusCode).toBe(500)
    expect(await chainSnapshot(t.handle, userId)).toEqual(before)
    expect((await app.inject({ method: 'POST', url: '/chains/restore', payload: snap })).statusCode).toBe(201)
  })

  it('TC-A-1336 a stock create that fails after the memberships leaves no stock, no chain and no membership; a PATCH keeps its old set and updated_at', async () => {
    const { userId, app } = await as()
    const gaming = await seedManagedChain(t.handle, userId, 'Gaming', 0)
    const body = (ticker: string, chains: unknown[]) => ({ ticker, market: 'US', exchange: 'NASDAQ', name: ticker, chains })
    const before = await chainSnapshot(t.handle, userId)

    arm('setStockMemberships', true, 1, true)
    const created = await app.inject({ method: 'POST', url: '/stocks', payload: body('NEW1', [{ name: 'New A', position: null }, { name: 'New B', position: null }, { chainId: gaming, position: null }]) })
    disarm()
    expect(created.statusCode).toBe(500)
    expect(await q('select 1 from app.stocks where user_id = $1', [userId])).toHaveLength(0)
    expect(await chainSnapshot(t.handle, userId)).toEqual(before)

    arm('insertChain', true, 2, true)
    const second = await app.inject({ method: 'POST', url: '/stocks', payload: body('NEW2', [{ name: 'New A', position: null }, { name: 'New B', position: null }]) })
    disarm()
    expect(second.statusCode).toBe(500)
    expect(await q('select 1 from app.stocks where user_id = $1', [userId])).toHaveLength(0)
    expect(await chainSnapshot(t.handle, userId)).toEqual(before)

    const s = await seedStock(t.handle, userId, 'KEEP')
    await seedMembership(t.handle, userId, gaming, s, 'Upstream')
    const stocksBefore = await stocksOf(userId)
    const membersBefore = await chainSnapshot(t.handle, userId)
    arm('setStockMemberships', true, 1, true)
    const patched = await app.inject({ method: 'PATCH', url: `/stocks/${s}`, payload: { chains: [{ name: 'Fresh', position: null }] } })
    disarm()
    expect(patched.statusCode).toBe(500)
    expect(await stocksOf(userId)).toEqual(stocksBefore)
    expect(await chainSnapshot(t.handle, userId)).toEqual(membersBefore)
  })

  it('TC-A-1338 an add that fails after its inserts adds nothing, and the retry adds all 40', async () => {
    const { userId, app } = await as()
    const c = await seedManagedChain(t.handle, userId, 'C', 0)
    const ids: string[] = []
    for (let i = 0; i < 40; i++) ids.push(await seedStock(t.handle, userId, `A${i}`))
    const before = await chainSnapshot(t.handle, userId)

    arm('insertMembers')
    const res = await app.inject({ method: 'POST', url: `/chains/${c}/stocks`, payload: { stockIds: ids, position: 'Upstream' } })
    disarm()

    expect(res.statusCode).toBe(500)
    expect(await chainSnapshot(t.handle, userId)).toEqual(before)
    const retry = await app.inject({ method: 'POST', url: `/chains/${c}/stocks`, payload: { stockIds: ids, position: 'Upstream' } })
    expect(retry.json().added).toHaveLength(40)
    void stocksRepo
  })
})

describe('TC-A-1337 an import with new chains is all or nothing', () => {
  it('TC-A-1337 a fault after the chains, after row 10 or after the memberships leaves the database as it was; a retry creates the 5 chains in file order', async () => {
    const faulted = await buildTestApp(undefined, {
      chainsRepo: faulty() as never,
      importRepo: {
        insertMany: (async (...args: Parameters<typeof stocksRepo.insertMany>) => {
          const out = await stocksRepo.insertMany(...args)
          if (fault.armed?.fn === 'insertMany') throw new Error('boom after the stocks')
          return out
        }) as never,
      },
    })
    try {
      const userId = newUserId()
      const app = await faulted.appFor(userId)
      const names = ['Chain A', 'Chain B', 'Chain C', 'Chain D', 'Chain E']
      const rows = Array.from({ length: 20 }, (_, i) => ({ ticker: `IM${String(i).padStart(2, '0')}`, market: 'US', exchange: 'NASDAQ', name: `Imp ${i}`, value_chains: `${names[i % 5]} > Upstream` }))
      const file = csv(['ticker', 'market', 'exchange', 'name', 'value_chains'], rows)
      const send = () => app.inject({ method: 'POST', url: '/imports', ...multipart([{ name: 'duplicateMode', value: 'skip' }, { name: 'newListName', value: 'Imported' }, filePart(file, 'f.csv')]) })
      const snapshot = async () => ({
        chains: (await q('select 1 from app.chains where user_id = $1', [userId])).length,
        stocks: (await q('select 1 from app.stocks where user_id = $1', [userId])).length,
        members: (await q('select 1 from app.chain_stocks where user_id = $1', [userId])).length,
        lists: (await q('select 1 from app.lists where user_id = $1', [userId])).length,
      })

      for (const fn of ['insertChain', 'insertMany', 'insertMembers']) {
        arm(fn, true, 1, true)
        const res = await send()
        disarm()
        expect(res.statusCode).toBe(500)
        expect(await snapshot()).toEqual({ chains: 0, stocks: 0, members: 0, lists: 0 })
      }
      const ok = await send()
      expect(ok.statusCode).toBe(200)
      expect(ok.json().chainsCreated).toBe(5)
      expect((await q<{ name: string }>('select name from app.chains where user_id = $1 order by sort_order', [userId])).map((c) => c.name)).toEqual(names)
    } finally {
      await faulted.cleanup()
    }
  })
})
