import { expect, test } from '@playwright/test'
import { apiAs, openSignedIn, settled, us } from './lib/sl.ts'
import {
  addViaUi, addYear, card, cardHeading, currentLine, deleteBtn, deleteConfirm, dialog, editBtn, fillRow, nameBox, noteBox, openStock, rowFor, rowsOf, seedBare, seedCeA, submitBtn,
  toastOf, yearBox, yearsOf, ZONE,
} from './lib/ce.ts'

test.use({ timezoneId: ZONE, locale: 'en-US' })

const thisYear = () => Number(new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric' }).format(new Date()))
const nvdaId = (s: { stocks: Record<string, { id: string }> }) => s.stocks['NVDA']!.id

test.describe('CEO history: adding, editing, deleting', () => {
  test('TC-E-2470: add the first year, then an older one; the current style follows the latest year only', async ({ page }) => {
    const seed = await seedBare('e2e-ce-add')
    await openStock(page, seed)
    await expect(page.getByText('No CEO history yet')).toBeVisible()
    await expect(currentLine(page)).toHaveText('Current: not set')

    await addYear(page).click()
    await expect(dialog(page)).toBeVisible()
    await expect(yearBox(page)).toHaveValue(String(thisYear()))
    await fillRow(page, { name: 'Jane Doe', style: 'Turnaround', note: 'Cut costs.' })
    await submitBtn(page).click()
    await expect(dialog(page)).toHaveCount(0)
    await expect(rowFor(page, thisYear())).toBeVisible()
    await expect(editBtn(page, thisYear())).toBeFocused()
    await expect(currentLine(page)).toHaveText('Current: Turnaround · 1 year')

    await addViaUi(page, { year: '2021', name: 'John Smith', style: 'Founder-led' })
    await expect(currentLine(page)).toHaveText('Current: Turnaround · 2 years')
    expect(await yearsOf(page)).toEqual([String(thisYear()), '2021'])
    await expect(editBtn(page, 2021)).toBeFocused()

    const api = await seed.api.ceoYears(nvdaId(seed))
    expect(api.map((r) => [r.year, r.ceoName, r.style, r.note])).toEqual([
      [thisYear(), 'Jane Doe', 'turnaround', 'Cut costs.'],
      [2021, 'John Smith', 'founder_led', null],
    ])
  })

  test('TC-E-2471: edit, clear a note, delete with Undo, and let a delete go; each persists and the style falls back', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedCeA()
    await openStock(page, seed)
    await expect(currentLine(page)).toHaveText('Current: Turnaround · 3 years')

    await editBtn(page, 2023).click()
    await expect(nameBox(page)).toBeFocused()
    await fillRow(page, { name: 'Janet Doe', style: 'Operator' })
    await submitBtn(page).click()
    await expect(dialog(page)).toHaveCount(0)
    await expect(rowFor(page, 2023)).toContainText('Janet Doe')
    await expect(editBtn(page, 2023)).toBeFocused()

    await editBtn(page, 2024).click()
    await noteBox(page).fill('')
    await submitBtn(page).click()
    await expect(dialog(page)).toHaveCount(0)
    await expect(rowFor(page, 2024)).not.toContainText('Cut costs.')
    await page.reload()
    await expect(rowFor(page, 2023)).toContainText('Janet Doe')
    await expect(rowFor(page, 2024)).not.toContainText('Cut costs.')

    // Delete 2024 and Undo within five seconds: the same row comes back.
    const before = (await seed.api.ceoYears(nvdaId(seed))).find((r) => r.year === 2024)!
    await deleteBtn(page, 2024).click()
    await deleteConfirm(page).getByRole('button', { name: 'Delete', exact: true }).click()
    const toast = toastOf(page, 'Entry deleted')
    await expect(toast).toBeVisible()
    await expect(rowFor(page, 2024)).toHaveCount(0)
    await expect(currentLine(page)).toHaveText('Current: Operator · 2 years')
    await toast.getByRole('button', { name: 'Undo' }).click()
    await expect(rowFor(page, 2024)).toBeVisible()
    await expect(currentLine(page)).toHaveText('Current: Turnaround · 3 years')
    const back = (await seed.api.ceoYears(nvdaId(seed))).find((r) => r.year === 2024)!
    expect(back).toEqual(before)

    // Delete it again and let the toast lapse: the row stays gone and the style falls back to 2023's.
    await deleteBtn(page, 2024).click()
    await deleteConfirm(page).getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(toastOf(page, 'Entry deleted')).toBeVisible()
    await expect(toastOf(page, 'Entry deleted')).toHaveCount(0, { timeout: 10_000 })
    await expect(rowFor(page, 2024)).toHaveCount(0)
    await expect(currentLine(page)).toHaveText('Current: Operator · 2 years')
    expect((await seed.api.ceoYears(nvdaId(seed))).map((r) => r.year)).toEqual([2023, 2021])
  })
})

test.describe('CEO history: conflicts', () => {
  test('TC-E-2472: a taken year is caught on screen, a race leaves one row, and an Undo into a refilled year is refused', async ({ page, context }) => {
    test.setTimeout(180_000)
    const seed = await seedCeA()
    const id = nvdaId(seed)
    const posts: string[] = []
    page.on('request', (r) => r.method() === 'POST' && r.url().includes('/ceo-years') && posts.push(r.url()))
    await openStock(page, seed)

    // A year the list shows: refused before anything is sent.
    await addYear(page).click()
    await fillRow(page, { year: '2024', name: 'Someone', style: 'Operator' })
    await expect(dialog(page)).toContainText('2024 already has an entry (Jane Doe). Edit it instead.')
    await submitBtn(page).click()
    await expect(dialog(page)).toBeVisible()
    expect(posts).toEqual([])
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)

    // The same free year at the same moment from two pages.
    const other = await context.newPage()
    await openStock(other, seed)
    const open = async (p: typeof page) => {
      await addYear(p).click()
      await fillRow(p, { year: '2025', name: p === page ? 'First Page' : 'Second Page', style: 'Visionary' })
    }
    await open(page)
    await open(other)
    await Promise.all([submitBtn(page).click(), submitBtn(other).click()])
    await expect.poll(async () => (await seed.api.ceoYears(id)).filter((r) => r.year === 2025).length).toBe(1)
    // the loser's dialog stays, the winner's closes
    await expect.poll(async () => (await dialog(page).count()) + (await dialog(other).count())).toBe(1)
    const loser = (await dialog(page).count()) === 1 ? page : other
    await expect(dialog(loser)).toContainText('2025 already has an entry')
    await expect(nameBox(loser)).toHaveValue(/Page$/)
    await loser.keyboard.press('Escape')
    await other.close()

    // Undo after another tab refilled the year.
    await settled(page)
    await page.reload()
    await expect(cardHeading(page)).toBeVisible()
    await deleteBtn(page, 2023).click()
    await deleteConfirm(page).getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(toastOf(page, 'Entry deleted')).toBeVisible()
    const refill = await seed.api.addCeoYear(id, { year: 2023, ceoName: 'Refilled', style: 'other' })
    await toastOf(page, 'Entry deleted').getByRole('button', { name: 'Undo' }).click()
    await expect(toastOf(page, /Couldn't restore the entry: 2023 already has an entry/)).toBeVisible()
    expect((await seed.api.ceoYears(id)).find((r) => r.year === 2023)).toMatchObject({ id: refill.id, ceoName: 'Refilled' })
  })

  test('TC-E-2485: a failed read shows a local alert with Retry, a failed save keeps the dialog, the retry saves one row', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedBare('e2e-ce-res')
    const id = nvdaId(seed)
    const list = new RegExp(`/api/stocks/${id}/ceo-years$`)
    await page.route(list, (route) => (route.request().method() === 'GET' ? route.abort() : route.continue()))
    await openSignedIn(page, seed.user, `/stocks/${id}?tab=ceo`)
    await expect(card(page).getByRole('alert')).toContainText("Couldn't load the CEO history.")
    await expect(page.getByRole('heading', { level: 1 })).toContainText('NVDA')
    await expect(page.getByText(/Something went wrong|isn't available/)).toHaveCount(0)
    await expect(card(page).getByRole('button', { name: 'Add year' })).toHaveCount(0)
    await page.unroute(list)
    await card(page).getByRole('button', { name: 'Retry' }).click()
    await expect(page.getByText('No CEO history yet')).toBeVisible()

    // The save is aborted once, then answers 500 once, then goes through.
    let attempts = 0
    await page.route(list, (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      attempts++
      if (attempts === 1) return route.abort()
      if (attempts === 2) return route.fulfill({ status: 500, contentType: 'application/problem+json', body: JSON.stringify({ code: 'internal', status: 500, title: 'x', type: 'about:blank' }) })
      return route.continue()
    })
    await addYear(page).click()
    await fillRow(page, { year: '2020', name: 'Kept Name', style: 'Operator', note: 'Kept note' })
    await submitBtn(page).click()
    await expect(dialog(page).getByRole('alert')).toBeVisible()
    await expect(nameBox(page)).toHaveValue('Kept Name')
    // The submit button is aria-disabled while the fetcher settles and ignores a click then: wait for it.
    await expect(submitBtn(page)).not.toHaveAttribute('aria-disabled', 'true')
    await submitBtn(page).click()
    await expect(dialog(page).getByRole('alert')).toContainText("Couldn't save the entry")
    await expect(noteBox(page)).toHaveValue('Kept note')
    await expect(submitBtn(page)).not.toHaveAttribute('aria-disabled', 'true')
    await submitBtn(page).click()
    await expect(dialog(page)).toHaveCount(0)
    await expect(rowsOf(page)).toHaveCount(1)
    expect(attempts).toBe(3)
    expect((await seed.api.ceoYears(id)).map((r) => r.year)).toEqual([2020])
  })
})

test.describe('CEO history: the stock and the migration', () => {
  test('TC-E-2473: deleting the stock deletes its rows and only its rows', async ({ page }) => {
    const seed = await seedCeA()
    await openStock(page, seed)
    await page.getByRole('button', { name: 'More actions' }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(page).toHaveURL(/\/stocks$/)
    await page.goto(`/stocks/${nvdaId(seed)}?tab=ceo`)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/not found/i)
    const backup = await seed.api.backupJson()
    expect(backup.ceoYears.filter((r) => r.stockId === nvdaId(seed))).toEqual([])
    expect(backup.ceoYears.some((r) => r.stockId === seed.stocks['PTT']!.id)).toBe(true)
    const known = new Set(backup.stocks.map((s) => s.id))
    for (const r of backup.ceoYears) expect(known.has(r.stockId), `orphan row ${r.id}`).toBe(true)
  })

  test('TC-E-2478: stocks, lists, holdings and theses with no CEO rows read unchanged, every CEO section is empty, and adding works', async ({ page }) => {
    // The data proof of the migration on populated data is TC-A-2454; this case proves the UI path on such data.
    const seed = await seedBare('e2e-ce-mig')
    const api = seed.api
    const held = await api.stock(us('KO', { name: 'Coca-Cola Company', holding: { shares: '10', averageCost: '60' } }))
    const thesis = await api.addThesis(held.id, { type: 'buy', date: '2026-01-10', note: 'Legacy thesis' })
    await api.addToList(seed.core.id, held.id)
    await openSignedIn(page, seed.user, '/stocks')
    await settled(page)
    await expect(page.locator('table tbody a[href^="/stocks/"]').filter({ hasText: /^(NVDA|KO)$/ })).toHaveCount(2)
    await page.goto(`/stocks/${held.id}`)
    await expect(page.getByText('Legacy thesis')).toBeVisible()
    for (const stock of [seed.stocks['NVDA']!, held]) {
      await page.goto(`/stocks/${stock.id}?tab=ceo`)
      await expect(cardHeading(page)).toBeVisible()
      await expect(page.getByText('No CEO history yet')).toBeVisible()
      await expect(currentLine(page)).toHaveText('Current: not set')
    }
    expect((await api.theses(held.id)).map((t) => t.id)).toEqual([thesis.id])
    await addYear(page).click()
    await fillRow(page, { year: '2020', name: 'First Row', style: 'Other' })
    await submitBtn(page).click()
    await expect(dialog(page)).toHaveCount(0)
    await expect(currentLine(page)).toHaveText('Current: Other · 1 year')
    expect((await api.getStock(held.id))['ceoStyle']).toBe('other')
  })
})
