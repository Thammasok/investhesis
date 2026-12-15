import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { EXPORT_COLUMNS } from '../packages/domain/src/index.ts'
import { WEB_ORIGIN } from './lib/kit.ts'
import { ADBE_FILES, adbeFiles, financialCounts, finPanel, fixtureText, nextStep, openFin, periodMenu, pickPeriodDate, seedFinA, seedFinB } from './lib/fin.ts'
import { apiAs, newUser, openSignedIn, us } from './lib/sl.ts'
import { openSt, tabOf } from './lib/st.ts'

test.use({ locale: 'en-US' })

const LOG = join(__dirname, '.output/dev-server.log')
const logWithoutBrowser = () => readFileSync(LOG, 'utf8').split('\n').filter((l) => !l.includes('[vite]')).join('\n')
export const FIN_SENTINELS = { label: 'SENTINEL-FIN-LABEL-E2E', source: 'SENTINEL-FIN-SOURCE-E2E', file: 'SENTINEL-FIN-FILE-E2E' } as const

test.describe('financials privacy and ownership', () => {
  test('TC-E-2668: Delete stock says how many periods go, from every tab, and the cascade leaves no row', async ({ page }) => {
    const { user, api, adbe } = await seedFinA()
    await openSt(page, user, adbe.id)
    for (const name of ['Overview', 'Transactions', 'CEO history', 'Financials'] as const) {
      await tabOf(page, name).click()
      await expect(tabOf(page, name)).toHaveAttribute('aria-selected', 'true')
      await page.getByRole('button', { name: 'More actions' }).click()
      await page.getByRole('menuitem', { name: /Delete/ }).click()
      const dialog = page.getByRole('alertdialog')
      await expect(dialog).toContainText('This also deletes its 31 financial periods')
      if (name !== 'Financials') {
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
      }
    }
    expect(financialCounts(adbe.id).periods).toBe(31)
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect(page).toHaveURL(/\/stocks$/)
    const res = await fetch(`http://localhost:${process.env.E2E_API_PORT ?? '3000'}/stocks/${adbe.id}`)
    expect([401, 404]).toContain(res.status)
    expect(financialCounts(adbe.id)).toEqual({ items: 0, periods: 0, values: 0 })
    await expect(api.stocks()).resolves.toEqual([])
  })

  test('TC-E-2669: another investor gets not found on the page and 404 on every financials route', async ({ page }) => {
    const a = await seedFinA()
    const b = await newUser('e2e-fin-b')
    const apiB = await apiAs(b)
    const own = await apiB.stock(us('KO', { name: 'Coca-Cola' }))
    await openSignedIn(page, b, `/stocks/${a.adbe.id}?tab=financials`)
    await expect(page.getByRole('heading', { name: /not found/i }).first()).toBeVisible()
    await expect(page.getByText('25,970,000')).toHaveCount(0)
    const id = a.adbe.id
    const period = ((await a.api.financials(id)) as unknown as { statements: { income: { annual: { periods: { id: string }[] } } } }).statements.income.annual.periods[0]!.id
    expect((await apiB.financials(id).then(() => 200, () => 404))).toBe(404)
    expect((await apiB.addPeriod(id, { statement: 'income', frequency: 'annual', ttm: false, periodEnd: '2020-01-31', currency: 'USD', values: {} })).status).toBe(404)
    expect((await apiB.patchPeriod(id, period, { values: { totalRevenue: '1' } })).status).toBe(404)
    expect((await apiB.deletePeriod(id, period)).status).toBe(404)
    expect((await apiB.restorePeriod(id, { statement: 'income' })).status).toBeGreaterThanOrEqual(400)
    expect((await apiB.importFinancials(id, adbeFiles(), {}, true)).status).toBe(404)
    expect((await apiB.importFinancials(id, adbeFiles())).status).toBe(404)
    await openSignedIn(page, b, `/stocks/${own.id}?tab=financials`)
    await expect(page.getByText('25,970,000')).toHaveCount(0)
    expect(financialCounts(id).periods).toBe(31)
  })

  test('TC-E-2670: a label, a source note and a file name typed through the UI reach no server log line', async ({ page }) => {
    const { user, adbe } = await seedFinB()
    const file = JSON.parse(fixtureText(ADBE_FILES[0])) as { source: string; annual: { items: { label: string }[] } }
    file.source = `https://example.test/${FIN_SENTINELS.source}`
    file.annual.items[0]!.label = FIN_SENTINELS.label
    await openFin(page, user, adbe.id)
    await finPanel(page).getByRole('button', { name: 'Import' }).first().click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('#fin-import-files').setInputFiles([{ name: `${FIN_SENTINELS.file}.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) }])
    await dialog.getByRole('button', { name: 'Preview' }).click()
    await dialog.getByRole('button', { name: 'Import' }).click()
    await dialog.getByRole('button', { name: 'Done' }).click()
    await expect(dialog).toBeHidden()
    await expect(finPanel(page).getByText(FIN_SENTINELS.label).first()).toBeVisible()
    await finPanel(page).getByRole('button', { name: 'Add period' }).first().click()
    await page.getByRole('dialog').getByLabel('Label (optional)', { exact: true }).fill(FIN_SENTINELS.label)
    await pickPeriodDate(page.getByRole('dialog'), '2010-11-30')
    await nextStep(page.getByRole('dialog'))
    await page.getByRole('dialog').getByRole('button', { name: 'Add period' }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
    const log = logWithoutBrowser()
    for (const s of Object.values(FIN_SENTINELS)) expect(log, s).not.toContain(s)
  })

  test('TC-E-2671: a whole flow talks only to the app origin and /api, never to Yahoo or another host', async ({ page }) => {
    const { user, adbe } = await seedFinA()
    const foreign: string[] = []
    const origins = new Set([new URL(WEB_ORIGIN).origin, `http://localhost:${process.env.E2E_API_PORT ?? '3000'}`, `http://127.0.0.1:54321`])
    page.on('request', (r) => {
      const u = new URL(r.url())
      if (!/^https?:$/.test(u.protocol)) return
      if (![...origins].some((o) => r.url().startsWith(o))) foreign.push(r.url())
    })
    await openFin(page, user, adbe.id)
    await periodMenu(page, '2025-11-30 annual income statement').click()
    await page.getByRole('menuitem', { name: 'Edit period' }).click()
    await page.getByRole('dialog').getByLabel('Total Revenue', { exact: true }).fill('1')
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
    // Focus lands on the saved period's menu once the re-read has remounted the table; a menu opened earlier is detached.
    await expect(periodMenu(page, '2025-11-30 annual income statement')).toBeFocused()
    await periodMenu(page, '2024-11-30 annual income statement').click()
    await page.getByRole('menuitem', { name: 'Delete period' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(page.getByText('Period restored')).toBeVisible()
    expect(foreign).toEqual([])
  })

  test('TC-E-2672: the backup carries formatVersion 12 with the three files, sources and no user id; the stock CSV keeps its columns', async () => {
    const { api, adbe } = await seedFinA()
    const backup = (await api.backupJson()) as unknown as { formatVersion: number; financials: { lineItems: unknown[]; periods: { values: Record<string, { source: string }> }[] } }
    expect(backup.formatVersion).toBe(12)
    expect(backup.financials.lineItems).toHaveLength(232)
    expect(backup.financials.periods).toHaveLength(31)
    const values = backup.financials.periods.flatMap((p) => Object.values(p.values))
    expect(values).toHaveLength(2096)
    expect(new Set(values.map((v) => v.source))).toEqual(new Set(['manual']))
    expect(JSON.stringify(backup)).not.toMatch(/userId|user_id/)
    const csv = await api.backup('csv')
    expect(csv.status).toBe(200)
    expect(csv.text.split('\r\n')[0]!.split(',')).toEqual([...EXPORT_COLUMNS])
    expect(adbe.id).toBeTruthy()
  })
})
