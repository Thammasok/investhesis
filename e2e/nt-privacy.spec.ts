import { expect, test } from '@playwright/test'
import { BackupV12 } from '../packages/domain/src/index.ts'
import { doc, listNav, noteRow, openNotesPage, openNtStock, searchBox, seedNtA, seedNtB, sheetOf } from './lib/nt.ts'
import { apiAs, newUser, us } from './lib/sl.ts'

test.use({ locale: 'en-US', viewport: { width: 1280, height: 900 } })

// zz-api-logs.spec.ts scans the whole server log for these once every spec has run.
export const NT_SENTINELS = { title: 'SENTINEL-NT-TITLE-E2E', body: 'SENTINEL-NT-BODY-E2E', query: 'SENTINEL-NT-QUERY-E2E' } as const

test.describe('notes privacy and backup', () => {
  test("TC-E-2863: another investor sees no trace of a note, and no note text reaches the address, storage or any URL but q", async ({ page }) => {
    test.setTimeout(120_000)
    const a = await newUser('e2e-nt-a')
    const apiA = await apiAs(a)
    const stockA = await apiA.stock(us('ADBE', { name: 'Adobe Inc.' }))
    const note = (await apiA.addNote(stockA.id, { title: `${NT_SENTINELS.title} secret`, body: doc(`${NT_SENTINELS.body} text`) })).body
    const b = await seedNtB()
    await b.api.addNote(b.adbe.id, { title: 'B own note', body: doc('mine') })
    const urls: string[] = []
    const origins = new Set<string>()
    page.on('request', (r) => {
      urls.push(r.url())
      origins.add(new URL(r.url()).origin)
    })
    await openNotesPage(page, b.user, `/notes/${note.id}`)
    await expect(page.getByText('This note does not exist or was deleted.')).toBeVisible()
    await expect(page.getByText(NT_SENTINELS.title)).toHaveCount(0)
    await searchBox(page).fill(NT_SENTINELS.query)
    await expect(page.getByText(/No notes match/)).toBeVisible()
    await searchBox(page).fill(NT_SENTINELS.body)
    await expect(page.getByText(/No notes match/)).toBeVisible()
    await expect(listNav(page).getByText(NT_SENTINELS.title)).toHaveCount(0)
    // as the owner: typing in the editor and the search box
    await openNtStock(page, a, stockA.id)
    await noteRow(page, NT_SENTINELS.title).click()
    await expect(sheetOf(page)).toContainText(NT_SENTINELS.body)
    await page.keyboard.press('Escape')
    await openNotesPage(page, a, '/notes')
    await searchBox(page).fill(NT_SENTINELS.body)
    await expect(listNav(page).locator('[data-note-row]')).toHaveCount(1)
    const storage = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + location.href)
    expect(storage.replace(/q=[^&"]*/g, '')).not.toContain('SENTINEL')
    for (const u of urls.filter((x) => x.includes('/api/'))) expect(u.replace(/[?&]q=[^&]*/g, '')).not.toMatch(/SENTINEL/)
    expect([...origins].filter((o) => !/localhost|127\.0\.0\.1/.test(o))).toEqual([])
  })

  test('TC-E-2864: the JSON backup downloaded from Import / Export carries the notes with the documented fields and no user id, and the CSV keeps its headers', async ({ page }) => {
    test.setTimeout(120_000)
    const { user, api } = await seedNtA()
    await page.goto('/')
    await openNotesPage(page, user, '/import-export')
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download JSON' }).click()])
    const path = await file.path()
    const body = BackupV12.parse(JSON.parse((await import('node:fs')).readFileSync(path, 'utf8')))
    expect(body.formatVersion).toBe(12)
    expect(body.notes).toHaveLength(12)
    for (const n of body.notes) {
      expect(Object.keys(n).sort()).toEqual(['body', 'createdAt', 'id', 'pinned', 'stockId', 'text', 'title', 'updatedAt'])
    }
    expect(JSON.stringify(body)).not.toContain(user.id)
    const csv = await api.backup('csv')
    expect(csv.text.replace(/^﻿/, '').split(/\r?\n/)[0]).not.toContain('notes')
  })
})
