import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Request } from '@playwright/test'
import { openSignedIn } from './lib/sl.ts'
import { addViaUi, chooseItem, dialogOf, entry, menuBtn, openStock, pasteButton, relApi, section, seedBare, seedSrA, toastOf, ZONE } from './lib/sr.ts'

test.use({ timezoneId: ZONE, locale: 'en-US' })

const LOG = join(__dirname, '.output/dev-server.log')
const logWithoutBrowser = () =>
  readFileSync(LOG, 'utf8')
    .split('\n')
    .filter((l) => !l.includes('[vite]'))
    .join('\n')

test.describe('relations: privacy and isolation', () => {
  test('TC-E-1523: another investor cannot see or change this investor\'s relations', async ({ page }) => {
    const a = await seedSrA()
    const b = await seedBare('e2e-sr-b')
    const nvda = a.stocks['NVDA']!.id
    const rel = (await a.rel.read(nvda)).relations[0]!
    const point = (await a.rel.read(nvda)).watchPoints[0]!
    await openSignedIn(page, b.user, `/stocks/${nvda}`)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/not found/i)
    await expect(page.getByText('TSMC')).toHaveCount(0)
    const calls = [
      await b.rel.call('GET', `/stocks/${nvda}/relations`),
      await b.rel.call('PATCH', `/relations/${rel.id}`, { role: 'x' }),
      await b.rel.call('DELETE', `/relations/${rel.id}`),
      await b.rel.call('PATCH', `/watch-points/${point.id}`, { text: 'x' }),
      await b.rel.call('DELETE', `/watch-points/${point.id}`),
      await b.rel.call('POST', `/stocks/${nvda}/relations/paste`, { text: '{"suppliers":[{"name":"Z"}]}', choices: [], includeWatchPoints: false }),
    ]
    expect(calls.map((c) => c.status)).toEqual([404, 404, 404, 404, 404, 404])
    const backup = JSON.stringify(await b.api.backupJson())
    for (const secret of ['TSMC', 'Samsung', 'CoreWeave', 'ASML', 'TSMC CoWoS capacity']) expect(backup).not.toContain(secret)
    expect((await a.rel.read(nvda)).relations).toHaveLength(7)
  })

  test('TC-E-1524: every relation action stays on the app origin and the API; the paste text is in no address', async ({ page }) => {
    test.setTimeout(240_000)
    const seed = await seedBare('e2e-sr-net')
    const requests: Request[] = []
    page.on('request', (r) => requests.push(r))
    await openStock(page, seed)
    await addViaUi(page, { kind: 'Supplier', party: /Add outside company/, typed: 'Net Co', role: 'Parts' })
    await expect(toastOf(page, 'Added Net Co as a supplier')).toBeVisible()
    await chooseItem(page, menuBtn(page, 'Net Co', 'supplier'), 'Edit relation')
    await dialogOf(page).getByLabel(/^What Net Co supplies/).fill('More parts')
    await dialogOf(page).getByRole('button', { name: 'Save', exact: true }).click()
    await expect(toastOf(page, 'Relation updated')).toBeVisible()
    await section(page).getByRole('button', { name: 'Add point' }).click()
    await dialogOf(page).getByLabel('What to watch').fill('Net watch')
    await dialogOf(page).getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.locator('[data-watch-point]').filter({ hasText: 'Net watch' })).toBeVisible()
    const PASTE = 'E2E-SENT-PASTE-77aa'
    await pasteButton(page).click()
    await dialogOf(page).getByLabel('JSON').fill(JSON.stringify({ suppliers: [{ name: PASTE, ticker: 'ZZ' }] }))
    await dialogOf(page).getByRole('button', { name: 'Preview' }).click()
    await dialogOf(page).getByRole('button', { name: /^Save 1 relation/ }).click()
    await expect(toastOf(page, /relations added/)).toBeVisible()
    // The save re-reads the section and remounts its buttons; a menu opened before that is detached.
    await expect(entry(page, PASTE)).toBeVisible()
    await chooseItem(page, menuBtn(page, 'Net Co', 'supplier'), 'Delete relation')
    await expect(entry(page, 'Net Co')).toHaveCount(0)

    const origins = new Set(requests.map((r) => new URL(r.url()).origin))
    const allowed = new Set([new URL(page.url()).origin, ...requests.filter((r) => /\/relations|\/watch-points/.test(r.url())).map((r) => new URL(r.url()).origin)])
    expect([...origins].filter((o) => !allowed.has(o) && !/127\.0\.0\.1|localhost/.test(o))).toEqual([])
    expect(requests.map((r) => r.url()).filter((u) => u.includes(PASTE) || u.includes(encodeURIComponent(PASTE)))).toEqual([])
    expect(page.url()).not.toContain(PASTE)
  })

  test('TC-E-1525: names, roles, notes and watch points reach no server log line', async ({ page }) => {
    test.setTimeout(240_000)
    const seed = await seedBare('e2e-sr-log')
    const S = { company: 'E2E-SENT-CO-91bd', role: 'E2E-SENT-ROLE-91bd', note: 'E2E-SENT-NOTE-91bd', watch: 'E2E-SENT-WATCH-91bd', paste: 'E2E-SENT-PASTE-91bd', ticker: 'E2E-SENT-TKR-91bd' }
    await openStock(page, seed)
    await addViaUi(page, { kind: 'Supplier', party: /Add outside company/, typed: S.company, ticker: S.ticker, role: S.role, note: S.note })
    await expect(toastOf(page, `Added ${S.company} as a supplier`)).toBeVisible()
    await section(page).getByRole('button', { name: 'Add point' }).click()
    await dialogOf(page).getByLabel('What to watch').fill(S.watch)
    await dialogOf(page).getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.locator('[data-watch-point]').filter({ hasText: S.watch })).toBeVisible()
    await pasteButton(page).click()
    await dialogOf(page).getByLabel('JSON').fill(JSON.stringify({ customers: [{ name: S.paste }], edges_to_watch: [S.paste] }))
    await dialogOf(page).getByRole('button', { name: 'Preview' }).click()
    await dialogOf(page).getByRole('button', { name: /^Save 1 relation/ }).click()
    await expect(toastOf(page, /relations added/)).toBeVisible()
    await page.reload()
    await page.waitForTimeout(500)
    const log = logWithoutBrowser()
    for (const s of Object.values(S)) expect(log, s).not.toContain(s)
    expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain('E2E-SENT')
  })

  test('TC-E-1529: an expired session during Add ends at sign-in and the action is not repeated', async ({ page }) => {
    const seed = await seedBare('e2e-sr-exp')
    await openStock(page, seed)
    await page.route('**/api/relations', (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 401, contentType: 'application/problem+json', body: JSON.stringify({ code: 'unauthenticated', status: 401, title: 'Unauthorized' }) }) : route.continue()))
    await page.route('**/auth/v1/token**', (route) => route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid Refresh Token' }) }))
    await addViaUi(page, { kind: 'Supplier', party: /Add outside company/, typed: 'E2E-SENT-EXP-33', role: 'E2E-SENT-ROLE-33' })
    await expect(page).toHaveURL(/\/auth\/sign-in/)
    expect(page.url()).not.toContain('E2E-SENT')
    expect((await relApi(seed.api).read(seed.stocks['NVDA']!.id)).relations).toEqual([])
    expect(await relApi(seed.api).companies()).toEqual([])
  })

  test('TC-E-1532: names that look like markup are shown as text everywhere', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedBare('e2e-sr-xss')
    const NAME = '<script>alert(1)</script>'
    const NOTE = '[x](javascript:alert(1))'
    const errors: string[] = []
    let dialogs = 0
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('dialog', async (d) => { dialogs++; await d.dismiss() })
    await openStock(page, seed)
    await addViaUi(page, { kind: 'Supplier', party: /Add outside company/, typed: NAME, note: NOTE })
    await expect(toastOf(page, `Added ${NAME} as a supplier`)).toBeVisible()
    await expect(entry(page, NAME)).toContainText(NOTE)
    expect(await page.locator('main script, main img[onerror], main a[href^="javascript:"]').count()).toBe(0)
    await pasteButton(page).click()
    await dialogOf(page).getByLabel('JSON').fill(JSON.stringify({ customers: [{ name: NAME }] }))
    await dialogOf(page).getByRole('button', { name: 'Preview' }).click()
    await expect(dialogOf(page).getByRole('group', { name: new RegExp('^<script>') })).toBeVisible()
    expect(await dialogOf(page).locator('script').count()).toBe(0)
    await page.keyboard.press('Escape')
    expect(dialogs).toBe(0)
    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([])
    expect(page.url()).toMatch(/\/stocks\//)
  })
})
