import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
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
const as = async () => {
  const userId = newUserId()
  return { userId, app: await t.appFor(userId) }
}
const texts = async (app: FastifyInstance, stockId: string) =>
  ((await call(app, 'GET', `/stocks/${stockId}/relations`)).json().watchPoints as { text: string }[]).map((w) => w.text)

async function withPoints(...names: string[]) {
  const c = await as()
  const stock = await seedStock(t.handle, c.userId, 'NVDA')
  const ids: string[] = []
  for (const text of names) ids.push((await call(c.app, 'POST', `/stocks/${stock}/watch-points`, { text })).json().watchPoint.id)
  return { ...c, stock, ids }
}

describe('watch points', () => {
  it('TC-U-1540 order survives delete and restore, and a move swaps', async () => {
    const w = await withPoints('P0', 'P1', 'P2')
    const deleted = await call(w.app, 'DELETE', `/watch-points/${w.ids[1]}`)
    expect(deleted.json()).toMatchObject({ index: 1, watchPoint: { text: 'P1' } })
    expect(await texts(w.app, w.stock)).toEqual(['P0', 'P2'])
    const restored = await call(w.app, 'POST', `/stocks/${w.stock}/watch-points/restore`, deleted.json())
    expect(restored.statusCode).toBe(201)
    expect(restored.json().watchPoint).toMatchObject({ id: w.ids[1], order: 1, createdAt: deleted.json().watchPoint.createdAt })
    expect(await texts(w.app, w.stock)).toEqual(['P0', 'P1', 'P2'])
    await call(w.app, 'POST', `/watch-points/${w.ids[2]}/move`, { direction: 'up' })
    expect(await texts(w.app, w.stock)).toEqual(['P0', 'P2', 'P1'])
    const end = await call(w.app, 'POST', `/watch-points/${w.ids[0]}/move`, { direction: 'up' })
    expect(end.json().watchPoint.order).toBe(0)
    expect((await call(w.app, 'POST', `/stocks/${w.stock}/watch-points/restore`, deleted.json())).json().code).toBe('watch_point_exists')
  })

  it('edits only when the text differs and refuses bad text', async () => {
    const w = await withPoints('A')
    const before = (await call(w.app, 'PATCH', `/watch-points/${w.ids[0]}`, { text: ' A ' })).json().watchPoint
    const same = (await call(w.app, 'PATCH', `/watch-points/${w.ids[0]}`, { text: 'A' })).json().watchPoint
    expect(same.updatedAt).toBe(before.updatedAt)
    expect((await call(w.app, 'PATCH', `/watch-points/${w.ids[0]}`, { text: 'B' })).json().watchPoint.text).toBe('B')
    expect((await call(w.app, 'PATCH', `/watch-points/${w.ids[0]}`, { text: '   ' })).statusCode).toBe(400)
    expect((await call(w.app, 'POST', `/stocks/${w.stock}/watch-points`, { text: 'x'.repeat(301) })).statusCode).toBe(400)
  })

  it('allows 20 points per stock and the 21st is refused', async () => {
    const w = await withPoints(...Array.from({ length: 20 }, (_, i) => `W${i}`))
    const res = await call(w.app, 'POST', `/stocks/${w.stock}/watch-points`, { text: 'one more' })
    expect([res.statusCode, res.json().code]).toEqual([409, 'watch_point_limit'])
    const restore = await call(w.app, 'POST', `/stocks/${w.stock}/watch-points/restore`, {
      watchPoint: { id: newUserId(), text: 'back', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' },
      index: 3,
    })
    expect(restore.json().code).toBe('watch_point_limit')
  })

  it('isolates two users and answers 404 for gone rows', async () => {
    const w = await withPoints('A')
    const other = await as()
    const results = await Promise.all([
      call(other.app, 'PATCH', `/watch-points/${w.ids[0]}`, { text: 'x' }),
      call(other.app, 'DELETE', `/watch-points/${w.ids[0]}`),
      call(other.app, 'POST', `/watch-points/${w.ids[0]}/move`, { direction: 'down' }),
      call(other.app, 'POST', `/stocks/${w.stock}/watch-points`, { text: 'x' }),
    ])
    expect(results.map((r) => r.statusCode)).toEqual([404, 404, 404, 404])
    await call(w.app, 'DELETE', `/stocks/${w.stock}`)
    expect((await call(w.app, 'PATCH', `/watch-points/${w.ids[0]}`, { text: 'x' })).statusCode).toBe(404)
  })
})
