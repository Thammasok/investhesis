import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildTestApp, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

// The one place a check violation can be forced: the repository writes a style the table refuses.
const force = vi.hoisted(() => ({ on: false }))
vi.mock('./ceo.repository.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./ceo.repository.ts')>()
  return { ...real, insertCeoYear: (db: never, userId: string, row: Record<string, unknown>) => real.insertCeoYear(db, userId, force.on ? ({ ...row, style: 'boss' } as never) : (row as never)) }
})

const logs: string[] = []
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(undefined, { logStream: { write: (line: string) => void logs.push(line) } })
})
afterAll(() => t.cleanup())

describe('ceo privacy in logs', () => {
  it('TC-U-2415 no name or note reaches a log line, including on a forced database error', async () => {
    const sentinels = ['SENTINEL-NAME', 'SENTINEL-NOTE']
    const s = await seedStock(t.handle, t.userId, 'CY2415')
    const body = { year: 2024, ceoName: sentinels[0], style: 'operator', note: sentinels[1] }
    const call = (method: 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
      t.app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
    logs.length = 0

    const created = await call('POST', `/stocks/${s}/ceo-years`, body)
    const patched = await call('PATCH', `/stocks/${s}/ceo-years/${created.json().id}`, { ceoName: `${sentinels[0]} 2` })
    const deleted = await call('DELETE', `/stocks/${s}/ceo-years/${created.json().id}`)
    const restored = await call('POST', `/stocks/${s}/ceo-years/restore`, { entry: deleted.json().snapshot })
    const refused = await call('POST', `/stocks/${s}/ceo-years`, { ...body, style: 'boss' })
    const clash = await call('POST', `/stocks/${s}/ceo-years`, body)
    force.on = true
    const violated = await call('POST', `/stocks/${s}/ceo-years`, { ...body, year: 2023 })
    force.on = false

    expect([created, patched, deleted, restored, refused, clash, violated].map((r) => r.statusCode)).toEqual([201, 200, 200, 201, 400, 409, 500])
    const text = logs.join('\n')
    for (const sentinel of sentinels) expect(text).not.toContain(sentinel)
    expect(violated.payload).not.toMatch(/SENTINEL/)
    expect(logs.filter((l) => l.includes('"statusCode"')).length).toBeGreaterThanOrEqual(7)
    expect(text).toContain('23514')
  })
})
