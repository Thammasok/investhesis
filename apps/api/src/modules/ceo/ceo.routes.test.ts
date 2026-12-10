import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

let t: TestApp
let clock: Date | undefined
const U = newUserId()
const V = newUserId()
let appV: FastifyInstance

beforeAll(async () => {
  t = await buildTestApp(U, { now: () => clock ?? new Date() })
  appV = await t.appFor(V)
})
afterAll(() => t.cleanup())

const call = (app: FastifyInstance, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const body = (extra: Record<string, unknown> = {}) => ({ year: 2024, ceoName: 'Jane Doe', style: 'operator', ...extra })
const stock = (tk: string, user = U) => seedStock(t.handle, user, tk)
const post = (stockId: string, b: unknown) => call(t.app, 'POST', `/stocks/${stockId}/ceo-years`, b)
const paths = (res: { json(): { errors?: { path: string }[] } }) => (res.json().errors ?? []).map((e) => e.path).sort()

describe('ceo years routes', () => {
  it('create and list newest year first', async () => {
    const s = await stock('CY2400')
    for (const year of [2021, 2024, 2022]) expect((await post(s, body({ year }))).statusCode).toBe(201)
    const created = (await post(s, body({ year: 2023, note: 'a\r\nb ' }))).json()
    expect(created).toMatchObject({ stockId: s, year: 2023, note: 'a\nb', ceoName: 'Jane Doe' })
    expect(created).not.toHaveProperty('userId')
    const list = await call(t.app, 'GET', `/stocks/${s}/ceo-years`)
    expect(list.json().items.map((e: { year: number }) => e.year)).toEqual([2024, 2023, 2022, 2021])
  })

  it('validation errors carry field paths and NUL is a 400', async () => {
    const s = await stock('CY2401')
    const res = await post(s, { year: 1899, ceoName: '', style: 'boss', note: 'x'.repeat(1001) })
    expect([res.statusCode, res.json().code, paths(res)]).toEqual([400, 'validation_failed', ['ceoName', 'note', 'style', 'year']])
    expect(paths(await post(s, body({ year: 2999 })))).toEqual(['year'])
    expect(paths(await post(s, body({ extra: 1 })))).toEqual(['extra'])
    expect(paths(await post(s, body({ ceoName: 'a\u0000b' })))).toEqual(['ceoName'])
    expect((await call(t.app, 'POST', '/stocks/nope/ceo-years', body())).statusCode).toBe(400)
  })

  it('TC-U-2410 a duplicate year on create is 409 with existingId', async () => {
    const s = await stock('CY2410')
    const first = (await post(s, body())).json()
    const res = await post(s, body({ ceoName: 'B', style: 'operator' }))
    expect([res.statusCode, res.json().code, res.json().existingId]).toEqual([409, 'ceo_year_exists', first.id])
    expect((await call(t.app, 'GET', `/stocks/${s}/ceo-years`)).json().items).toHaveLength(1)
  })

  it('TC-U-2411 a patch onto a taken year is 409 and changes nothing', async () => {
    const s = await stock('CY2411')
    const a = (await post(s, body({ year: 2023 }))).json()
    const b = (await post(s, body({ year: 2024 }))).json()
    const res = await call(t.app, 'PATCH', `/stocks/${s}/ceo-years/${a.id}`, { year: 2024 })
    expect([res.statusCode, res.json().code, res.json().existingId]).toEqual([409, 'ceo_year_exists', b.id])
    expect((await call(t.app, 'GET', `/stocks/${s}/ceo-years`)).json().items.map((e: { id: string; year: number }) => [e.id, e.year])).toEqual([
      [b.id, 2024],
      [a.id, 2023],
    ])
  })

  it('TC-U-2412 a no-op patch writes nothing; a real one moves updatedAt and null clears the note', async () => {
    const s = await stock('CY2412')
    const e = (await post(s, body({ note: 'n' }))).json()
    const same = await call(t.app, 'PATCH', `/stocks/${s}/ceo-years/${e.id}`, { year: 2024, ceoName: ' Jane Doe ', style: 'operator', note: 'n' })
    expect([same.statusCode, same.json()]).toEqual([200, e])
    expect((await call(t.app, 'PATCH', `/stocks/${s}/ceo-years/${e.id}`, {})).json()).toEqual(e)
    const real = await call(t.app, 'PATCH', `/stocks/${s}/ceo-years/${e.id}`, { note: null, style: 'turnaround' })
    expect(real.json()).toMatchObject({ note: null, style: 'turnaround', createdAt: e.createdAt })
    expect(Date.parse(real.json().updatedAt)).toBeGreaterThan(Date.parse(e.updatedAt))
    const bad = await call(t.app, 'PATCH', `/stocks/${s}/ceo-years/${e.id}`, { year: 1800, userId: 'x' })
    expect([bad.statusCode, paths(bad)]).toEqual([400, ['userId', 'year']])
  })

  it('TC-U-2413 delete answers a snapshot and restore puts it back; a refilled year is 409', async () => {
    const s = await stock('CY2413')
    const e = (await post(s, body({ note: 'keep' }))).json()
    const deleted = await call(t.app, 'DELETE', `/stocks/${s}/ceo-years/${e.id}`)
    expect([deleted.statusCode, deleted.json()]).toEqual([200, { snapshot: e }])
    expect((await call(t.app, 'DELETE', `/stocks/${s}/ceo-years/${e.id}`)).statusCode).toBe(404)
    const restored = await call(t.app, 'POST', `/stocks/${s}/ceo-years/restore`, { entry: e })
    expect([restored.statusCode, restored.json()]).toEqual([201, e])
    const again = await call(t.app, 'POST', `/stocks/${s}/ceo-years/restore`, { entry: e })
    expect([again.statusCode, again.json().code, again.json().existingId]).toEqual([409, 'ceo_year_exists', e.id])
    await call(t.app, 'DELETE', `/stocks/${s}/ceo-years/${e.id}`)
    await post(s, body({ ceoName: 'Refill' }))
    expect((await call(t.app, 'POST', `/stocks/${s}/ceo-years/restore`, { entry: e })).statusCode).toBe(409)
  })

  it('restore refuses a foreign stock id, a future time, unknown keys and a missing entry', async () => {
    const [s1, s2] = [await stock('CY2416A'), await stock('CY2416B')]
    const e = (await call(t.app, 'DELETE', `/stocks/${s1}/ceo-years/${(await post(s1, body())).json().id}`)).json().snapshot
    const restore = (path: string, entry: unknown) => call(t.app, 'POST', `/stocks/${path}/ceo-years/restore`, { entry })
    expect(paths(await restore(s2, e))).toEqual(['entry.stockId'])
    expect(paths(await restore(s1, { ...e, updatedAt: new Date(Date.now() + 3_600_000).toISOString() }))).toEqual(['entry.updatedAt'])
    expect(paths(await restore(s1, { ...e, userId: 'x', id: 'nope' }))).toEqual(['entry.id', 'entry.userId'])
    expect((await call(t.app, 'POST', `/stocks/${s1}/ceo-years/restore`, {})).statusCode).toBe(400)
    expect((await restore(s1, e)).statusCode).toBe(201)
  })

  it("TC-U-2414 another user's stock and row are not found", async () => {
    const s = await stock('CY2414')
    const e = (await post(s, body())).json()
    const res = [
      await call(appV, 'GET', `/stocks/${s}/ceo-years`),
      await call(appV, 'POST', `/stocks/${s}/ceo-years`, body({ year: 2020 })),
      await call(appV, 'PATCH', `/stocks/${s}/ceo-years/${e.id}`, { ceoName: 'hacked' }),
      await call(appV, 'DELETE', `/stocks/${s}/ceo-years/${e.id}`),
      await call(appV, 'POST', `/stocks/${s}/ceo-years/restore`, { entry: { ...e, id: '0192f0a0-0000-7000-8000-0000000000e1' } }),
    ]
    expect(res.map((r) => [r.statusCode, r.json().code])).toEqual(Array(5).fill([404, 'not_found']))
    expect((await call(t.app, 'GET', `/stocks/${s}/ceo-years`)).json().items).toEqual([e])
  })

  it('the year bound uses the latest year anywhere', async () => {
    const s = await stock('CY2417')
    clock = new Date('2026-12-31T12:00:00Z')
    try {
      const ok = await post(s, body({ year: 2027 }))
      const bad = await post(s, body({ year: 2028 }))
      expect([ok.statusCode, bad.statusCode, paths(bad)]).toEqual([201, 400, ['year']])
    } finally {
      clock = undefined
    }
  })

  it('deleting a stock deletes its rows', async () => {
    const s = await stock('CY2418')
    await post(s, body())
    await t.handle.pool.query('delete from app.stocks where id = $1', [s])
    expect((await t.handle.pool.query('select count(*)::int n from app.ceo_years where stock_id = $1', [s])).rows[0].n).toBe(0)
  })
})
