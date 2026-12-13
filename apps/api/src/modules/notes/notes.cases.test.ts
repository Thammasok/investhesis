import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { noteText } from '@investhesis/domain'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { allNodesDoc, doc, docOf, nestedQuotes, para, seedManyNotes, seedNote, sizedDoc, txt } from '../../../test/notes.ts'
import { seedStock } from '../../../test/seed.ts'

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
const call = (app: FastifyInstance, method: Method, url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const paths = (res: { json(): { errors?: { path: string }[] } }) => (res.json().errors ?? []).map((e) => e.path).sort()
const ids = (res: { json(): { items: { id: string }[] } }) => res.json().items.map((i) => i.id)

let t: TestApp
let clock: Date | undefined
beforeAll(async () => {
  t = await buildTestApp(undefined, { now: () => clock ?? new Date() })
})
afterAll(() => t.cleanup())

const stock = (ticker: string) => seedStock(t.handle, t.userId, ticker)
const post = (stockId: string, title: string, body: unknown = doc('x')) => call(t.app, 'POST', `/stocks/${stockId}/notes`, { title, body })
const bodyText = async (id: string) => (await t.handle.pool.query('select body_text from app.notes where id = $1', [id])).rows[0]?.body_text as string
const count = async (stockId: string) => (await t.handle.pool.query('select count(*)::int n from app.notes where stock_id = $1', [stockId])).rows[0].n as number

describe('notes bodies', () => {
  it('TC-A-2840: a body round-trips and body_text equals noteText', async () => {
    const s = await stock('NA2840')
    const thai = doc('กำไรสุทธิ ปี 2569 ก่อนหักภาษี')
    for (const body of [allNodesDoc, thai, nestedQuotes(20)]) {
      const res = await post(s, 'round trip', body)
      expect(res.statusCode).toBe(201)
      const got = (await call(t.app, 'GET', `/notes/${res.json().id}`)).json()
      expect(got.body).toEqual(body)
      expect(await bodyText(got.id)).toBe(noteText(body as never))
    }
  })

  it('TC-A-2841: POST validation matrix names the path and writes nothing', async () => {
    const s = await stock('NA2841')
    const link = (href: string) => docOf(para(txt('a', [{ type: 'link', attrs: { href } }])))
    const rows: [string, unknown, unknown, string[]][] = [
      ['empty title', '', doc('a'), ['title']],
      ['blank title', '   ', doc('a'), ['title']],
      ['121 title', 'x'.repeat(121), doc('a'), ['title']],
      ['newline title', 'a\nb', doc('a'), ['title']],
      ['image', 'x', docOf({ type: 'image' }), ['body.content.0.type']],
      ['underline', 'x', docOf(para(txt('a', [{ type: 'underline' }]))), ['body.content.0.content.0.marks.0.type']],
      ['javascript link', 'x', link('javascript:alert(1)'), ['body.content.0.content.0.marks.0.attrs.href']],
      ['depth 21', 'x', nestedQuotes(21), ['deep']],
      ['50,001 chars', 'x', doc('a'.repeat(50_001)), ['body']],
      ['204,801 bytes', 'x', sizedDoc(204_801), ['body']],
      ['number title', 5, doc('a'), ['title']],
      ['html string body', 'x', '<p>x</p>', ['body']],
    ]
    for (const [label, title, body, want] of rows) {
      const res = await post(s, title as string, body)
      expect([label, res.statusCode, paths(res).map((p) => (p.length > 80 ? 'deep' : p))]).toEqual([label, 400, want])
    }
    const extra = await call(t.app, 'POST', `/stocks/${s}/notes`, { title: 'x', body: doc('a'), pinned: true })
    expect(paths(extra)).toEqual(['pinned'])
    const tooLong = await post(s, 'x', doc('a'.repeat(50_001)))
    expect(tooLong.json().errors[0].message).toMatch(/50,000/)
    expect((await post(s, 'x'.repeat(120))).statusCode).toBe(201)
    expect((await call(t.app, 'POST', '/stocks/abc/notes', { title: 'x', body: doc('a') })).statusCode).toBe(400)
    expect(await count(s)).toBe(1)
  })

  // F-NT-1: the domain measures JSON.stringify, the CHECK measures jsonb::text (which adds a space after every ':' and ',').
  it.fails('TC-A-2841 [F-NT-1]: a body of 204,800 JSON bytes is accepted, never a 500', async () => {
    const s = await stock('NA2841B')
    const res = await post(s, 'big', sizedDoc(204_800))
    expect(res.statusCode).toBe(201)
  })

  it('TC-A-2842: request shape errors are 400 or 413 with a request id, never 500', async () => {
    const s = await stock('NA2842')
    const send = (headers: Record<string, string>, payload?: string) =>
      t.app.inject({ method: 'POST', url: `/stocks/${s}/notes`, headers, ...(payload !== undefined && { payload }) })
    const json = { 'content-type': 'application/json' }
    const results = [
      await send(json),
      await send({ 'content-type': 'text/plain' }, 'hello'),
      await send(json, '{bad'),
      await send(json, 'null'),
      await send(json, JSON.stringify({ title: 'x', body: 'a'.repeat(2_000_000) })),
    ]
    expect(results.map((r) => r.statusCode)).toEqual([400, 400, 400, 400, 413])
    for (const r of results) expect(r.json().requestId).toBeTruthy()
    expect(await count(s)).toBe(0)
  })

  it('TC-A-2843: PATCH matrix', async () => {
    const s = await stock('NA2843')
    clock = new Date('2026-12-01T10:00:00Z')
    const n = (await post(s, 'Q3', doc('first'))).json()
    clock = new Date('2026-12-02T10:00:00Z')
    const patch = (b: unknown) => call(t.app, 'PATCH', `/notes/${n.id}`, b)
    const reorder = { content: n.body.content, type: 'doc' }
    for (const b of [{ title: ' Q3 ' }, { body: reorder }, {}]) {
      const res = await patch(b)
      expect([res.statusCode, res.json().updatedAt]).toEqual([200, n.updatedAt])
    }
    const both = await patch({ title: 'Q4', body: doc('second') })
    expect(both.json()).toMatchObject({ title: 'Q4', updatedAt: '2026-12-02T10:00:00.000Z' })
    expect(await bodyText(n.id)).toBe('second')
    const before = (await call(t.app, 'GET', `/notes/${n.id}`)).json()
    for (const b of [{ title: '' }, { body: docOf({ type: 'image' }) }, { pinned: true }, { stockId: s }]) {
      const res = await patch(b)
      expect([JSON.stringify(b).slice(0, 30), res.statusCode]).toEqual([JSON.stringify(b).slice(0, 30), 400])
    }
    expect((await call(t.app, 'GET', `/notes/${n.id}`)).json()).toEqual(before)
    clock = undefined
  })

  it('TC-A-2844: an edit reorders, a pin does not', async () => {
    const own = await buildTestApp()
    try {
      const s = await seedStock(own.handle, own.userId, 'NA2844')
      const at = (day: number) => `2026-12-0${day}T10:00:00Z`
      const n = [1, 2, 3].map((d) => seedNote(own.handle, own.userId, s, { title: `n${d}`, createdAt: at(d) }))
      const [n1, n2, n3] = (await Promise.all(n)) as [string, string, string]
      const n4 = await seedNote(own.handle, own.userId, s, { title: 'n4', createdAt: at(4), pinned: true })
      const list = async () => ids(await call(own.app, 'GET', '/notes'))
      expect(await list()).toEqual([n4, n3, n2, n1])
      await call(own.app, 'PATCH', `/notes/${n1}`, { title: 'n1 edited' })
      expect(await list()).toEqual([n4, n1, n3, n2])
      const stamp = async (id: string) => (await call(own.app, 'GET', `/notes/${id}`)).json().updatedAt
      const before = await stamp(n2)
      await call(own.app, 'PUT', `/notes/${n2}/pin`, { pinned: true })
      await call(own.app, 'PUT', `/notes/${n2}/pin`, { pinned: false })
      expect(await stamp(n2)).toBe(before)
      expect(await list()).toEqual([n4, n1, n3, n2])
    } finally {
      await own.cleanup()
    }
  })

  it('TC-A-2845: pin matrix', async () => {
    const s = await stock('NA2845')
    const n = (await post(s, 'Pin')).json()
    const other = await buildTestApp()
    try {
      const pin = (app: FastifyInstance, id: string, b: unknown) => call(app, 'PUT', `/notes/${id}/pin`, b)
      for (const pinned of [true, true, false]) expect((await pin(t.app, n.id, { pinned })).json()).toEqual({ id: n.id, pinned })
      for (const bad of [{ pinned: 'yes' }, {}]) expect((await pin(t.app, n.id, bad)).statusCode).toBe(400)
      expect((await pin(t.app, newUserId(), { pinned: true })).statusCode).toBe(404)
      expect((await pin(other.app, n.id, { pinned: true })).statusCode).toBe(404)
      const after = (await call(t.app, 'GET', `/notes/${n.id}`)).json()
      expect([after.updatedAt, after.body]).toEqual([n.updatedAt, n.body])
    } finally {
      await other.cleanup()
    }
  })
})

describe('delete and restore', () => {
  it('TC-A-2846: delete and restore edge cases', async () => {
    const s = await stock('NA2846')
    const n = (await post(s, 'Snap')).json()
    const del = await call(t.app, 'DELETE', `/notes/${n.id}`)
    expect((await call(t.app, 'DELETE', `/notes/${n.id}`)).statusCode).toBe(404)
    const snap = del.json().snapshot
    const restore = (entry: unknown) => call(t.app, 'POST', '/notes/restore', { entry })
    const tampered: [string, unknown, string][] = [
      ['bad body', { ...snap, body: docOf({ type: 'image' }) }, 'entry.body.content.0.type'],
      ['title 121', { ...snap, title: 'x'.repeat(121) }, 'entry.title'],
      ['extra key', { ...snap, extra: 1 }, 'entry.extra'],
      ['pinned x', { ...snap, pinned: 'x' }, 'entry.pinned'],
      ['no id', { ...snap, id: undefined }, 'entry.id'],
      ['updated before created', { ...snap, updatedAt: '2000-01-01T00:00:00.000Z' }, 'entry.updatedAt'],
    ]
    for (const [label, entry, path] of tampered) {
      const res = await restore(entry)
      expect([label, res.statusCode, paths(res)]).toEqual([label, 400, [path]])
    }
    // the stock key is ignored, a live id and another investor's id answer 409 with no data
    const back = await restore({ ...snap, stock: { ticker: 'ZZZ', name: 'Z', market: 'TH' } })
    expect(back.statusCode).toBe(201)
    expect(back.json().stock.ticker).toBe('NA2846')
    const live = await restore(snap)
    expect([live.statusCode, live.json().code]).toEqual([409, 'note_exists'])
    const other = await buildTestApp()
    try {
      const mine = await seedStock(other.handle, other.userId, 'NA2846B')
      const clash = await call(other.app, 'POST', '/notes/restore', { entry: { ...snap, stockId: mine } })
      expect([clash.statusCode, clash.json().code]).toEqual([409, 'note_exists'])
      expect(JSON.stringify(clash.json())).not.toContain('Snap')
    } finally {
      await other.cleanup()
    }
  })

  it('TC-A-2847: restore keeps what delete returned, to the millisecond', async () => {
    const s = await stock('NA2847')
    clock = new Date('2026-12-04T10:00:00.123Z')
    const n = (await post(s, 'Keep', allNodesDoc)).json()
    clock = new Date('2026-12-08T10:00:00.456Z')
    await call(t.app, 'PATCH', `/notes/${n.id}`, { title: 'Kept' })
    await call(t.app, 'PUT', `/notes/${n.id}/pin`, { pinned: true })
    clock = undefined
    const before = (await call(t.app, 'GET', `/notes/${n.id}`)).json()
    const snap = (await call(t.app, 'DELETE', `/notes/${n.id}`)).json().snapshot
    const back = await call(t.app, 'POST', '/notes/restore', { entry: snap })
    expect([back.statusCode, back.json()]).toEqual([201, before])
    expect(back.json()).toMatchObject({ createdAt: '2026-12-04T10:00:00.123Z', updatedAt: '2026-12-08T10:00:00.456Z', pinned: true })
    expect(ids(await call(t.app, 'GET', `/stocks/${s}/notes`))[0]).toBe(n.id)
  })
})

describe('limits and races', () => {
  it('TC-A-2848: limit boundaries by stock and by investor', async () => {
    const own = await buildTestApp()
    try {
      const add = (s: string, title: string) => call(own.app, 'POST', `/stocks/${s}/notes`, { title, body: doc('y') })
      const a = await seedStock(own.handle, own.userId, 'LA')
      const b = await seedStock(own.handle, own.userId, 'LB')
      await seedManyNotes(own.handle, own.userId, a, 499)
      await seedNote(own.handle, own.userId, b)
      expect((await add(a, '500th')).statusCode).toBe(201)
      const over = await add(a, '501st')
      expect([over.statusCode, over.json()]).toMatchObject([409, { code: 'note_limit', scope: 'stock', limit: 500 }])
      expect((await add(b, 'b2')).statusCode).toBe(201)
      const first = (await call(own.app, 'GET', `/stocks/${a}/notes`)).json().items[0].id
      await call(own.app, 'DELETE', `/notes/${first}`)
      expect((await add(a, 'fits again')).statusCode).toBe(201)

      const rest: string[] = []
      const at = (i: number) => rest[i] as string
      for (let i = 0; i < 20; i++) rest.push(await seedStock(own.handle, own.userId, `LR${i}`))
      const have = (await own.handle.pool.query('select count(*)::int n from app.notes where user_id = $1', [own.userId])).rows[0].n as number
      const fill = 4_999 - have
      for (let i = 0; i < 20; i++) await seedManyNotes(own.handle, own.userId, at(i), Math.floor(fill / 20) + (i < fill % 20 ? 1 : 0), `r${i}`)
      expect((await add(at(0), 'fifty hundredth')).statusCode).toBe(201)
      const full = await add(at(1), 'one too many')
      expect([full.statusCode, full.json()]).toMatchObject([409, { code: 'note_limit', scope: 'investor', limit: 5_000 }])
    } finally {
      await own.cleanup()
    }
  })

  it('TC-A-2849: restore respects both limits', async () => {
    const own = await buildTestApp()
    try {
      const s = await seedStock(own.handle, own.userId, 'RL')
      const n = (await call(own.app, 'POST', `/stocks/${s}/notes`, { title: 'aside', body: doc('x') })).json()
      const snap = (await call(own.app, 'DELETE', `/notes/${n.id}`)).json().snapshot
      await seedManyNotes(own.handle, own.userId, s, 500)
      const full = await call(own.app, 'POST', '/notes/restore', { entry: snap })
      expect([full.statusCode, full.json()]).toMatchObject([409, { code: 'note_limit', scope: 'stock' }])
      const gone = (await call(own.app, 'GET', `/stocks/${s}/notes`)).json().items[0].id
      await call(own.app, 'DELETE', `/notes/${gone}`)
      expect((await call(own.app, 'POST', '/notes/restore', { entry: snap })).statusCode).toBe(201)
    } finally {
      await own.cleanup()
    }
  })

  it('TC-A-2850: races end in one winner and never a 500', async () => {
    const own = await buildTestApp()
    try {
      const s = await seedStock(own.handle, own.userId, 'RC')
      await seedManyNotes(own.handle, own.userId, s, 499)
      const add = (title: string) => call(own.app, 'POST', `/stocks/${s}/notes`, { title, body: doc('y') })
      const five = await Promise.all([1, 2, 3, 4, 5].map((i) => add(`p${i}`)))
      expect(five.map((r) => r.statusCode).sort()).toEqual([201, 409, 409, 409, 409])

      const s2 = await seedStock(own.handle, own.userId, 'RC2')
      const n = (await call(own.app, 'POST', `/stocks/${s2}/notes`, { title: 'orig', body: doc('y') })).json()
      const snap = (await call(own.app, 'DELETE', `/notes/${n.id}`)).json().snapshot
      const three = await Promise.all([1, 2, 3].map(() => call(own.app, 'POST', '/notes/restore', { entry: snap })))
      expect(three.map((r) => r.statusCode).sort()).toEqual([201, 409, 409])

      const s3 = await seedStock(own.handle, own.userId, 'RC3')
      await seedManyNotes(own.handle, own.userId, s3, 499)
      const ghost = (await call(own.app, 'POST', `/stocks/${s2}/notes`, { title: 'ghost', body: doc('g') })).json()
      const ghostSnap = (await call(own.app, 'DELETE', `/notes/${ghost.id}`)).json().snapshot
      const moved = { ...ghostSnap, stockId: s3 }
      const mixed = await Promise.all([call(own.app, 'POST', `/stocks/${s3}/notes`, { title: 'c', body: doc('y') }), call(own.app, 'POST', '/notes/restore', { entry: moved })])
      expect(mixed.map((r) => r.statusCode).sort()).toEqual([201, 409])

      const p = (await call(own.app, 'POST', `/stocks/${s2}/notes`, { title: 'race', body: doc('y') })).json()
      const [edit, del] = await Promise.all([call(own.app, 'PATCH', `/notes/${p.id}`, { title: 'edited' }), call(own.app, 'DELETE', `/notes/${p.id}`)])
      expect(del.statusCode).toBe(200)
      expect([200, 404]).toContain(edit.statusCode)
      const q = (await call(own.app, 'POST', `/stocks/${s2}/notes`, { title: 'q', body: doc('y') })).json()
      const twoEdits = await Promise.all(['A', 'B'].map((title) => call(own.app, 'PATCH', `/notes/${q.id}`, { title })))
      expect(twoEdits.map((r) => r.statusCode)).toEqual([200, 200])
      expect(['A', 'B']).toContain((await call(own.app, 'GET', `/notes/${q.id}`)).json().title)
    } finally {
      await own.cleanup()
    }
  })
})

describe('lists, search and shape', () => {
  it('TC-A-2852: list ordering, ties and isolation', async () => {
    const own = await buildTestApp()
    const other = await own.appFor(newUserId())
    try {
      const s = await seedStock(own.handle, own.userId, 'OR')
      const stamp = '2026-12-05T10:00:00.000Z'
      const made = []
      for (let i = 0; i < 5; i++) made.push(await seedNote(own.handle, own.userId, s, { title: `t${i}`, createdAt: stamp, updatedAt: stamp }))
      const pinned = await seedNote(own.handle, own.userId, s, { title: 'pinned', pinned: true, createdAt: '2020-01-01T00:00:00Z' })
      const want = [pinned, ...[...made].sort().reverse()]
      const all = ids(await call(own.app, 'GET', '/notes'))
      expect(all).toEqual(want)
      expect(ids(await call(own.app, 'GET', `/stocks/${s}/notes`))).toEqual(want)
      expect(ids(await call(own.app, 'GET', '/notes'))).toEqual(all)
      expect((await call(other, 'GET', '/notes')).json()).toEqual({ items: [], total: 0 })
    } finally {
      await own.cleanup()
    }
  })

  it('TC-A-2853: a summary has no body, user id or text', async () => {
    const s = await stock('NA2853')
    await post(s, 'Long', doc('word '.repeat(80)))
    const item = (await call(t.app, 'GET', `/stocks/${s}/notes`)).json().items[0]
    expect(Object.keys(item).sort()).toEqual(['createdAt', 'excerpt', 'id', 'pinned', 'stock', 'stockId', 'title', 'updatedAt'])
    expect(Object.keys(item.stock).sort()).toEqual(['market', 'name', 'ticker'])
    expect([...item.excerpt].length).toBeLessThanOrEqual(160)
    expect(new Date(item.createdAt).toISOString()).toBe(item.createdAt)
  })

  it('TC-A-2853b: a list excerpt equals the one made from the whole text, also when white space folds away', async () => {
    const s = await stock('NA2853B')
    const texts = [
      ' '.repeat(400) + 'Opens with a long run of spaces',
      'a' + ' '.repeat(300) + 'b' + ' '.repeat(250) + 'c',
      'x'.repeat(250),
      'ordinary words '.repeat(40),
    ]
    for (const [i, text] of texts.entries()) await post(s, `E${i}`, doc(text))
    const items = (await call(t.app, 'GET', `/stocks/${s}/notes`)).json().items as { title: string; excerpt: string }[]
    for (const [i, text] of texts.entries()) {
      const want = [...text.replace(/\s+/g, ' ').trim()].slice(0, 160).join('')
      expect(items.find((n) => n.title === `E${i}`)?.excerpt).toBe(want)
    }
  })

  it('TC-A-2854: search matrix', async () => {
    const own = await buildTestApp()
    try {
      const s = await seedStock(own.handle, own.userId, 'SRCH')
      await own.handle.pool.query("update app.stocks set name = 'Searchable Corp' where id = $1", [s])
      const mk = (title: string, text: string) => seedNote(own.handle, own.userId, s, { title, text })
      const arr = await mk('ARR growth', 'recurring')
      const thai = await mk('งบไตรมาสที่ 3', 'กำไรสุทธิ ปี 2569')
      const accent = await mk('Café', 'résumé')
      const pct = await mk('Margin', '50% of sales')
      const under = await mk('Under', 'a_b')
      const slash = await mk('Slash', 'a\\b')
      const q = async (text: string) => {
        const res = await call(own.app, 'GET', `/notes?q=${encodeURIComponent(text)}`)
        expect([text, res.statusCode]).toEqual([text, 200])
        return ids(res).sort()
      }
      expect(await q('ARR')).toEqual([arr])
      expect(await q('arr')).toEqual([arr])
      expect(await q('ปี')).toEqual([thai])
      expect(await q('กำไร')).toEqual([thai])
      expect(await q('résumé')).toEqual([accent])
      expect(await q('\\')).toEqual([slash])
      expect(await q('%')).toEqual([pct])
      expect(await q('50%')).toEqual([pct])
      expect(await q('_')).toEqual([under])
      expect(await q('"')).toEqual([])
      expect(await q("'")).toEqual([])
      expect(await q(';--')).toEqual([])
      expect(await q('a%')).toEqual([])
      expect(await q('searchable')).toHaveLength(6)
      expect(await q('SRCH')).toHaveLength(6)
      expect((await call(own.app, 'GET', `/notes?q=${'a'.repeat(200)}`)).statusCode).toBe(200)
      for (const bad of ['a'.repeat(201), '   ']) expect((await call(own.app, 'GET', `/notes?q=${encodeURIComponent(bad)}`)).statusCode).toBe(400)
      expect((await call(own.app, 'GET', '/notes?q=ARR')).json().total).toBe(6)
    } finally {
      await own.cleanup()
    }
  })

  it('TC-A-2855: stock filter and its limits', async () => {
    const own = await buildTestApp()
    const foreign = await buildTestApp()
    try {
      const empty = await seedStock(own.handle, own.userId, 'EM')
      const full = await seedStock(own.handle, own.userId, 'FU')
      await seedNote(own.handle, own.userId, full, { title: 'alpha' })
      await seedNote(own.handle, own.userId, full, { title: 'beta' })
      const theirs = await seedStock(foreign.handle, foreign.userId, 'TH')
      const read = async (qs: string) => (await call(own.app, 'GET', `/notes${qs}`)).json()
      expect(await read(`?stockId=${empty}`)).toEqual({ items: [], total: 2 })
      expect(await read(`?stockId=${newUserId()}`)).toEqual({ items: [], total: 2 })
      expect(await read(`?stockId=${theirs}`)).toEqual({ items: [], total: 2 })
      expect((await call(own.app, 'GET', '/notes?stockId=abc')).statusCode).toBe(400)
      const both = await read(`?stockId=${full}&q=alpha`)
      expect([both.items.map((i: { title: string }) => i.title), both.total]).toEqual([['alpha'], 2])
    } finally {
      await own.cleanup()
      await foreign.cleanup()
    }
  })

  it('TC-A-2856: the stock list has no paging and 404s for a foreign stock', async () => {
    const own = await buildTestApp()
    const foreign = await buildTestApp()
    try {
      const none = await seedStock(own.handle, own.userId, 'S0')
      const one = await seedStock(own.handle, own.userId, 'S1')
      const many = await seedStock(own.handle, own.userId, 'S500')
      await seedNote(own.handle, own.userId, one)
      await seedManyNotes(own.handle, own.userId, many, 500)
      const len = async (s: string) => (await call(own.app, 'GET', `/stocks/${s}/notes`)).json().items.length
      expect([await len(none), await len(one), await len(many)]).toEqual([0, 1, 500])
      const theirs = await seedStock(foreign.handle, foreign.userId, 'TH')
      for (const id of [newUserId(), theirs]) {
        const res = await call(own.app, 'GET', `/stocks/${id}/notes`)
        expect([res.statusCode, res.json().code]).toEqual([404, 'not_found'])
      }
    } finally {
      await own.cleanup()
      await foreign.cleanup()
    }
  })

  it('TC-A-2860: stored text is inert', async () => {
    const s = await stock('NA2860')
    const res = await post(s, '<script>alert(1)</script>', doc('<img src=x onerror=alert(1)>'))
    expect(res.statusCode).toBe(201)
    const got = await call(t.app, 'GET', `/notes/${res.json().id}`)
    expect(got.json().title).toBe('<script>alert(1)</script>')
    expect(got.json().body.content[0].content[0].text).toBe('<img src=x onerror=alert(1)>')
    expect(got.headers['content-type']).toContain('application/json')
    expect(got.headers['x-content-type-options']).toBe('nosniff')
    expect(got.headers['cache-control']).toBe('no-store')
  })
})

describe('database and cascade', () => {
  it('TC-A-2861: the checks hold as the owner role, without the API', async () => {
    const s = await stock('NA2861')
    const q = (title: unknown, text: string, body: string | null, user: string = t.userId, stockId: string = s) =>
      t.handle.pool.query('insert into app.notes (user_id, stock_id, title, body, body_text) values ($1,$2,$3,$4::jsonb,$5)', [user, stockId, title, body, text])
    const ok = '{"type":"doc","content":[]}'
    await q('x'.repeat(120), 'x'.repeat(50_000), ok)
    const bodyBytes = (n: number) => `{"a": "${'x'.repeat(n - 9)}"}` // jsonb::text form is `{"a": "..."}`
    await q('edge', '', bodyBytes(204_800))
    await expect(q('x'.repeat(121), '', ok)).rejects.toMatchObject({ code: '23514' })
    await expect(q('', '', ok)).rejects.toMatchObject({ code: '23514' })
    await expect(q('a\nb', '', ok)).rejects.toMatchObject({ code: '23514' })
    await expect(q('a\rb', '', ok)).rejects.toMatchObject({ code: '23514' })
    await expect(q('x', 'x'.repeat(50_001), ok)).rejects.toMatchObject({ code: '23514' })
    await expect(q('x', '', bodyBytes(204_801))).rejects.toMatchObject({ code: '23514' })
    await expect(q('x', '', null)).rejects.toMatchObject({ code: '23502' })
    await expect(q(null, '', ok)).rejects.toMatchObject({ code: '23502' })
    await expect(q('x', '', ok, newUserId())).rejects.toMatchObject({ code: '23503' })
    const id = (await t.handle.pool.query('select id from app.notes where title = $1', ['edge'])).rows[0].id
    await expect(
      t.handle.pool.query('insert into app.notes (id, user_id, stock_id, title, body, body_text) values ($1,$2,$3,$4,$5::jsonb,$6)', [id, t.userId, s, 'dup', ok, '']),
    ).rejects.toMatchObject({ code: '23505' })
    const row = (await t.handle.pool.query('select pinned, created_at, updated_at from app.notes where id = $1', [id])).rows[0]
    expect(row.pinned).toBe(false)
    expect(row.created_at.getTime()).toBe(row.updated_at.getTime())
  })

  it('TC-A-2863: deleting a stock removes only its notes, deleting a note leaves the stock', async () => {
    const own = await buildTestApp()
    try {
      const a = await seedStock(own.handle, own.userId, 'CA')
      const b = await seedStock(own.handle, own.userId, 'CB')
      for (let i = 0; i < 3; i++) await seedNote(own.handle, own.userId, a, { title: `a${i}` })
      const keep = await seedNote(own.handle, own.userId, b, { title: 'b0' })
      await seedNote(own.handle, own.userId, b, { title: 'b1' })
      await call(own.app, 'DELETE', `/notes/${keep}`)
      expect((await call(own.app, 'GET', `/stocks/${b}/notes`)).json().items).toHaveLength(1)
      expect((await call(own.app, 'GET', `/stocks/${b}`)).statusCode).toBe(200)
      expect((await call(own.app, 'DELETE', `/stocks/${a}`)).statusCode).toBeLessThan(300)
      const titles = (await call(own.app, 'GET', '/notes')).json().items.map((i: { title: string }) => i.title)
      expect(titles).toEqual(['b1'])
      const backup = (await call(own.app, 'GET', '/exports/backup.json')).json()
      expect(backup.notes.map((n: { title: string }) => n.title)).toEqual(['b1'])
      const userId = own.userId
      await own.cleanup()
      const { rows } = await t.handle.pool.query('select count(*)::int n from app.notes where user_id = $1', [userId])
      expect(rows[0].n).toBe(0)
    } catch (e) {
      await own.cleanup().catch(() => undefined)
      throw e
    }
  })
})
