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

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
const call = (app: FastifyInstance, method: Method, url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
const heading = (text: string) => ({ type: 'doc', content: [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text }] }] })
const stock = (tk: string, user = U) => seedStock(t.handle, user, tk)
const post = (stockId: string, title: string, text = 'body', app = t.app) => call(app, 'POST', `/stocks/${stockId}/notes`, { title, body: doc(text) })
const errorPaths = (res: { json(): { errors?: { path: string }[] } }) => (res.json().errors ?? []).map((e) => e.path).sort()
const ids = (res: { json(): { items: { id: string }[] } }) => res.json().items.map((i) => i.id)

describe('notes routes', () => {
  it('TC-A-2800 create, read and list a note', async () => {
    const s = await stock('NT2800')
    const res = await call(t.app, 'POST', `/stocks/${s}/notes`, { title: 'Q3 earnings call', body: heading('Margins') })
    expect(res.statusCode).toBe(201)
    const note = res.json()
    expect(note).toMatchObject({ stockId: s, title: 'Q3 earnings call', excerpt: 'Margins', pinned: false, body: heading('Margins') })
    expect(note.createdAt).toBe(note.updatedAt)
    expect(note).not.toHaveProperty('userId')
    expect(note).not.toHaveProperty('bodyText')
    expect((await call(t.app, 'GET', `/notes/${note.id}`)).json()).toEqual(note)
    const { body: _body, ...summary } = note
    const mine = await call(t.app, 'GET', `/stocks/${s}/notes`)
    expect(mine.json().items).toEqual([{ ...summary, stock: { ticker: 'NT2800', name: expect.any(String), market: 'US' } }])
    const all = await call(t.app, 'GET', '/notes')
    expect(all.json().items.map((i: { id: string }) => i.id)).toContain(note.id)
    expect(all.json().total).toBeGreaterThanOrEqual(1)
  })

  it('TC-A-2801 list order is pinned, then last edit, then id', async () => {
    const own = await buildTestApp()
    try {
      const s = await seedStock(own.handle, own.userId, 'NT2801')
      let tick = 0
      const at = () => new Date(Date.UTC(2026, 0, 1, 0, 0, ++tick))
      const app = await buildTestApp(own.userId, { now: at })
      const n1 = await post(s, 'n1', 'x', app.app)
      const n2 = await post(s, 'n2', 'x', app.app)
      const n3 = await post(s, 'n3', 'x', app.app)
      await call(app.app, 'PUT', `/notes/${n1.json().id}/pin`, { pinned: true })
      const want = [n1, n3, n2].map((n) => n.json().id)
      expect(ids(await call(app.app, 'GET', '/notes'))).toEqual(want)
      expect(ids(await call(app.app, 'GET', `/stocks/${s}/notes`))).toEqual(want)
      await app.cleanup()
    } finally {
      await own.cleanup()
    }
  })

  it('TC-A-2802 search matches title, text, ticker and name, escaping wildcards', async () => {
    const own = await buildTestApp()
    try {
      const ptt = await seedStock(own.handle, own.userId, 'PTT')
      const adbe = await seedStock(own.handle, own.userId, 'ADBE')
      await own.handle.pool.query("update app.stocks set name = 'Adobe Inc' where id = $1", [adbe])
      const a = (await post(ptt, 'Refinery margins', 'GRM recovered', own.app)).json().id
      const b = (await post(adbe, 'Q3 call', '50% growth', own.app)).json().id
      const q = async (text: string) => ids(await call(own.app, 'GET', `/notes?q=${encodeURIComponent(text)}`))
      expect(await q('refinery')).toEqual([a])
      expect(await q('grm')).toEqual([a])
      expect(await q('ptt')).toEqual([a])
      expect(await q('adobe')).toEqual([b])
      expect(await q('50%')).toEqual([b])
      expect(await q('%')).toEqual([b])
      expect(await q('_')).toEqual([])
      expect(await q('\\')).toEqual([])
      expect((await call(own.app, 'GET', '/notes?q=refinery')).json().total).toBe(2)
    } finally {
      await own.cleanup()
    }
  })

  it('TC-A-2803 stock filter and total', async () => {
    const own = await buildTestApp()
    try {
      const [a, p] = [await seedStock(own.handle, own.userId, 'A2803'), await seedStock(own.handle, own.userId, 'P2803')]
      await post(a, 'one', 'x', own.app)
      await post(a, 'two', 'x', own.app)
      await post(p, 'three', 'x', own.app)
      const res = await call(own.app, 'GET', `/notes?stockId=${p}`)
      expect([res.json().items.length, res.json().total]).toEqual([1, 3])
      const none = await call(own.app, 'GET', `/notes?stockId=${newUserId()}`)
      expect([none.statusCode, none.json().items, none.json().total]).toEqual([200, [], 3])
    } finally {
      await own.cleanup()
    }
  })

  it('TC-A-2804 validation errors carry paths', async () => {
    const s = await stock('NT2804')
    expect(errorPaths(await post(s, ''))).toEqual(['title'])
    const image = await call(t.app, 'POST', `/stocks/${s}/notes`, { title: 'x', body: { type: 'doc', content: [{ type: 'image' }] } })
    expect([image.statusCode, errorPaths(image)]).toEqual([400, ['body.content.0.type']])
    const extra = await call(t.app, 'POST', `/stocks/${s}/notes`, { title: 'x', body: doc('a'), pinned: true })
    expect([extra.statusCode, errorPaths(extra)]).toEqual([400, ['pinned']])
    expect((await call(t.app, 'GET', '/notes?stockId=abc')).statusCode).toBe(400)
    expect((await call(t.app, 'GET', `/notes?q=${encodeURIComponent('   ')}`)).statusCode).toBe(400)
    expect((await call(t.app, 'GET', `/notes?q=${'a'.repeat(201)}`)).statusCode).toBe(400)
    expect((await call(t.app, 'GET', `/notes?q=${'a'.repeat(200)}`)).statusCode).toBe(200)
    const nul = await post(s, 'a\u0000b')
    expect([nul.statusCode, errorPaths(nul)]).toEqual([400, ['title']])
    const nulBody = await post(s, 'x', 'a\u0000b')
    expect([nulBody.statusCode, errorPaths(nulBody)]).toEqual([400, ['body']])
    const big = await post(s, 'x', 'a'.repeat(50_001))
    expect([big.statusCode, errorPaths(big)]).toEqual([400, ['body']])
    expect((await call(t.app, 'POST', `/stocks/${s}/notes`, null)).statusCode).toBe(400)
    expect((await call(t.app, 'POST', '/stocks/not-a-uuid/notes', { title: 'x', body: doc('a') })).statusCode).toBe(400)
  })

  it('TC-A-2805 edit writes only on a change', async () => {
    const s = await stock('NT2805')
    clock = new Date('2026-12-01T10:00:00Z')
    const n = (await post(s, 'Old')).json()
    clock = new Date('2026-12-02T10:00:00Z')
    const same = await call(t.app, 'PATCH', `/notes/${n.id}`, { title: ' Old ', body: { content: n.body.content, type: 'doc' } })
    expect([same.statusCode, same.json().updatedAt]).toEqual([200, n.updatedAt])
    expect((await call(t.app, 'PATCH', `/notes/${n.id}`, {})).json()).toEqual(n)
    const edited = await call(t.app, 'PATCH', `/notes/${n.id}`, { title: 'New' })
    expect(edited.json()).toMatchObject({ title: 'New', updatedAt: '2026-12-02T10:00:00.000Z', createdAt: n.createdAt })
    const body = await call(t.app, 'PATCH', `/notes/${n.id}`, { body: heading('Fresh text') })
    expect(body.json().excerpt).toBe('Fresh text')
    expect((await call(t.app, 'PATCH', `/notes/${n.id}`, { pinned: true })).statusCode).toBe(400)
    expect((await call(t.app, 'PATCH', `/notes/${n.id}`, { title: '' })).statusCode).toBe(400)
    clock = undefined
  })

  it('TC-A-2806 pin does not count as an edit', async () => {
    const s = await stock('NT2806')
    const n = (await post(s, 'Pin me')).json()
    for (const pinned of [true, true, false]) {
      const res = await call(t.app, 'PUT', `/notes/${n.id}/pin`, { pinned })
      expect([res.statusCode, res.json()]).toEqual([200, { id: n.id, pinned }])
      expect((await call(t.app, 'GET', `/notes/${n.id}`)).json()).toMatchObject({ pinned, updatedAt: n.updatedAt })
    }
    expect((await call(t.app, 'PUT', `/notes/${n.id}/pin`, { pinned: 'yes' })).statusCode).toBe(400)
    expect((await call(t.app, 'PUT', `/notes/${n.id}/pin`, {})).statusCode).toBe(400)
  })

  it('TC-A-2807 delete and restore keep everything', async () => {
    const s = await stock('NT2807')
    clock = new Date('2026-12-04T10:00:00Z')
    const n = (await post(s, 'Keep')).json()
    clock = new Date('2026-12-08T10:00:00Z')
    await call(t.app, 'PATCH', `/notes/${n.id}`, { title: 'Kept' })
    await call(t.app, 'PUT', `/notes/${n.id}/pin`, { pinned: true })
    clock = undefined
    const before = (await call(t.app, 'GET', `/notes/${n.id}`)).json()
    const del = await call(t.app, 'DELETE', `/notes/${n.id}`)
    expect([del.statusCode, del.json()]).toEqual([200, { snapshot: before }])
    expect((await call(t.app, 'GET', `/notes/${n.id}`)).statusCode).toBe(404)
    expect((await call(t.app, 'DELETE', `/notes/${n.id}`)).statusCode).toBe(404)
    const back = await call(t.app, 'POST', '/notes/restore', { entry: del.json().snapshot })
    expect([back.statusCode, back.json()]).toEqual([201, before])
    const twice = await call(t.app, 'POST', '/notes/restore', { entry: before })
    expect([twice.statusCode, twice.json().code]).toEqual([409, 'note_exists'])
    const tampered = await call(t.app, 'POST', '/notes/restore', { entry: { ...before, title: 'x'.repeat(121), extra: 1 } })
    expect([tampered.statusCode, errorPaths(tampered)]).toEqual([400, ['entry.extra', 'entry.title']])
  })

  it('TC-A-2808 restore after the stock is deleted is 404', async () => {
    const s = await stock('NT2808')
    const n = (await post(s, 'Gone')).json()
    const snapshot = (await call(t.app, 'DELETE', `/notes/${n.id}`)).json().snapshot
    expect((await call(t.app, 'DELETE', `/stocks/${s}`)).statusCode).toBeLessThan(300)
    expect((await call(t.app, 'POST', '/notes/restore', { entry: snapshot })).statusCode).toBe(404)
  })

  it('TC-A-2809 another investor sees nothing and can touch nothing', async () => {
    const s = await stock('NT2809')
    const n = (await post(s, 'Private', 'SECRETWORD')).json()
    for (const [method, url, body] of [
      ['GET', `/notes/${n.id}`],
      ['PATCH', `/notes/${n.id}`, { title: 'hijack' }],
      ['PUT', `/notes/${n.id}/pin`, { pinned: true }],
      ['DELETE', `/notes/${n.id}`],
      ['GET', `/stocks/${s}/notes`],
      ['POST', `/stocks/${s}/notes`, { title: 'x', body: doc('y') }],
    ] as [Method, string, unknown?][]) {
      const res = await call(appV, method, url, body)
      expect([method, url, res.statusCode, res.json().code]).toEqual([method, url, 404, 'not_found'])
    }
    const list = await call(appV, 'GET', '/notes?q=SECRETWORD')
    expect([list.json().items, list.json().total]).toEqual([[], 0])
    expect((await call(t.app, 'GET', `/notes/${n.id}`)).json().title).toBe('Private')
    // A restore into the other investor's stock collides on the id and leaks nothing.
    const snap = n
    const mineB = await stock('NT2809B', V)
    const clash = await call(appV, 'POST', '/notes/restore', { entry: { ...snap, stockId: mineB } })
    expect([clash.statusCode, clash.json().code]).toEqual([409, 'note_exists'])
    expect(JSON.stringify(clash.json())).not.toContain('Private')
  })

  it('TC-A-2810 limits hold under parallel creates', async () => {
    const own = await buildTestApp()
    try {
      const s = await seedStock(own.handle, own.userId, 'NT2810')
      await own.handle.pool.query(
        `insert into app.notes (user_id, stock_id, title, body, body_text) select $1, $2, 'n' || g, '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb, '' from generate_series(1, 499) g`,
        [own.userId, s],
      )
      const results = await Promise.all([1, 2, 3, 4, 5].map((i) => post(s, `p${i}`, 'x', own.app)))
      expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409, 409, 409, 409])
      const lost = results.filter((r) => r.statusCode === 409).map((r) => r.json())[0]
      expect(lost).toMatchObject({ code: 'note_limit', scope: 'stock', limit: 500 })
      const { rows } = await own.handle.pool.query('select count(*)::int n from app.notes where stock_id = $1', [s])
      expect(rows[0].n).toBe(500)

      // Investor scope: 4,999 notes elsewhere, one on this stock's neighbour.
      const other = await seedStock(own.handle, own.userId, 'NT2810B')
      await own.handle.pool.query(
        `insert into app.notes (user_id, stock_id, title, body, body_text) select $1, $2, 'm' || g, '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb, '' from generate_series(1, 4500) g`,
        [own.userId, other],
      )
      const full = await call(own.app, 'POST', `/stocks/${other}/notes`, { title: 'x', body: doc('y') })
      expect([full.statusCode, full.json()]).toMatchObject([409, { scope: 'stock' }])
      const third = await seedStock(own.handle, own.userId, 'NT2810C')
      const res = await post(third, 'x', 'y', own.app)
      expect([res.statusCode, res.json()]).toMatchObject([409, { code: 'note_limit', scope: 'investor', limit: 5000 }])
      // A restore respects the same limit.
      const snap = (await call(own.app, 'GET', `/stocks/${s}/notes`)).json().items[0]
      const del = await call(own.app, 'DELETE', `/notes/${snap.id}`)
      expect((await post(s, 'refill', 'y', own.app)).statusCode).toBe(201)
      const late = await call(own.app, 'POST', '/notes/restore', { entry: del.json().snapshot })
      expect([late.statusCode, late.json()]).toMatchObject([409, { code: 'note_limit', scope: 'stock' }])
    } finally {
      await own.cleanup()
    }
  })

  it('TC-A-2811 deleting a stock deletes its notes', async () => {
    const s = await stock('NT2811')
    const keep = await stock('NT2811K')
    for (const i of [1, 2, 3]) await post(s, `gone ${i}`)
    const kept = (await post(keep, 'stays')).json().id
    expect((await call(t.app, 'DELETE', `/stocks/${s}`)).statusCode).toBeLessThan(300)
    const all = await call(t.app, 'GET', '/notes')
    expect(all.json().items.filter((i: { title: string }) => i.title.startsWith('gone'))).toEqual([])
    expect(ids(all)).toContain(kept)
  })

  it('TC-A-2813 the database checks hold without the API', async () => {
    const s = await stock('NT2813')
    const insert = (title: string, text = '', body = '{"type":"doc","content":[]}') =>
      t.handle.pool.query('insert into app.notes (user_id, stock_id, title, body, body_text) values ($1, $2, $3, $4::jsonb, $5)', [U, s, title, body, text])
    await expect(insert('x'.repeat(121))).rejects.toMatchObject({ code: '23514' })
    await expect(insert('a\nb')).rejects.toMatchObject({ code: '23514' })
    await expect(insert('')).rejects.toMatchObject({ code: '23514' })
    await expect(insert('ok', 'x'.repeat(50_001))).rejects.toMatchObject({ code: '23514' })
    await expect(insert('ok', '', JSON.stringify({ a: 'x'.repeat(204_800) }))).rejects.toMatchObject({ code: '23514' })
    await insert('x'.repeat(120), 'x'.repeat(50_000))
    await expect(
      t.handle.pool.query('insert into app.notes (user_id, stock_id, title, body, body_text) values ($1, $2, $3, $4::jsonb, $5)', [V, s, 'x', '{}', '']),
    ).rejects.toMatchObject({ code: '23503' })
  })
})
