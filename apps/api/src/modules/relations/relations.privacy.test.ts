import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildTestApp, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

// The fault: a relation insert that throws, so the 500 path runs while sentinel text is in flight.
const force = vi.hoisted(() => ({ on: false }))
vi.mock('./relations.repository.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./relations.repository.ts')>()
  return { ...real, insertRelation: (...args: Parameters<typeof real.insertRelation>) => (force.on ? Promise.reject(new Error('injected failure')) : real.insertRelation(...args)) }
})

const logs: string[] = []
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(undefined, { logStream: { write: (line: string) => void logs.push(line) } })
})
afterAll(() => t.cleanup())

describe('privacy of the relations routes', () => {
  it('TC-A-1545 no private text reaches a log line or a problem body on any path', async () => {
    const S = { name: 'SENTINEL-NAME', ticker: 'SENTINEL-T', role: 'SENTINEL-ROLE', note: 'SENTINEL-NOTE', watch: 'SENTINEL-WATCH', paste: 'SENTINEL-PASTE' }
    const nvda = await seedStock(t.handle, t.userId, 'PRV1')
    const msft = await seedStock(t.handle, t.userId, 'PRV2')
    const send = (method: 'POST' | 'PATCH' | 'DELETE' | 'GET', url: string, payload?: unknown) => t.app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
    logs.length = 0
    const bodies: string[] = []
    const note = async (r: ReturnType<typeof send>) => {
      const res = await r
      bodies.push(res.payload)
      return res
    }

    const body = { kind: 'supplies', from: { newCompany: { name: S.name, tickerText: S.ticker } }, to: { stockId: nvda }, role: S.role, note: S.note }
    const created = (await note(send('POST', '/relations', body))).json()
    await note(send('POST', '/relations', body)) // 409
    await note(send('POST', '/relations', { ...body, criticality: S.role })) // 400
    await note(send('PATCH', `/relations/${created.relation.id}`, { note: `${S.note} 2`, role: null }))
    await note(send('PATCH', `/outside-companies/${created.relation.fromId}`, { name: `${S.name}-2`, tickerText: S.ticker, note: S.note }))
    const point = (await note(send('POST', `/stocks/${nvda}/watch-points`, { text: S.watch }))).json()
    await note(send('PATCH', `/watch-points/${point.watchPoint.id}`, { text: `${S.watch} 2` }))
    await note(send('POST', `/stocks/${nvda}/watch-points`, { text: 'x'.repeat(301) })) // 400
    const text = JSON.stringify({ focal: 'PRV1', suppliers: [{ name: S.paste, ticker: 'ZZ1', role: S.role }], edges_to_watch: [S.watch] })
    const preview = await note(send('POST', `/stocks/${nvda}/relations/paste/preview`, { text }))
    await note(send('POST', `/stocks/${nvda}/relations/paste/preview`, { text: `{ ${S.paste}` })) // 400 with line and column
    await note(send('POST', `/stocks/${nvda}/relations/paste`, { text, choices: [{ index: 0, include: true }], includeWatchPoints: true }))
    await note(send('POST', `/outside-companies/${created.relation.fromId}/link`, { stockId: msft }))
    const deleted = await note(send('DELETE', `/relations/${created.relation.id}`)).then((r) => r.json())
    if (deleted.snapshot) await note(send('POST', '/relations/restore', { snapshot: deleted.snapshot }))
    await note(send('DELETE', `/watch-points/${point.watchPoint.id}`))
    force.on = true
    const fault = await note(send('POST', '/relations', { ...body, from: { newCompany: { name: `${S.name}-3` } } }))
    force.on = false

    expect([preview.statusCode, fault.statusCode]).toEqual([200, 500])
    const joined = logs.join('\n')
    for (const sentinel of Object.values(S)) {
      expect(`${sentinel}:${joined.includes(sentinel)}`).toBe(`${sentinel}:false`)
      // Problem bodies of failures never echo the text either (successful answers do carry it: they are the data).
    }
    for (const failure of [bodies[1], bodies[2], bodies[7], bodies[9], bodies.at(-1)]) expect(failure).not.toMatch(/SENTINEL/)
    expect(logs.filter((l) => l.includes('"statusCode"')).length).toBeGreaterThanOrEqual(10)
    expect(joined).toContain('reqId')
  })
})
