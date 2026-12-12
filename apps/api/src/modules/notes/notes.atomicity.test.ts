import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildTestApp, type TestApp } from '../../../test/db.ts'
import { doc } from '../../../test/notes.ts'
import { seedStock } from '../../../test/seed.ts'

// One injected failure per run: the named repository function runs for real (inside its transaction) and then throws.
const fault = vi.hoisted(() => ({ name: undefined as string | undefined, before: false, leak: false }))
vi.mock('./notes.repository.ts', async (original) => {
  const real = await original<typeof import('./notes.repository.ts')>()
  const wrap = (name: string) => async (...args: unknown[]) => {
    const fn = (real as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[name] as (...a: unknown[]) => Promise<unknown>
    if (fault.name !== name) return fn(...args)
    const boom = () =>
      fault.leak
        ? Object.assign(new Error('injected failure'), { code: '23514', severity: 'ERROR', detail: 'Failing row contains (SENTINEL_T, SENTINEL_B)', where: 'SENTINEL_Q' })
        : new Error('injected failure')
    if (fault.before) throw boom()
    await fn(...args)
    throw boom()
  }
  return { ...real, insertNote: wrap('insertNote'), updateNote: wrap('updateNote') }
})

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())
beforeEach(() => {
  fault.name = undefined
  fault.before = false
  fault.leak = false
})

const rowOf = async (id: string) => (await t.handle.pool.query('select title, body_text, updated_at from app.notes where id = $1', [id])).rows[0]
const total = async (s: string) => (await t.handle.pool.query('select count(*)::int n from app.notes where stock_id = $1', [s])).rows[0].n as number

describe('notes atomicity (TC-A-2851)', () => {
  it('TC-A-2851: a create that fails after the insert leaves no row and releases the lock', async () => {
    const s = await seedStock(t.handle, t.userId, 'AT1')
    fault.name = 'insertNote'
    const res = await t.app.inject({ method: 'POST', url: `/stocks/${s}/notes`, payload: { title: 'x', body: doc('y') } })
    expect([res.statusCode, res.json().code, typeof res.json().requestId]).toEqual([500, 'internal', 'string'])
    expect(await total(s)).toBe(0)
    fault.name = undefined
    const next = await t.app.inject({ method: 'POST', url: `/stocks/${s}/notes`, payload: { title: 'x', body: doc('y') } })
    expect(next.statusCode).toBe(201)
    expect(await total(s)).toBe(1)
  })

  it('TC-A-2851: a restore that fails after the insert leaves no row', async () => {
    const s = await seedStock(t.handle, t.userId, 'AT2')
    const n = (await t.app.inject({ method: 'POST', url: `/stocks/${s}/notes`, payload: { title: 'x', body: doc('y') } })).json()
    const snap = (await t.app.inject({ method: 'DELETE', url: `/notes/${n.id}` })).json().snapshot
    fault.name = 'insertNote'
    const res = await t.app.inject({ method: 'POST', url: '/notes/restore', payload: { entry: snap } })
    expect(res.statusCode).toBe(500)
    expect(await total(s)).toBe(0)
    fault.name = undefined
    expect((await t.app.inject({ method: 'POST', url: '/notes/restore', payload: { entry: snap } })).statusCode).toBe(201)
  })

  it('TC-A-2851: a PATCH that fails writes neither the title nor a partial body_text', async () => {
    const s = await seedStock(t.handle, t.userId, 'AT3')
    const n = (await t.app.inject({ method: 'POST', url: `/stocks/${s}/notes`, payload: { title: 'old', body: doc('old text') } })).json()
    const before = await rowOf(n.id)
    fault.name = 'updateNote'
    fault.before = true
    const res = await t.app.inject({ method: 'PATCH', url: `/notes/${n.id}`, payload: { title: 'new', body: doc('new text') } })
    expect(res.statusCode).toBe(500)
    expect(await rowOf(n.id)).toEqual(before)
    fault.name = undefined
    const next = await t.app.inject({ method: 'PATCH', url: `/notes/${n.id}`, payload: { title: 'new', body: doc('new text') } })
    expect(next.statusCode).toBe(200)
    expect((await rowOf(n.id)).body_text).toBe('new text')
  })
})

describe('a failing write logs no note text (TC-A-2859)', () => {
  it('TC-A-2859: an injected 500 and a pg check violation carry sentinels in their SQL detail and none reaches the log', async () => {
    const lines: string[] = []
    const own = await buildTestApp(undefined, { logStream: { write: (l: string) => void lines.push(l) } })
    try {
      const s = await seedStock(own.handle, own.userId, 'AT4')
      fault.name = 'insertNote'
      fault.leak = true
      const res = await own.app.inject({ method: 'POST', url: `/stocks/${s}/notes`, payload: { title: 'SENTINEL_T', body: doc('SENTINEL_B') } })
      expect(res.statusCode).toBe(500)
      expect(lines.some((l) => l.includes('"statusCode":500') || l.includes('injected failure'))).toBe(true)
      const text = lines.join('\n')
      for (const sentinel of ['SENTINEL_T', 'SENTINEL_B', 'SENTINEL_Q']) expect(text).not.toContain(sentinel)
      expect(res.payload).not.toContain('SENTINEL')
    } finally {
      await own.cleanup()
    }
  })
})
