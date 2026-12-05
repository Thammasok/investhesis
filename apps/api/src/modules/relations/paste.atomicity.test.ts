import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { NVIDIA_PASTE } from '../../../../../packages/domain/src/nvidia-paste.fixture.ts'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

// The fault: the Nth relation insert of a paste fails, after earlier companies and relations were written.
const fault = vi.hoisted(() => ({ failAt: 0, calls: 0 }))
vi.mock('./relations.repository.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./relations.repository.ts')>()
  return {
    ...real,
    insertRelation: (...args: Parameters<typeof real.insertRelation>) => {
      fault.calls += 1
      if (fault.failAt > 0 && fault.calls === fault.failAt) throw new Error('injected failure')
      return real.insertRelation(...args)
    },
  }
})

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

describe('paste atomicity', () => {
  it('TC-U-1541 a failing write leaves no company, relation or watch point behind', async () => {
    const userId = newUserId()
    const app = await t.appFor(userId)
    const nvda = await seedStock(t.handle, userId, 'NVDA')
    const entries = (await app.inject({ method: 'POST', url: `/stocks/${nvda}/relations/paste/preview`, payload: { text: NVIDIA_PASTE } })).json().entries as { index: number }[]
    const counts = async () =>
      (await t.handle.pool.query(
        `select (select count(*)::int from app.outside_companies where user_id = $1) c, (select count(*)::int from app.stock_relations where user_id = $1) r,
                (select count(*)::int from app.watch_points where user_id = $1) w`,
        [userId],
      )).rows[0]
    const body = { text: NVIDIA_PASTE, choices: entries.map((e) => ({ index: e.index, include: true })), includeWatchPoints: true }

    fault.calls = 0
    fault.failAt = 12
    const failed = await app.inject({ method: 'POST', url: `/stocks/${nvda}/relations/paste`, payload: body })
    fault.failAt = 0
    expect(failed.statusCode).toBe(500)
    expect(await counts()).toEqual({ c: 0, r: 0, w: 0 })

    const ok = await app.inject({ method: 'POST', url: `/stocks/${nvda}/relations/paste`, payload: body })
    expect(ok.statusCode).toBe(201)
    expect((await counts()).r).toBeGreaterThan(0)
  })
})
