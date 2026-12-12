import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

const logs: string[] = []
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(undefined, { logStream: { write: (line: string) => void logs.push(line) } })
})
afterAll(() => t.cleanup())

const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

describe('note privacy in logs', () => {
  it('TC-A-2812 no title, text or search text reaches a log line', async () => {
    const s = await seedStock(t.handle, t.userId, 'NT2812')
    const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
      t.app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
    logs.length = 0
    const created = await call('POST', `/stocks/${s}/notes`, { title: 'SENTINEL_T', body: doc('SENTINEL_B') })
    const id = created.json().id
    const edited = await call('PATCH', `/notes/${id}`, { title: 'SENTINEL_T2' })
    const searched = await call('GET', '/notes?q=SENTINEL_Q&stockId=' + s)
    const deleted = await call('DELETE', `/notes/${id}`)
    const restored = await call('POST', '/notes/restore', { entry: deleted.json().snapshot })
    const refused = await call('POST', `/stocks/${s}/notes`, { title: 'SENTINEL_T', body: doc('') })
    expect([created, edited, searched, deleted, restored, refused].map((r) => r.statusCode)).toEqual([201, 200, 200, 200, 201, 400])
    const text = logs.join('\n')
    for (const sentinel of ['SENTINEL_T', 'SENTINEL_B', 'SENTINEL_Q']) expect(text).not.toContain(sentinel)
    expect(text).toContain('q=[redacted]')
    expect(logs.filter((l) => l.includes('"statusCode"')).length).toBeGreaterThanOrEqual(6)
  })
})

describe('note privacy in logs, every path (TC-A-2859)', () => {
  it('TC-A-2859: failures log no title, body, excerpt or search text, and every ?q= is redacted', async () => {
    const s = await seedStock(t.handle, t.userId, 'NT2859')
    const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
      t.app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
    logs.length = 0
    const made = (await call('POST', `/stocks/${s}/notes`, { title: 'SENTINEL_T', body: doc('SENTINEL_B') })).json()
    const rows = [
      await call('POST', `/stocks/${s}/notes`, { title: 'SENTINEL_T'.padEnd(130, 'x'), body: doc('SENTINEL_B') }),
      await call('PATCH', `/notes/${made.id}`, { title: 'SENTINEL_T', pinned: true }),
      await call('GET', '/notes/00000000-0000-4000-8000-0000000000aa'),
      await call('GET', '/notes?q=SENTINEL_Q'),
      await call('GET', '/notes?q='),
      await call('GET', '/stocks?q=SENTINEL_Q'),
      await call('POST', '/notes/restore', { entry: { ...made, title: 'SENTINEL_T\n', extra: 'SENTINEL_B' } }),
    ]
    expect(rows.map((r) => r.statusCode).slice(0, 4)).toEqual([400, 400, 404, 200])
    const text = logs.join('\n')
    for (const sentinel of ['SENTINEL_T', 'SENTINEL_B', 'SENTINEL_Q']) expect(text).not.toContain(sentinel)
    expect(text).toContain('q=[redacted]')
    expect(text).not.toMatch(/[?&]q=(?!\[redacted\])/)
    for (const r of rows.filter((x) => x.statusCode >= 400)) expect(r.json().requestId).toBeTruthy()
  })
})
