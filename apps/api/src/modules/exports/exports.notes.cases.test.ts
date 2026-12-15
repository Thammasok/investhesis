import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { BackupV12, EXPORT_COLUMNS, noteText } from '@investhesis/domain'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { filePart, multipart } from '../../../test/multipart.ts'
import { seedNote, sizedDoc } from '../../../test/notes.ts'
import { seedStock } from '../../../test/seed.ts'

// Runs between the backup's snapshot reads: a note committed here must be absent from this file.
const midway = vi.hoisted(() => ({ run: undefined as undefined | (() => Promise<void>) }))
vi.mock('../notes/notes.repository.ts', async (original) => {
  const real = await original<typeof import('../notes/notes.repository.ts')>()
  return {
    ...real,
    listNotesForUser: async (...args: Parameters<typeof real.listNotesForUser>) => {
      await midway.run?.()
      return real.listNotesForUser(...args)
    },
  }
})

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

const backup = async (app: TestApp['app']) => {
  const res = await app.inject({ method: 'GET', url: '/exports/backup.json' })
  expect(res.statusCode).toBe(200)
  return { raw: res.payload, body: BackupV12.parse(res.json()) }
}

describe('backup version 11, notes (cases)', () => {
  it('TC-A-2867: ordered by stock id, last edit, id; exact fields; a 170 KB note whole; a mid-export note absent', async () => {
    const user = newUserId()
    const app = await t.appFor(user)
    const stocks = [await seedStock(t.handle, user, 'BK1'), await seedStock(t.handle, user, 'BK2'), await seedStock(t.handle, user, 'BK3')]
    const stamp = '2026-12-05T10:00:00.000Z'
    for (const s of stocks) for (let i = 0; i < 3; i++) await seedNote(t.handle, user, s, { title: `n${i}`, createdAt: stamp, updatedAt: stamp })
    const bigBody = sizedDoc(170_000)
    const big = (await app.inject({ method: 'POST', url: `/stocks/${stocks[0]}/notes`, payload: { title: 'big', body: bigBody } })).json()
    expect(big.id).toBeTruthy()

    let late = ''
    midway.run = async () => {
      midway.run = undefined
      late = await seedNote(t.handle, user, (stocks[1] as string), { title: 'late' })
    }
    const { body, raw } = await backup(app)
    expect(late).not.toBe('')
    expect(body.formatVersion).toBe(12)
    expect(body.notes.map((n) => n.title)).not.toContain('late')
    const order = body.notes.map((n) => `${n.stockId}|${n.updatedAt}|${n.id}`)
    const sorted = [...body.notes].sort((a, b) => (a.stockId < b.stockId ? -1 : a.stockId > b.stockId ? 1 : a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : a.id < b.id ? 1 : -1))
    expect(order).toEqual(sorted.map((n) => `${n.stockId}|${n.updatedAt}|${n.id}`))
    for (const n of body.notes) expect(Object.keys(n).sort()).toEqual(['body', 'createdAt', 'id', 'pinned', 'stockId', 'text', 'title', 'updatedAt'])
    const bigRow = body.notes.find((n) => n.id === big.id)
    expect(bigRow?.body).toEqual(bigBody)
    expect(bigRow?.text).toBe(noteText(bigBody as never))
    expect(raw).not.toMatch(/"user_?[iI]d"/)
    expect((await backup(app)).body.notes.map((n) => n.title)).toContain('late')
  })

  it('TC-A-2868: no notes gives [], the CSV has the stock columns only and no notes column, an imported notes column creates no note', async () => {
    const user = newUserId()
    const app = await t.appFor(user)
    await seedStock(t.handle, user, 'BK4')
    expect((await backup(app)).body.notes).toEqual([])
    const csv = (await app.inject({ method: 'GET', url: '/exports/backup.csv' })).payload
    const header = csv.replace(/^﻿/, '').split('\r\n')[0]?.split(',') ?? []
    expect(header).toEqual([...EXPORT_COLUMNS]) // the stock columns as before the slice: none added for notes
    expect(header).not.toContain('notes')
    const file = 'ticker,market,exchange,name,notes\nNOTE1,US,NYSE,Noted Inc,this must not become a note\n'
    const preview = await app.inject({ method: 'POST', url: '/imports/preview', ...multipart([filePart(file, 'x.csv')]) })
    expect(preview.statusCode).toBe(200)
    expect(preview.json().headerWarnings).toEqual(['Unknown column "notes" ignored'])
    const confirm = await app.inject({
      method: 'POST',
      url: '/imports',
      ...multipart([{ name: 'duplicateMode', value: 'skip' }, { name: 'newListName', value: 'Imp' }, filePart(file, 'x.csv')]),
    })
    expect(confirm.statusCode).toBeLessThan(300)
    expect((await backup(app)).body.notes).toEqual([])
    expect((await app.inject({ method: 'GET', url: '/notes' })).json().total).toBe(0)
  })
})
