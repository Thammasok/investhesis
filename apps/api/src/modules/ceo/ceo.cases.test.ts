import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

// CEO Style T-007: the API cases of docs/features/ceo-style/v1.0/test-cases.md (TC-A-2456..2476, 2484, 2487, 2488).
let t: TestApp
let clock: Date | undefined
const U = newUserId()
const V = newUserId()
let appV: FastifyInstance
let seq = 0

beforeAll(async () => {
  t = await buildTestApp(U, { now: () => clock ?? new Date() })
  appV = await t.appFor(V)
})
afterAll(() => t.cleanup())

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
const call = (app: FastifyInstance, method: Method, url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const body = (extra: Record<string, unknown> = {}) => ({ year: 2024, ceoName: 'Jane Doe', style: 'operator', ...extra })
const stock = (user = U) => seedStock(t.handle, user, `CC${Date.now() % 100000}${seq++}`)
const post = (stockId: string, b: unknown, app = t.app) => call(app, 'POST', `/stocks/${stockId}/ceo-years`, b)
const list = async (stockId: string) => (await call(t.app, 'GET', `/stocks/${stockId}/ceo-years`)).json().items as { id: string; year: number; style: string; ceoName: string; note: string | null; createdAt: string; updatedAt: string }[]
const must = <T>(v: T | undefined): T => {
  if (v === undefined) throw new Error('expected a value')
  return v
}
const paths = (res: { json(): { errors?: { path: string }[] } }) => (res.json().errors ?? []).map((e) => e.path).sort()
const styleOf = async (stockId: string) => (await call(t.app, 'GET', `/stocks/${stockId}`)).json().ceoStyle as string | null
const count = async (stockId: string) => (await t.handle.pool.query('select count(*)::int n from app.ceo_years where stock_id = $1', [stockId])).rows[0].n as number
const insertRow = (stockId: string, year: number, style: string, createdAt: string, user = U) =>
  t.handle.pool.query(
    "insert into app.ceo_years (user_id, stock_id, year, ceo_name, style, created_at, updated_at) values ($1,$2,$3,'N',$4,$5,$5)",
    [user, stockId, year, style, createdAt],
  )

/** CE-B: NVDA with three rows and PTT with one. */
async function ceB() {
  const nvda = await stock()
  const ptt = await stock()
  const aapl = await stock()
  await post(nvda, body({ year: 2021, ceoName: 'John Smith', style: 'founder_led' }))
  await post(nvda, body({ year: 2023, ceoName: 'Jane Doe', style: 'turnaround' }))
  await post(nvda, body({ year: 2024, ceoName: 'Jane Doe', style: 'turnaround', note: 'Cut costs.\nExited two segments.' }))
  await post(ptt, body({ year: 2022, style: 'operator' }))
  return { nvda, ptt, aapl }
}

describe('TC-A-2455 deleting parents', () => {
  it('TC-A-2455 deleting the stock removes its rows only; a list or thesis delete changes none; another user is 404', async () => {
    const { nvda, ptt } = await ceB()
    const listRes = await call(t.app, 'POST', '/lists', { name: `L${seq++}` })
    await call(t.app, 'POST', `/lists/${listRes.json().id}/stocks`, { stockId: nvda })
    await t.handle.pool.query("insert into app.theses (user_id, stock_id, type, entry_date, note) values ($1,$2,'buy','2026-01-02','n')", [U, nvda])
    expect((await call(t.app, 'DELETE', `/lists/${listRes.json().id}`)).statusCode).toBe(204)
    await t.handle.pool.query('delete from app.theses where stock_id = $1', [nvda])
    expect(await count(nvda)).toBe(3)
    expect((await call(appV, 'DELETE', `/stocks/${nvda}`)).statusCode).toBe(404)
    expect(await count(nvda)).toBe(3)
    expect((await call(t.app, 'DELETE', `/stocks/${nvda}`)).statusCode).toBe(204)
    expect(await count(nvda)).toBe(0)
    expect(await count(ptt)).toBe(1)
  })
})

describe('list and create', () => {
  it('TC-A-2456 list is empty, then newest year first whatever the insertion order', async () => {
    const empty = await stock()
    const res = await call(t.app, 'GET', `/stocks/${empty}/ceo-years`)
    expect([res.statusCode, res.json()]).toEqual([200, { items: [] }])
    const s = await stock()
    for (const year of [2024, 2023, 2021]) await post(s, body({ year }))
    const rows = await list(s)
    expect(rows.map((r) => r.year)).toEqual([2024, 2023, 2021])
    for (const r of rows) {
      expect(r).not.toHaveProperty('userId')
      expect(new Date(r.createdAt).toISOString()).toBe(r.createdAt)
      expect(new Date(r.updatedAt).toISOString()).toBe(r.updatedAt)
    }
    const s2 = await stock()
    await post(s2, body({ year: 2024 }))
    await post(s2, body({ year: 2021 }))
    expect((await list(s2)).map((r) => r.year)).toEqual([2024, 2021])
  })

  it('TC-A-2457 each of the seven styles is created and echoed as its canonical key', async () => {
    const s = await stock()
    const styles = ['founder_led', 'professional_manager', 'turnaround', 'operator', 'visionary', 'financial_engineer', 'other']
    for (const [i, style] of styles.entries()) {
      const res = await post(s, { year: 2018 + i, ceoName: 'A', style })
      expect(res.statusCode).toBe(201)
      const row = res.json()
      expect(row).toMatchObject({ style, note: null, stockId: s, ceoName: 'A' })
      expect(row.id).toMatch(/^[0-9a-f-]{36}$/)
      expect(row.createdAt).toBe(row.updatedAt)
      expect(row).not.toHaveProperty('userId')
    }
    const noted = await post(s, { year: 2010, ceoName: 'A', style: 'other', note: 'kept' })
    expect(noted.json().note).toBe('kept')
  })

  it('TC-A-2458 the year bound is the clock: 1899 / 1900 / current / current+1 and the UTC+14 roll-over', async () => {
    const at = async (iso: string, run: () => Promise<void>) => {
      clock = new Date(iso)
      try {
        await run()
      } finally {
        clock = undefined
      }
    }
    const year = async (y: unknown) => post(await stock(), { year: y, ceoName: 'A', style: 'other' })
    await at('2026-12-31T09:59:59Z', async () => {
      expect((await year(1900)).statusCode).toBe(201)
      expect((await year(2026)).statusCode).toBe(201)
      for (const bad of [1899, 2027, 2028, 2024.5, '2024', 0, -1, null, undefined]) {
        const res = await year(bad)
        expect([bad, res.statusCode, paths(res)]).toEqual([bad, 400, ['year']])
      }
    })
    await at('2026-12-31T10:00:00Z', async () => {
      expect((await year(2027)).statusCode).toBe(201)
      expect((await year(2028)).statusCode).toBe(400)
    })
    await at('2026-01-01T00:00:00Z', async () => {
      expect((await year(2026)).statusCode).toBe(201)
      expect((await year(2027)).statusCode).toBe(400)
    })
  })

  it('TC-A-2459 name bounds count code points and are trimmed', async () => {
    const mk = async (ceoName: unknown) => post(await stock(), { year: 2024, ceoName, style: 'other' })
    const thai = 'ก้'.repeat(50)
    expect([...thai]).toHaveLength(100)
    for (const ok of ['a', 'a'.repeat(100), '😀'.repeat(100), thai]) expect((await mk(ok)).statusCode).toBe(201)
    const trimmed = await mk('  x  ')
    expect([trimmed.statusCode, trimmed.json().ceoName]).toEqual([201, 'x'])
    for (const bad of ['a'.repeat(101), '😀'.repeat(101), '   ', '', undefined, 5]) {
      const res = await mk(bad)
      expect([res.statusCode, paths(res)]).toEqual([400, ['ceoName']])
    }
    const s = await stock()
    const echoed = (await post(s, { year: 2024, ceoName: thai, style: 'other' })).json()
    expect((await list(s))[0]?.ceoName).toBe(echoed.ceoName)
  })

  it('TC-A-2460 note bounds, empty becomes null and CRLF becomes LF', async () => {
    const mk = async (note: unknown) => post(await stock(), { year: 2024, ceoName: 'A', style: 'other', ...(note !== undefined && { note }) })
    for (const ok of ['a', 'a'.repeat(1000), '😀'.repeat(1000)]) expect((await mk(ok)).statusCode).toBe(201)
    expect((await mk('  Cut\r\ncosts  ')).json().note).toBe('Cut\ncosts')
    for (const empty of ['   ', '', null, undefined]) expect((await mk(empty)).json().note).toBeNull()
    for (const bad of ['a'.repeat(1001), 5]) {
      const res = await mk(bad)
      expect([res.statusCode, paths(res)]).toEqual([400, ['note']])
    }
  })

  it('TC-A-2461 style labels, upper case, empty, null and numbers are not keys', async () => {
    const s = await stock()
    for (const style of ['boss', 'Founder-led', 'FOUNDER_LED', '', null, 5, undefined]) {
      const res = await post(s, { year: 2024, ceoName: 'A', ...(style !== undefined && { style }) })
      expect([style, res.statusCode, paths(res)]).toEqual([style, 400, ['style']])
    }
    expect(await count(s)).toBe(0)
  })

  it('TC-A-2462 odd bodies and extra keys are 400 problem+json with requestId; nothing is written', async () => {
    const s = await stock()
    for (const raw of ['null', '[]', '"text"', '{}']) {
      const res = await t.app.inject({ method: 'POST', url: `/stocks/${s}/ceo-years`, headers: { 'content-type': 'application/json' }, payload: raw })
      expect([raw, res.statusCode, res.json().code]).toEqual([raw, 400, 'validation_failed'])
    }
    const empty = await t.app.inject({ method: 'POST', url: `/stocks/${s}/ceo-years` })
    expect(empty.statusCode).toBe(400)
    for (const key of ['userId', 'id', 'stockId', 'createdAt', 'age']) {
      const res = await post(s, body({ [key]: 'x' }))
      expect([res.statusCode, paths(res)]).toEqual([400, [key]])
      expect(res.headers['content-type']).toContain('application/problem+json')
      expect(res.json().requestId).toBeTruthy()
    }
    expect(await count(s)).toBe(0)
  })

  it('TC-A-2463 NUL is a 400 on its path in create, patch and restore, never a 500', async () => {
    const s = await stock()
    const a = await post(s, body({ ceoName: 'a\u0000b' }))
    const b = await post(s, body({ note: 'x\u0000' }))
    expect([a.statusCode, paths(a), b.statusCode, paths(b)]).toEqual([400, ['ceoName'], 400, ['note']])
    const row = (await post(s, body())).json()
    const p = await call(t.app, 'PATCH', `/stocks/${s}/ceo-years/${row.id}`, { note: 'q\u0000' })
    expect([p.statusCode, paths(p)]).toEqual([400, ['note']])
    const snap = (await call(t.app, 'DELETE', `/stocks/${s}/ceo-years/${row.id}`)).json().snapshot
    const r = await call(t.app, 'POST', `/stocks/${s}/ceo-years/restore`, { entry: { ...snap, note: 'q\u0000' } })
    expect([r.statusCode, paths(r)]).toEqual([400, ['entry.note']])
    expect(await count(s)).toBe(0)
  })
})

describe('taken years and races', () => {
  it('TC-A-2464 a taken year is 409 with existingId only on the same stock; another user gets 404', async () => {
    const { nvda, ptt } = await ceB()
    const existing = (await list(nvda)).find((r) => r.year === 2024)
    const clash = await post(nvda, body({ year: 2024 }))
    expect([clash.statusCode, clash.json().code, clash.json().existingId]).toEqual([409, 'ceo_year_exists', existing?.id])
    expect(await count(nvda)).toBe(3)
    expect((await post(ptt, body({ year: 2024 }))).statusCode).toBe(201)
    await call(t.app, 'DELETE', `/stocks/${nvda}/ceo-years/${existing?.id}`)
    expect((await post(nvda, body({ year: 2024 }))).statusCode).toBe(201)
    expect((await post(nvda, body({ year: 2024 }), appV)).statusCode).toBe(404)
  })

  it('TC-A-2465 two parallel creates for one year give one 201 and one 409, 20 times', async () => {
    const s = await stock()
    for (let i = 0; i < 20; i++) {
      const year = 2000 + i
      const [a, b] = await Promise.all([post(s, body({ year, ceoName: 'A' })), post(s, body({ year, ceoName: 'B' }))])
      const codes = [a.statusCode, b.statusCode].sort()
      expect(codes).toEqual([201, 409])
      const [won, lost] = a.statusCode === 201 ? [a, b] : [b, a]
      expect(lost.json().existingId).toBe(won.json().id)
    }
    expect(await count(s)).toBe(20)
  })

  it('TC-A-2466 a patch changes only what was sent, keeps no-ops quiet and refuses a taken year', async () => {
    const { nvda } = await ceB()
    const rows = await list(nvda)
    const r2023 = must(rows.find((r) => r.year === 2023))
    const url = `/stocks/${nvda}/ceo-years/${r2023.id}`
    const patch = (b: unknown) => call(t.app, 'PATCH', url, b)
    expect((await patch({ ceoName: 'New Name' })).json()).toMatchObject({ ceoName: 'New Name', style: 'turnaround', year: 2023 })
    expect((await patch({ style: 'visionary' })).json()).toMatchObject({ style: 'visionary', ceoName: 'New Name' })
    const r2024 = must(rows.find((r) => r.year === 2024))
    const cleared = await call(t.app, 'PATCH', `/stocks/${nvda}/ceo-years/${r2024.id}`, { note: null })
    expect(cleared.json().note).toBeNull()
    const same = (await patch({})).json()
    expect((await patch({ ceoName: 'New Name', style: 'visionary' })).json().updatedAt).toBe(same.updatedAt)
    expect(Date.parse(same.updatedAt)).toBeGreaterThan(Date.parse(same.createdAt))
    const moved = await patch({ year: 2022 })
    expect(moved.json().year).toBe(2022)
    expect((await list(nvda)).map((r) => r.year)).toEqual([2024, 2022, 2021])
    const taken = await patch({ year: 2021 })
    expect([taken.statusCode, taken.json().code, taken.json().existingId]).toEqual([409, 'ceo_year_exists', rows.find((r) => r.year === 2021)?.id])
    expect((await list(nvda)).find((r) => r.id === r2023.id)?.year).toBe(2022)
    const multi = await patch({ ceoName: 'Multi', style: 'other', note: 'n' })
    expect(multi.json()).toMatchObject({ ceoName: 'Multi', style: 'other', note: 'n' })
    const bad = await patch({ ceoName: 'Never', style: 'boss' })
    expect([bad.statusCode, paths(bad)]).toEqual([400, ['style']])
    expect((await list(nvda)).find((r) => r.id === r2023.id)?.ceoName).toBe('Multi')
    expect(paths(await patch({ surprise: 1 }))).toEqual(['surprise'])
  })

  it('TC-A-2467 a patch onto a year and a create for it race: one wins, the other is 409, 20 rounds', async () => {
    const s = await stock()
    const row = (await post(s, body({ year: 1950 }))).json()
    for (let i = 0; i < 20; i++) {
      const year = 1960 + i
      const [a, b] = await Promise.all([
        call(t.app, 'PATCH', `/stocks/${s}/ceo-years/${row.id}`, { year }),
        post(s, body({ year })),
      ])
      expect([a.statusCode, b.statusCode].filter((c) => c === 409)).toHaveLength(1)
      expect([a.statusCode, b.statusCode].some((c) => c >= 500)).toBe(false)
      // put the patched row back for the next round
      await call(t.app, 'PATCH', `/stocks/${s}/ceo-years/${row.id}`, { year: 1950 })
      const dup = (await t.handle.pool.query('select count(*)::int n from app.ceo_years where stock_id = $1 and year = $2', [s, year])).rows[0].n
      expect(dup).toBeLessThanOrEqual(1)
    }
  })
})

describe('delete and restore', () => {
  it('TC-A-2468 delete answers the snapshot once; a repeat, a bad id and a wrong stock path are refused', async () => {
    const { nvda, ptt } = await ceB()
    const row = must((await list(nvda)).find((r) => r.year === 2023))
    const wrong = await call(t.app, 'DELETE', `/stocks/${ptt}/ceo-years/${row.id}`)
    expect(wrong.statusCode).toBe(404)
    expect(await count(nvda)).toBe(3)
    const bad = await call(t.app, 'DELETE', `/stocks/${nvda}/ceo-years/not-a-uuid`)
    expect([400, 404]).toContain(bad.statusCode)
    const res = await call(t.app, 'DELETE', `/stocks/${nvda}/ceo-years/${row.id}`)
    expect([res.statusCode, res.json()]).toEqual([200, { snapshot: row }])
    expect((await call(t.app, 'DELETE', `/stocks/${nvda}/ceo-years/${row.id}`)).statusCode).toBe(404)
  })

  it('TC-A-2469 restore returns the same row with its id and times, list order and ceoStyle as before', async () => {
    const { nvda } = await ceB()
    const before = await list(nvda)
    const styleBefore = await styleOf(nvda)
    const snap = (await call(t.app, 'DELETE', `/stocks/${nvda}/ceo-years/${before[0]?.id}`)).json().snapshot
    const res = await call(t.app, 'POST', `/stocks/${nvda}/ceo-years/restore`, { entry: snap })
    expect([res.statusCode, res.json()]).toEqual([201, before[0]])
    expect(await list(nvda)).toEqual(before)
    expect(await styleOf(nvda)).toBe(styleBefore)
  })

  it('TC-A-2470 restore refusals: clashes 409, a gone stock 404, malformed entries 400 and nothing is written', async () => {
    const s = await stock()
    const mk = async (year: number) => (await post(s, body({ year }))).json()
    const row = await mk(2020)
    const snap = (await call(t.app, 'DELETE', `/stocks/${s}/ceo-years/${row.id}`)).json().snapshot
    const restore = (entry: unknown, stockId = s) => call(t.app, 'POST', `/stocks/${stockId}/ceo-years/restore`, { entry })
    // (a) year refilled
    const refill = await mk(2020)
    const a = await restore(snap)
    expect([a.statusCode, a.json().code, a.json().existingId]).toEqual([409, 'ceo_year_exists', refill.id])
    // (b) id already present
    const b = await restore({ ...refill })
    expect([b.statusCode, b.json().code]).toEqual([409, 'ceo_year_exists'])
    await call(t.app, 'DELETE', `/stocks/${s}/ceo-years/${refill.id}`)
    const written = await count(s)
    const cases: [string, unknown, string[]][] = [
      ['d stockId', { ...snap, stockId: await stock() }, ['entry.stockId']],
      ['e updatedAt before createdAt', { ...snap, updatedAt: '2000-01-01T00:00:00.000Z' }, ['entry.updatedAt']],
      ['f updatedAt in the future', { ...snap, updatedAt: new Date(Date.now() + 3_600_000).toISOString() }, ['entry.updatedAt']],
      ['g unknown key', { ...snap, extra: 1 }, ['entry.extra']],
      ['h missing', undefined, ['entry']],
      ['h null', null, ['entry']],
      ['h array', [], ['entry']],
      ['i year after the current year', { ...snap, year: new Date().getUTCFullYear() + 5 }, ['entry.year']],
      ['j style', { ...snap, style: 'boss' }, ['entry.style']],
    ]
    for (const [label, entry, want] of cases) {
      const res = await restore(entry)
      expect([label, res.statusCode, res.json().code, paths(res)]).toEqual([label, 400, 'validation_failed', want])
    }
    expect(await count(s)).toBe(written)
    // (c) stock deleted meanwhile
    await call(t.app, 'DELETE', `/stocks/${s}`)
    expect((await restore(snap)).statusCode).toBe(404)
  })
})

describe('privacy and auth', () => {
  it("TC-A-2471 U cannot read or write V's stock or rows; every answer is the same not_found", async () => {
    const vStock = await stock(V)
    const vRow = (await post(vStock, body({ ceoName: 'SENTINEL-V-NAME' }), appV)).json()
    const uStock = await stock()
    const uRow = (await post(uStock, body({ year: 2020 }))).json()
    const missing = await call(t.app, 'GET', `/stocks/${'0192f0a0-0000-7000-8000-00000000ffff'}/ceo-years`)
    const answers = [
      await call(t.app, 'GET', `/stocks/${vStock}/ceo-years`),
      await post(vStock, body({ year: 2020 })),
      await call(t.app, 'PATCH', `/stocks/${vStock}/ceo-years/${vRow.id}`, { ceoName: 'x' }),
      await call(t.app, 'DELETE', `/stocks/${vStock}/ceo-years/${vRow.id}`),
      await call(t.app, 'POST', `/stocks/${vStock}/ceo-years/restore`, { entry: { ...vRow, id: '0192f0a0-0000-7000-8000-0000000000e2' } }),
      await call(t.app, 'PATCH', `/stocks/${uStock}/ceo-years/${vRow.id}`, { ceoName: 'x' }),
      await call(t.app, 'DELETE', `/stocks/${uStock}/ceo-years/${vRow.id}`),
    ]
    for (const res of answers) {
      expect([res.statusCode, res.json().code]).toEqual([404, 'not_found'])
      expect(res.payload).not.toContain('SENTINEL-V-NAME')
      expect(Object.keys(res.json()).sort()).toEqual(Object.keys(missing.json()).sort())
    }
    expect((await call(appV, 'GET', `/stocks/${vStock}/ceo-years`)).json().items).toEqual([vRow])
    expect(await list(uStock)).toEqual([uRow])
  })
})

describe('derived ceoStyle', () => {
  it('TC-A-2473 /stocks, /stocks/{id} and the list filter carry the style or null', async () => {
    const { nvda, ptt, aapl } = await ceB()
    expect([await styleOf(nvda), await styleOf(ptt), await styleOf(aapl)]).toEqual(['turnaround', 'operator', null])
    const items = (await call(t.app, 'GET', '/stocks')).json().items as { id: string; ceoStyle?: string | null }[]
    for (const id of [nvda, ptt, aapl]) expect(items.find((s) => s.id === id)).toHaveProperty('ceoStyle')
    expect(items.find((s) => s.id === aapl)?.ceoStyle).toBeNull()
    const l = (await call(t.app, 'POST', '/lists', { name: `LS${seq++}` })).json().id
    for (const id of [nvda, aapl]) await call(t.app, 'POST', `/lists/${l}/stocks`, { stockId: id })
    const inList = (await call(t.app, 'GET', `/stocks?listId=${l}`)).json().items as { id: string; ceoStyle: string | null }[]
    expect(Object.fromEntries(inList.map((s) => [s.id, s.ceoStyle]))).toEqual({ [nvda]: 'turnaround', [aapl]: null })
  })

  it('TC-A-2474 the style follows add, older add, move, edit, delete and restore', async () => {
    const s = await stock()
    const first = (await post(s, body({ year: 2021, style: 'founder_led' }))).json()
    const seen = [await styleOf(s)]
    const later = (await post(s, body({ year: 2024, style: 'turnaround' }))).json()
    seen.push(await styleOf(s))
    await post(s, body({ year: 2018, style: 'operator' }))
    seen.push(await styleOf(s))
    await call(t.app, 'PATCH', `/stocks/${s}/ceo-years/${later.id}`, { year: 2019 })
    seen.push(await styleOf(s)) // 2021 is the latest now
    await call(t.app, 'PATCH', `/stocks/${s}/ceo-years/${first.id}`, { style: 'visionary' })
    seen.push(await styleOf(s))
    const snap = (await call(t.app, 'DELETE', `/stocks/${s}/ceo-years/${first.id}`)).json().snapshot
    seen.push(await styleOf(s)) // 2019 turnaround
    for (const r of await list(s)) await call(t.app, 'DELETE', `/stocks/${s}/ceo-years/${r.id}`)
    seen.push(await styleOf(s))
    await call(t.app, 'POST', `/stocks/${s}/ceo-years/restore`, { entry: snap })
    seen.push(await styleOf(s))
    expect(seen).toEqual(['founder_led', 'turnaround', 'turnaround', 'founder_led', 'visionary', 'turnaround', null, 'visionary'])
  })

  it('TC-A-2475 the latest year wins, not the latest created or updated row', async () => {
    const s = await stock()
    await insertRow(s, 2024, 'turnaround', '2026-01-01T00:00:00Z')
    await insertRow(s, 2023, 'operator', '2026-02-01T00:00:00Z')
    const older = must((await list(s)).find((r) => r.year === 2023))
    await call(t.app, 'PATCH', `/stocks/${s}/ceo-years/${older.id}`, { ceoName: 'Touched last' })
    expect(await styleOf(s)).toBe('turnaround')
  })

  it('TC-A-2476 ceoStyle and ceoYears are refused on POST and PATCH /stocks and write nothing', async () => {
    const s = await stock()
    await post(s, body({ style: 'operator' }))
    const create = { market: 'US', ticker: `CZ${seq++}`, exchange: 'NASDAQ', name: 'X' }
    for (const extra of [{ ceoStyle: 'operator' }, { ceoStyle: null }, { ceoYears: [] }]) {
      const created = await call(t.app, 'POST', '/stocks', { ...create, ...extra })
      const patch = await call(t.app, 'PATCH', `/stocks/${s}`, extra)
      for (const res of [created, patch]) expect([res.statusCode, res.json().code, paths(res)]).toEqual([400, 'validation_failed', Object.keys(extra)])
    }
    expect((await call(t.app, 'GET', '/stocks')).json().items.some((x: { ticker: string }) => x.ticker === create.ticker)).toBe(false)
    expect(await styleOf(s)).toBe('operator')
  })
})

describe('contract and limits', () => {
  it('TC-A-2484 the five routes are in OpenAPI under bearerAuth and Stock documents ceoStyle as nullable', async () => {
    const spec = (await call(t.app, 'GET', '/openapi.json')).json()
    const base = '/stocks/{stockId}/ceo-years'
    const routes: [string, string][] = [
      [base, 'get'],
      [base, 'post'],
      [`${base}/restore`, 'post'],
      [`${base}/{ceoYearId}`, 'patch'],
      [`${base}/{ceoYearId}`, 'delete'],
    ]
    for (const [path, method] of routes) {
      const op = spec.paths[path]?.[method]
      expect(op, `${method} ${path}`).toBeTruthy()
      expect(JSON.stringify(op.security ?? spec.security)).toContain('bearerAuth')
      expect(Object.keys(op.responses)).toEqual(expect.arrayContaining(['400', '401', '404']))
    }
    for (const [path, method] of [[base, 'post'], [`${base}/restore`, 'post'], [`${base}/{ceoYearId}`, 'patch']] as const) {
      expect(Object.keys(spec.paths[path][method].responses)).toContain('409')
    }
    const stockOut = JSON.stringify(spec.paths['/stocks/{id}']?.get?.responses?.['200'] ?? spec.paths['/stocks']?.get?.responses?.['200'])
    expect(stockOut).toContain('ceoStyle')
  })

  it('TC-A-2487 every year 1900..current is accepted once (no row limit) and listed in order within 1 s', async () => {
    const s = await stock()
    const current = new Date().getUTCFullYear()
    const years = Array.from({ length: current - 1900 + 1 }, (_, i) => 1900 + i)
    for (const year of years) expect((await post(s, body({ year, ceoName: 'A', style: 'other' }))).statusCode).toBe(201)
    const repeat = await post(s, body({ year: current }))
    expect(repeat.statusCode).toBe(409)
    const start = performance.now()
    const rows = await list(s)
    expect(performance.now() - start).toBeLessThan(1000)
    expect(rows.map((r) => r.year)).toEqual([...years].reverse())
  }, 60_000)

  it('TC-A-2488 markup, SQL, long words, Thai, RTL and zero-width text are stored byte for byte', async () => {
    const texts = ["<img onerror=x>", "'; drop table app.stocks;--", 'w'.repeat(1000), 'ก้็ขิ', 'مرحبا بالعالم', 'a​b‍c']
    const s = await stock()
    for (const [i, text] of texts.entries()) {
      const res = await post(s, { year: 2000 + i, ceoName: text.slice(0, 100), style: 'other', note: text })
      expect(res.statusCode).toBe(201)
      expect(res.json()).toMatchObject({ ceoName: text.slice(0, 100), note: text })
    }
    const rows = await list(s)
    expect(rows.map((r) => r.note).sort()).toEqual([...texts].sort())
    expect((await call(t.app, 'GET', `/stocks/${s}`)).statusCode).toBe(200)
  })
})
