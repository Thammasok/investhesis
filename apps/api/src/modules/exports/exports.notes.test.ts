import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BackupV11, noteText } from '@investhesis/domain'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

let t: TestApp
const A = newUserId()
const B = newUserId()

beforeAll(async () => {
  t = await buildTestApp(A)
})
afterAll(() => t.cleanup())

const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
const add = (app: TestApp['app'], stockId: string, title: string, text: string) =>
  app.inject({ method: 'POST', url: `/stocks/${stockId}/notes`, payload: { title, body: doc(text) } })
const backup = async (app: TestApp['app']) => {
  const res = await app.inject({ method: 'GET', url: '/exports/backup.json' })
  expect(res.statusCode).toBe(200)
  return { text: res.payload, body: BackupV11.parse(res.json()) }
}

describe('backup version 11 holds the notes', () => {
  it("TC-A-2816 carries the caller's notes only, text from the body, stock id then last edit descending", async () => {
    const appB = await t.appFor(B)
    const adbe = await seedStock(t.handle, A, 'NBK1')
    const other = await seedStock(t.handle, A, 'NBK2')
    const sb = await seedStock(t.handle, B, 'NBKB')
    const first = (await add(t.app, adbe, 'First', 'alpha beta')).json()
    await add(t.app, adbe, 'Second', 'gamma')
    await add(t.app, other, 'Other', 'delta')
    await t.app.inject({ method: 'PUT', url: `/notes/${first.id}/pin`, payload: { pinned: true } })
    await add(appB, sb, 'B private', 'secret')
    const { body, text } = await backup(t.app)
    expect(body.formatVersion).toBe(11)
    expect(body.notes).toHaveLength(3)
    expect(body.notes.map((n) => n.title)).not.toContain('B private')
    for (const n of body.notes) expect(n.text).toBe(noteText(n.body as never))
    const stockIds = body.notes.map((n) => n.stockId)
    expect(stockIds).toEqual([...stockIds].sort())
    const mine = body.notes.filter((n) => n.stockId === adbe)
    const stamps = mine.map((n) => n.updatedAt)
    expect(stamps).toEqual([...stamps].sort().reverse())
    expect(mine.find((n) => n.title === 'First')?.pinned).toBe(true)
    expect(text).not.toMatch(/"user_?[iI]d"/)
    expect(text).not.toContain('secret')
  })

  it('TC-A-2817 the CSV backup does not change when notes are added', async () => {
    const user = newUserId()
    const app = await t.appFor(user)
    const s = await seedStock(t.handle, user, 'NBKC')
    const before = (await app.inject({ method: 'GET', url: '/exports/backup.csv' })).payload
    await add(app, s, 'csv', 'must not appear')
    const after = (await app.inject({ method: 'GET', url: '/exports/backup.csv' })).payload
    expect(after).toBe(before)
    expect(after).not.toContain('must not appear')
  })
})
