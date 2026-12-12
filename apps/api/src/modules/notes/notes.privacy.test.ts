import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { doc } from '../../../test/notes.ts'
import { seedStock } from '../../../test/seed.ts'

let a: TestApp
let appB: FastifyInstance
const B = newUserId()
beforeAll(async () => {
  a = await buildTestApp()
  appB = await a.appFor(B)
})
afterAll(() => a.cleanup())

const call = (app: FastifyInstance, method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })

describe('notes privacy across investors (TC-A-2858)', () => {
  it("TC-A-2858: B reaches nothing of A's: every id route is the same 404, lists and backup hold none of A's rows", async () => {
    const s = await seedStock(a.handle, a.userId, 'PV1')
    const note = (await call(a.app, 'POST', `/stocks/${s}/notes`, { title: 'SENTINEL_T private', body: doc('SENTINEL_B') })).json()
    const unknown = await call(appB, 'GET', `/notes/${newUserId()}`)
    for (const [method, url, body] of [
      ['GET', `/notes/${note.id}`],
      ['PATCH', `/notes/${note.id}`, { title: 'hijack' }],
      ['PUT', `/notes/${note.id}/pin`, { pinned: true }],
      ['DELETE', `/notes/${note.id}`],
      ['GET', `/stocks/${s}/notes`],
      ['POST', `/stocks/${s}/notes`, { title: 'x', body: doc('y') }],
    ] as const) {
      const res = await call(appB, method, url, body)
      expect([method, res.statusCode, res.json().code]).toEqual([method, 404, 'not_found'])
    }
    const bare = await call(appB, 'GET', `/notes/${note.id}`)
    expect({ ...bare.json(), requestId: 0, detail: 0 }).toEqual({ ...unknown.json(), requestId: 0, detail: 0 })
    for (const qs of ['?q=SENTINEL_T', `?stockId=${s}`, '']) {
      const res = await call(appB, 'GET', `/notes${qs}`)
      expect([qs, res.json().items, res.json().total]).toEqual([qs, [], 0])
    }
    const backup = await call(appB, 'GET', '/exports/backup.json')
    expect(backup.json().notes).toEqual([])
    expect(backup.payload).not.toContain('SENTINEL')
    // the snapshot of A's note restored into B's own stock makes B's own copy, with another owner
    const mine = await seedStock(a.handle, B, 'PV1B')
    const copy = await call(appB, 'POST', '/notes/restore', { entry: { ...note, id: newUserId(), stockId: mine } })
    expect(copy.statusCode).toBe(201)
    const owner = (await a.handle.pool.query('select user_id from app.notes where id = $1', [copy.json().id])).rows[0].user_id
    expect(owner).toBe(B)
    expect((await call(a.app, 'GET', `/notes/${note.id}`)).json().title).toBe('SENTINEL_T private')
  })
})
