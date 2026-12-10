import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { addViaUi, card, cardHeading, deleteBtn, deleteConfirm, editBtn, fillRow, noteBox, openStock, rowFor, seedBare, seedCeA, submitBtn, toastOf, ZONE } from './lib/ce.ts'
import { openAs, parseCsv } from './lib/sfe.ts'
import { apiAs, openSignedIn, settled } from './lib/sl.ts'
import { openSheetFilter } from './lib/ce-filter.ts'

test.use({ timezoneId: ZONE, locale: 'en-US' })

const LOG = join(__dirname, '.output/dev-server.log')
const logWithoutBrowser = () =>
  readFileSync(LOG, 'utf8')
    .split('\n')
    .filter((l) => !l.includes('[vite]'))
    .join('\n')

test.describe('CEO history: privacy and isolation', () => {
  test("TC-E-2479: another investor cannot see or change this investor's CEO rows", async ({ page, browser }) => {
    test.setTimeout(120_000)
    const a = await seedCeA()
    await a.api.addCeoYear(a.stocks['PTT']!.id, { year: 2019, ceoName: 'SENTINEL-A-ONLY', style: 'other' })
    const b = await seedBare('e2e-ce-b')
    const nvda = a.stocks['NVDA']!.id
    const row = (await a.api.ceoYears(nvda))[0]!

    await openSignedIn(page, b.user, `/stocks/${nvda}`)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/not found/i)
    await expect(page.getByText('Jane Doe')).toHaveCount(0)

    const calls = [
      await b.api.call('GET', `/stocks/${nvda}/ceo-years`),
      await b.api.call('POST', `/stocks/${nvda}/ceo-years`, { year: 2000, ceoName: 'x', style: 'other' }),
      await b.api.call('PATCH', `/stocks/${nvda}/ceo-years/${row.id}`, { ceoName: 'hacked' }),
      await b.api.call('DELETE', `/stocks/${nvda}/ceo-years/${row.id}`),
      await b.api.call('POST', `/stocks/${nvda}/ceo-years/restore`, { entry: row }),
    ]
    expect(calls.map((c) => c.status)).toEqual([404, 404, 404, 404, 404])
    expect(JSON.stringify(calls.map((c) => c.body))).not.toContain('Jane Doe')

    // B's own page and backup hold none of A's rows.
    await openStock(page, b)
    await expect(page.getByText('No CEO history yet')).toBeVisible()
    const backup = JSON.stringify(await b.api.backupJson())
    for (const secret of ['Jane Doe', 'John Smith', 'SENTINEL-A-ONLY', 'Cut costs']) expect(backup).not.toContain(secret)
    expect((await a.api.ceoYears(nvda)).map((r) => r.ceoName)).toContain('Jane Doe')

    // Signed out, the stock page is not reachable.
    const out = await browser.newContext()
    const anon = await out.newPage()
    await anon.goto(`/stocks/${nvda}`)
    await expect(anon).toHaveURL(/\/auth\/sign-in/)
    await out.close()
  })

  test('TC-E-2480: a typed name and note reach no log line, no console message and no address', async ({ page }) => {
    test.setTimeout(180_000)
    const seed = await seedBare('e2e-ce-log')
    const NAME = 'SENTINEL-CEO-NAME-E2E'
    const NOTE = 'SENTINEL-CEO-NOTE-E2E'
    const consoleText: string[] = []
    const urls: string[] = []
    page.on('console', (m) => consoleText.push(m.text()))
    page.on('pageerror', (e) => consoleText.push(String(e)))
    page.on('request', (r) => urls.push(r.url()))
    page.on('framenavigated', (f) => urls.push(f.url()))
    await openStock(page, seed)
    await addViaUi(page, { year: '2020', name: NAME, style: 'Operator', note: NOTE })
    await expect(rowFor(page, 2020)).toContainText(NAME)
    await editBtn(page, 2020).click()
    await noteBox(page).fill(`${NOTE} edited`)
    await submitBtn(page).click()
    await expect(rowFor(page, 2020)).toContainText('edited')
    await deleteBtn(page, 2020).click()
    await deleteConfirm(page).getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(toastOf(page, 'Entry deleted')).toBeVisible()
    await toastOf(page, 'Entry deleted').getByRole('button', { name: 'Undo' }).click()
    await expect(rowFor(page, 2020)).toBeVisible()
    await openSheetFilter(page)
    await page.goto('/stocks?ceoStyle=operator')
    await settled(page)
    await page.reload()
    await page.waitForTimeout(500)

    const log = logWithoutBrowser()
    for (const s of [NAME, NOTE]) {
      expect(log, s).not.toContain(s)
      expect(consoleText.join('\n'), s).not.toContain(s)
      expect(urls.join('\n'), s).not.toContain(s)
    }
    expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain('SENTINEL')
  })

  test('TC-E-2486: markup in a name and a note is shown as text and never runs, in the page, the CSV and the backup', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedBare('e2e-ce-xss')
    const NAME = '<img src=x onerror="window.__x=1">'
    const NOTE = '<script>window.__x=1</script>'
    let dialogs = 0
    page.on('dialog', async (d) => {
      dialogs++
      await d.dismiss()
    })
    await openStock(page, seed)
    await addViaUi(page, { year: '2020', name: NAME, style: 'Operator', note: NOTE })
    await page.reload()
    await expect(cardHeading(page)).toBeVisible()
    await expect(rowFor(page, 2020)).toContainText(NAME)
    await expect(rowFor(page, 2020)).toContainText(NOTE)
    await expect(card(page).locator('img, script')).toHaveCount(0)
    expect(await page.evaluate(() => (window as unknown as { __x?: number }).__x)).toBeUndefined()
    await openSheetFilter(page)
    await openAs(page, seed.user, '/stocks')
    const [file] = await Promise.all([page.waitForEvent('download'), (async () => {
      await page.getByRole('button', { name: 'Export' }).click()
      await page.getByRole('menuitem', { name: /Download CSV/ }).click()
    })()])
    const csv = readFileSync((await file.path())!, 'utf8')
    expect(csv).not.toContain('onerror')
    expect(parseCsv(csv)[1]?.includes('operator')).toBe(true)
    const backup = await seed.api.backupJson()
    expect(backup.ceoYears[0]).toMatchObject({ ceoName: NAME, note: NOTE })
    expect(JSON.parse(JSON.stringify(backup.ceoYears))[0].ceoName).toBe(NAME)
    expect(dialogs).toBe(0)
  })

  test('TC-E-2488: an expired session during Save ends at sign-in with no "could not save" toast and nothing half-written', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedBare('e2e-ce-exp')
    const id = seed.stocks['NVDA']!.id
    await openStock(page, seed)
    await page.route(`**/api/stocks/${id}/ceo-years`, (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 401, contentType: 'application/problem+json', body: JSON.stringify({ code: 'unauthenticated', status: 401, title: 'Unauthorized' }) })
        : route.continue(),
    )
    await page.route('**/auth/v1/token**', (route) => route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid Refresh Token' }) }))
    await page.getByRole('button', { name: 'Add year' }).first().click()
    await fillRow(page, { year: '2020', name: 'Half Written', style: 'Operator' })
    await submitBtn(page).click()
    await expect(page).toHaveURL(/\/auth\/sign-in/)
    expect(decodeURIComponent(page.url())).toContain(`/stocks/${id}`)
    await expect(toastOf(page, /Couldn't save/)).toHaveCount(0)
    expect(await (await apiAs(seed.user)).ceoYears(id)).toEqual([])
  })
})
