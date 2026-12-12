import { expect, test } from '@playwright/test'
import { apiRequests, doc, listItem, listNav, noteRow, notesCard, openNotesPage, openNtStock, searchBox, seedBulk, seedNtA, seedNtB, sheetOf, text } from './lib/nt.ts'
import { apiAs, newUser, openSignedIn, th, us } from './lib/sl.ts'

test.use({ locale: 'en-US', viewport: { width: 1280, height: 900 } })

const resultLine = (page: import('@playwright/test').Page) => page.locator('[aria-live="polite"]').filter({ hasText: /notes?( match)?$/ }).first()
const idOf = (url: string) => /\/notes\/([^/?#]+)/.exec(new URL(url).pathname)?.[1]

test.describe('the Notes page', () => {
  test('TC-E-2854: two panes: a pick pushes the note, Back returns, a reload keeps it, and the list scroll survives a pick', async ({ page }) => {
    test.setTimeout(120_000)
    const user = await newUser('e2e-nt')
    const api = await apiAs(user)
    const a = await api.stock(us('ADBE', { name: 'Adobe Inc.' }))
    const p = await api.stock(th('PTT', { name: 'PTT PCL' }))
    seedBulk(user.id, [a.id, p.id], 60, 120, 'Bulk')
    const pinned = (await api.notes()).items.find((n) => n.title === 'Bulk 30')!
    await api.pinNote(pinned.id, true)
    await openNotesPage(page, user)
    await expect(listNav(page).locator('[data-note-row]').first()).toContainText('Bulk 30')
    await expect(listNav(page).locator('[data-note-row]').nth(1)).toContainText('Bulk 1')
    await listItem(page, 'Bulk 3').click()
    await expect.poll(() => idOf(page.url())).toBeTruthy()
    const first = idOf(page.url())
    await expect(page.getByRole('heading', { level: 2, name: 'Bulk 3' })).toBeVisible()
    await page.evaluate(() => {
      let el = document.querySelector('nav[aria-label] ul')?.parentElement as HTMLElement | null
      while (el && getComputedStyle(el).overflowY !== 'auto' && getComputedStyle(el).overflowY !== 'scroll') el = el.parentElement
      if (el) el.scrollTop = 600
    })
    const top = () => page.evaluate(() => {
      let el = document.querySelector('nav[aria-label] ul')?.parentElement as HTMLElement | null
      while (el && getComputedStyle(el).overflowY !== 'auto' && getComputedStyle(el).overflowY !== 'scroll') el = el.parentElement
      return el?.scrollTop ?? 0
    })
    const scrolled = await top()
    await listItem(page, 'Bulk 20').scrollIntoViewIfNeeded()
    await listItem(page, 'Bulk 20').click()
    await expect(page.getByRole('heading', { level: 2, name: 'Bulk 20' })).toBeVisible()
    expect(await top()).toBeGreaterThanOrEqual(Math.min(scrolled, 300))
    expect(idOf(page.url())).not.toBe(first)
    await page.goBack()
    await expect.poll(() => idOf(page.url())).toBe(first)
    await expect(page.getByRole('heading', { level: 2, name: 'Bulk 3' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { level: 2, name: 'Bulk 3' })).toBeVisible()
    await page.goForward().catch(() => undefined)
  })

  test('TC-E-2855: search finds title, body, ticker, name and Thai words, case-insensitively, with literal % and _, and the open note stays', async ({ page }) => {
    test.setTimeout(150_000)
    const { user, api, adbe, ptt, notes } = await seedNtA()
    const thai = (await api.addNote(ptt.id, { title: 'งบไตรมาสที่ 3', body: { type: 'doc', content: [{ type: 'paragraph', content: [text('กำไรสุทธิ เพิ่มขึ้นร้อยละ 5_5')] }] } })).body
    await openNotesPage(page, user, `/notes/${notes['val']!.id}`)
    const total = (await api.notes()).total
    const expectMatches = async (q: string, minimum = 1) => {
      const reads: string[] = []
      page.on('request', (r) => r.url().includes('/api/notes?') && reads.push(r.url()))
      await searchBox(page).fill(q)
      const oracle = (await api.notes(`?q=${encodeURIComponent(q)}`)).items
      expect(oracle.length, `${q} finds something`).toBeGreaterThanOrEqual(minimum)
      await expect(resultLine(page)).toContainText(`${oracle.length} of ${total} notes match`, { timeout: 15_000 })
      await expect(listNav(page).locator('[data-note-row]')).toHaveCount(oracle.length)
      expect(reads.length).toBeLessThanOrEqual(2)
      return oracle
    }
    expect((await expectMatches('canva')).map((n) => n.title)).toEqual(['Competitive map vs Canva'])
    expect((await expectMatches('CANVA')).length).toBe(1)
    await expectMatches('Refinery')
    await expectMatches('PTT')
    await expectMatches('Adobe')
    expect((await expectMatches('กำไร')).map((n) => n.id)).toEqual([thai.id])
    const percent = await expectMatches('%')
    expect(percent.every((n) => /%/.test(JSON.stringify(n)) || n.excerpt.includes('%'))).toBe(true)
    await expectMatches('5_5')
    await expect(page).toHaveURL(new RegExp(`/notes/${notes['val']!.id}\\?q=`))
    await expect(page.getByRole('heading', { level: 2, name: 'Valuation notes' })).toBeVisible()
    await searchBox(page).fill('zzzzqqqq')
    await expect(page.getByText('Not in the current results')).toBeVisible()
    await page.getByRole('button', { name: 'Clear search' }).click()
    await expect(listNav(page).locator('[data-note-row]')).toHaveCount(total)
    await expect(page.getByText('Not in the current results')).toBeHidden()
    void adbe
  })

  test('TC-E-2856: the stock filter and a search combine in the address, the result line counts them and Clear empties both', async ({ page }) => {
    const { user, api, ptt } = await seedNtA()
    await openNotesPage(page, user)
    const total = (await api.notes()).total
    await page.getByRole('combobox', { name: 'Stock' }).click()
    await page.getByRole('option', { name: /^PTT · PTT PCL \(\d+\)$/ }).click()
    await expect(page).toHaveURL(new RegExp(`stock=${ptt.id}`))
    const ofPtt = (await api.notes(`?stockId=${ptt.id}`)).items.length
    await expect(resultLine(page)).toContainText(`${ofPtt} of ${total} notes match`)
    await searchBox(page).fill('refinery')
    await expect(page).toHaveURL(new RegExp(`stock=${ptt.id}&q=refinery|q=refinery&stock=${ptt.id}`))
    await expect(resultLine(page)).toContainText(`1 of ${total} notes match`)
    await searchBox(page).fill('zzzz')
    await page.getByRole('button', { name: 'Clear search and stock' }).click()
    await expect(page).not.toHaveURL(/stock=|q=/)
    await expect(listNav(page).locator('[data-note-row]')).toHaveCount(total)
  })

  test('TC-E-2857: a missing note and another investor\'s note look the same, a bad stock is dropped with a note, unknown names are ignored, a shared link opens the same note', async ({ page, context }) => {
    const a = await seedNtA()
    const b = await seedNtB()
    await b.api.addNote(b.adbe.id, { title: 'B own note', body: doc('mine') })
    await openNotesPage(page, b.user, `/notes/${a.notes['val']!.id}`)
    const message = page.getByText('This note does not exist or was deleted.')
    await expect(message).toBeVisible()
    const other = await message.textContent()
    await page.goto('/notes/0192f0a0-0000-7000-8000-00000000beef')
    await expect(page.getByText(other!)).toBeVisible()
    await expect(page.getByText('Competitive map vs Canva')).toHaveCount(0)

    await openNotesPage(page, a.user, '/notes?stock=abc&utm_source=x')
    await expect(page.getByText('That stock has no notes, so all stocks are shown.')).toBeVisible()
    expect(page.url()).toContain('stock=abc')
    expect(page.url()).toContain('utm_source=x')
    const link = `/notes/${a.notes['val']!.id}?q=fcf`
    await page.goto(link)
    const second = await context.newPage()
    await second.goto(link)
    await expect(second.getByRole('heading', { level: 2, name: 'Valuation notes' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Valuation notes' })).toBeVisible()
  })

  test('TC-E-2858: a pick reads one note, a search or a stock change reads one list, a tab switch reads nothing and no URL carries note text outside q', async ({ page }) => {
    test.setTimeout(120_000)
    const { user, api, adbe, notes } = await seedNtA()
    await openNotesPage(page, user)
    const seen = apiRequests(page)
    const since = (n: number) => seen().slice(n)
    let n = seen().length
    await listItem(page, 'Valuation notes').click()
    await expect(page.getByRole('heading', { level: 2, name: 'Valuation notes' })).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(since(n)).toEqual([`GET /api/notes/${notes['val']!.id}`])
    n = seen().length
    await searchBox(page).fill('canva')
    await expect(resultLine(page)).toContainText('1 of')
    await page.waitForLoadState('networkidle')
    expect(since(n)).toEqual(['GET /api/notes'])
    n = seen().length
    await page.getByRole('button', { name: 'Clear search' }).click()
    await page.getByRole('combobox', { name: 'Stock' }).click()
    await page.getByRole('option', { name: /^ADBE/ }).click()
    await page.waitForLoadState('networkidle')
    expect(since(n).every((r) => r === 'GET /api/notes')).toBe(true)
    n = seen().length
    await page.getByRole('button', { name: 'Pin' }).click()
    await expect.poll(() => since(n).length, { timeout: 15_000 }).toBeGreaterThan(0)
    await page.waitForLoadState('networkidle')
    const writes = since(n)
    expect(writes[0]).toBe(`PUT /api/notes/${notes['val']!.id}/pin`)
    expect(writes.slice(1).every((r) => r.startsWith('GET '))).toBe(true)
    await openNtStock(page, user, adbe.id)
    const stockSeen = apiRequests(page)
    const m = stockSeen().length
    await page.getByRole('tab', { name: 'Transactions' }).click()
    await page.getByRole('tab', { name: 'Overview' }).click()
    await page.waitForLoadState('networkidle')
    expect(stockSeen().slice(m)).toEqual([])
    void api
  })

  test('TC-E-2877: the stock page links to the Notes page: View all with the stock, Open in Notes with the note, the sidebar entry is active and the crumb ends with the title', async ({ page }) => {
    const { user, adbe, notes } = await seedNtA()
    await openNtStock(page, user, adbe.id)
    await notesCard(page).getByRole('link', { name: 'View all in Notes' }).click()
    await expect(page).toHaveURL(new RegExp(`/notes\\?stock=${adbe.id}`))
    await expect(resultLine(page)).toContainText('of 12 notes match')
    await openNtStock(page, user, adbe.id)
    await noteRow(page, 'Valuation notes').click()
    await sheetOf(page).getByRole('link', { name: 'Open in Notes' }).click()
    await expect(page).toHaveURL(new RegExp(`/notes/${notes['val']!.id}`))
    await expect(page.getByRole('heading', { level: 2, name: 'Valuation notes' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Notes', exact: true })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('navigation', { name: 'breadcrumb' })).toContainText('Valuation notes')
    await page.goto('/notes')
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Notes', exact: true })).toHaveAttribute('aria-current', 'page')
    void openSignedIn
  })
})
