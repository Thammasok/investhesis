import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { NVIDIA_PASTE } from '../../../../../packages/domain/src/nvidia-paste.fixture.ts'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
const call = (app: FastifyInstance, method: Method, url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const q = <T = Record<string, unknown>>(text: string, params: unknown[] = []) => t.handle.pool.query(text, params).then((r) => r.rows as T[])

type Entry = { index: number; name: string; outcome: string; match?: { id: string; name: string }; tier2Guess?: string[] }

/** NVDA, MU, MSFT, META, AMD saved; company TSMC (supplies AMD) saved; MU supplies NVDA. */
async function seeded() {
  const userId = newUserId()
  const app = await t.appFor(userId)
  const s = Object.fromEntries(await Promise.all(['NVDA', 'MU', 'MSFT', 'META', 'AMD'].map(async (k) => [k, await seedStock(t.handle, userId, k)])))
  const tsmc = (await call(app, 'POST', '/relations', { kind: 'supplies', from: { newCompany: { name: 'TSMC' } }, to: { stockId: s.AMD } })).json().relation.fromId as string
  await call(app, 'POST', '/relations', { kind: 'supplies', from: { stockId: s.MU }, to: { stockId: s.NVDA } })
  return { userId, app, s, tsmc }
}
const counts = async (userId: string) =>
  ((await q<{ c: number; r: number; w: number }>(
    `select (select count(*)::int from app.outside_companies where user_id = $1) c, (select count(*)::int from app.stock_relations where user_id = $1) r,
            (select count(*)::int from app.watch_points where user_id = $1) w`,
    [userId],
  ))[0] ?? { c: -1, r: -1, w: -1 })
const preview = (x: Awaited<ReturnType<typeof seeded>>, text = NVIDIA_PASTE) => call(x.app, 'POST', `/stocks/${x.s.NVDA}/relations/paste/preview`, { text })
const entryNamed = (entries: Entry[], name: string): Entry => {
  const e = entries.find((x) => x.name === name)
  if (!e) throw new Error(`no entry ${name}`)
  return e
}
const allChoices = (entries: Entry[], extra: (e: Entry) => object = () => ({})) => entries.map((e) => ({ index: e.index, include: true, ...extra(e) }))

describe('paste preview', () => {
  it('TC-U-1536 classifies the owner block against a seeded user and writes nothing', async () => {
    const x = await seeded()
    const before = await counts(x.userId)
    const res = await preview(x)
    expect(res.statusCode).toBe(200)
    const body = res.json() as { entries: Entry[]; watchPoints: string[]; focalMismatch: boolean }
    const by = (name: string) => body.entries.find((e) => e.name === name)
    expect(by('TSMC')).toMatchObject({ outcome: 'company', match: { id: x.tsmc } })
    expect(by('Micron')?.outcome).toBe('exists')
    expect([by('Microsoft')?.outcome, by('Meta')?.outcome, by('AMD')?.outcome]).toEqual(['stock', 'stock', 'stock'])
    expect(by('Sovereign AI')?.outcome).toBe('new')
    expect(by('ASML')).toMatchObject({ outcome: 'new', tier2Guess: [x.tsmc] })
    expect(body.watchPoints).toHaveLength(4)
    expect(body.focalMismatch).toBe(false)
    expect(await counts(x.userId)).toEqual(before)
  })

  it('answers the paste errors with their codes', async () => {
    const x = await seeded()
    const bad = await preview(x, '{\n "suppliers": [\n    {"name": "A"} {"name": "B"}]\n}')
    expect([bad.statusCode, bad.json().code, bad.json().line, bad.json().column]).toEqual([400, 'paste_invalid_json', 3, 19])
    const big = await preview(x, JSON.stringify({ note: 'x'.repeat(102_401) }))
    expect([big.statusCode, big.json().code]).toEqual([413, 'paste_too_large'])
    const many = await preview(x, JSON.stringify({ suppliers: Array.from({ length: 201 }, (_, i) => ({ name: `S${i}` })) }))
    expect([many.statusCode, many.json().code]).toEqual([400, 'paste_too_many_entries'])
    expect((await call(x.app, 'POST', `/stocks/${newUserId()}/relations/paste/preview`, { text: '{}' })).statusCode).toBe(404)
    const mismatch = await preview(x, JSON.stringify({ focal: 'TSLA', suppliers: [{ name: 'Self', ticker: 'NVDA' }] }))
    expect(mismatch.json().focalMismatch).toBe(true)
    expect(mismatch.json().entries[0]).toMatchObject({ outcome: 'error' })
  })
})

describe('paste save', () => {
  it('TC-U-1537 writes everything in one step and reports the counts', async () => {
    const x = await seeded()
    const entries = (await preview(x)).json().entries as Entry[]
    const res = await call(x.app, 'POST', `/stocks/${x.s.NVDA}/relations/paste`, {
      text: NVIDIA_PASTE,
      choices: allChoices(entries, (e) => (e.name === 'ASML' ? { tier2Customers: [x.tsmc] } : {})),
      includeWatchPoints: true,
    })
    expect(res.statusCode).toBe(201)
    expect(res.json()).toEqual({ added: 21, companiesCreated: 17, watchPointsAdded: 4, skipped: 1 })
    const after = await call(x.app, 'GET', `/stocks/${x.s.NVDA}/relations`)
    expect(after.json().watchPoints).toHaveLength(4)
    const again = await call(x.app, 'POST', `/stocks/${x.s.NVDA}/relations/paste`, { text: NVIDIA_PASTE, choices: allChoices(entries), includeWatchPoints: false })
    expect(again.json()).toMatchObject({ added: 0, companiesCreated: 0, watchPointsAdded: 0 })
  })

  it('TC-U-1538 an entry that became recorded between preview and save is skipped', async () => {
    const x = await seeded()
    const entries = (await preview(x)).json().entries as Entry[]
    await call(x.app, 'POST', '/relations', { kind: 'supplies', from: { stockId: x.s.NVDA }, to: { stockId: x.s.MSFT } })
    const before = (await counts(x.userId)).r
    const res = await call(x.app, 'POST', `/stocks/${x.s.NVDA}/relations/paste`, {
      text: NVIDIA_PASTE,
      choices: entries.filter((e) => ['Microsoft', 'Meta'].includes(e.name)).map((e) => ({ index: e.index, include: true })),
      includeWatchPoints: false,
    })
    expect(res.json()).toMatchObject({ added: 1, skipped: 1 })
    expect((await counts(x.userId)).r).toBe(before + 1)
  })

  it('TC-U-1539 a choice naming another user stock is 404 and nothing is written', async () => {
    const x = await seeded()
    const other = await seedStock(t.handle, newUserId(), 'FOREIGN')
    const entries = (await preview(x)).json().entries as Entry[]
    const before = await counts(x.userId)
    const res = await call(x.app, 'POST', `/stocks/${x.s.NVDA}/relations/paste`, {
      text: NVIDIA_PASTE,
      choices: [...allChoices(entries.slice(0, 3)), { index: 10, include: true, match: { stockId: other } }],
      includeWatchPoints: true,
    })
    expect(res.statusCode).toBe(404)
    expect(await counts(x.userId)).toEqual(before)
    await q('delete from app.stocks where id = $1', [other])
  })

  it('refuses an index out of range, honours a forced new company and an ambiguous pick, and skips tier-2 with no supplier', async () => {
    const x = await seeded()
    const bad = await call(x.app, 'POST', `/stocks/${x.s.NVDA}/relations/paste`, { text: NVIDIA_PASTE, choices: [{ index: 99, include: true }], includeWatchPoints: false })
    expect([bad.statusCode, bad.json().code]).toEqual([400, 'validation_failed'])
    const entries = (await preview(x)).json().entries as Entry[]
    const tsmc = entryNamed(entries, 'TSMC')
    const asml = entryNamed(entries, 'ASML')
    const forced = await call(x.app, 'POST', `/stocks/${x.s.NVDA}/relations/paste`, {
      text: NVIDIA_PASTE,
      choices: [
        { index: tsmc.index, include: true, match: { newCompany: { name: 'TSMC Taiwan' } } },
        { index: asml.index, include: true },
      ],
      includeWatchPoints: false,
    })
    expect(forced.json()).toEqual({ added: 1, companiesCreated: 1, watchPointsAdded: 0, skipped: 1 })
  })
})

describe('backup', () => {
  it('TC-A-1543 carries the companies, relations and watch points in format version 5', async () => {
    const x = await seeded()
    await call(x.app, 'POST', `/stocks/${x.s.NVDA}/watch-points`, { text: 'Watch' })
    const res = await call(x.app, 'GET', '/exports/backup.json')
    const body = res.json()
    expect(body.formatVersion).toBe(11)
    expect([body.outsideCompanies.length, body.relations.length, body.watchPoints.length]).toEqual([1, 2, 1])
    const { BackupV11 } = await import('@investhesis/domain')
    expect(BackupV11.safeParse(body).success).toBe(true)
    expect(body.relations[0]).not.toHaveProperty('userId')
    const stranger = await t.appFor(newUserId())
    const own = (await call(stranger, 'GET', '/exports/backup.json')).json()
    expect([own.outsideCompanies.length, own.relations.length, own.watchPoints.length]).toEqual([0, 0, 0])
  })
})
