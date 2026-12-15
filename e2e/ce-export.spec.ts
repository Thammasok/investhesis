import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { BackupV12, EXPORT_COLUMNS } from '../packages/domain/src/index.ts'
import { seedCeA, ZONE } from './lib/ce.ts'
import { pickLanguage } from './lib/i18n.ts'
import { asRecords, dateIn, openAs, parseCsv } from './lib/sfe.ts'
import { apiAs, chooseTarget, importButton, newUser, openSignedIn, pickFile, summaryLine } from './lib/sl.ts'

test.use({ timezoneId: ZONE, locale: 'en-US' })

async function download(page: Page, trigger: () => Promise<void>) {
  const [file] = await Promise.all([page.waitForEvent('download'), trigger()])
  return { name: file.suggestedFilename(), bytes: readFileSync((await file.path())!) }
}
const exportMenu = (page: Page) => page.getByRole('button', { name: /^(Export|ส่งออก)$/ })
const csvItem = (page: Page) => page.getByRole('menuitem', { name: /CSV/ })

test.describe('export and import carry the CEO style', () => {
  test('TC-E-2476: the stock CSV, the copied table and both backups carry ceo_style, in English and in Thai', async ({ page, context }) => {
    test.setTimeout(180_000)
    const seed = await seedCeA()
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await openAs(page, seed.user, '/stocks?ceoStyle=turnaround&ceoStyle=operator&sort=ticker')
    await exportMenu(page).click()
    const en = await download(page, () => csvItem(page).click())
    expect(en.name).toBe(`investhesis-stocks-${dateIn(ZONE)}.csv`)
    const english = asRecords(parseCsv(en.bytes.toString('utf8')))
    expect(parseCsv(en.bytes.toString('utf8'))[0]).toEqual([...EXPORT_COLUMNS])
    expect(english.map((r) => [r['ticker'], r['ceo_style']])).toEqual([['NVDA', 'turnaround'], ['PTT', 'operator']])

    await exportMenu(page).click()
    await page.getByRole('menuitem', { name: /Copy as table/ }).click()
    await expect(page.locator('[data-sonner-toast]').filter({ hasText: /^Copied 2 rows/ })).toBeVisible()
    const table = parseCsv(await page.evaluate(() => navigator.clipboard.readText()), '\t')
    expect(table[0]).toEqual([...EXPORT_COLUMNS])
    expect(asRecords(table).map((r) => r['ceo_style'])).toEqual(['turnaround', 'operator'])

    // The backups.
    await openAs(page, seed.user, '/import-export')
    const json = await download(page, () => page.getByRole('button', { name: 'Download JSON' }).click())
    const csv = await download(page, () => page.getByRole('button', { name: 'Download CSV' }).click())
    expect(json.name).toBe(`investhesis-backup-${dateIn(ZONE)}.json`)
    expect(csv.name).toBe(`investhesis-backup-${dateIn(ZONE)}.csv`)
    const backup = BackupV12.parse(JSON.parse(json.bytes.toString('utf8')))
    expect(backup.formatVersion).toBe(12)
    expect(backup.ceoYears).toHaveLength(9)
    expect(json.bytes.toString('utf8')).not.toContain(seed.user.id)
    const nvda = seed.stocks['NVDA']!.id
    expect(backup.ceoYears.filter((r) => r.stockId === nvda).map((r) => r.year)).toEqual([2024, 2023, 2021])
    expect(parseCsv(csv.bytes.toString('utf8'))[0]).toHaveLength(27)
    expect(asRecords(parseCsv(csv.bytes.toString('utf8'))).filter((r) => r['ceo_style'] !== '')).toHaveLength(7)

    // Thai: the same CSV bytes, and the same file name.
    await openAs(page, seed.user, '/stocks?ceoStyle=turnaround&ceoStyle=operator&sort=ticker')
    await pickLanguage(page, 'ไทย')
    await exportMenu(page).click()
    const th = await download(page, () => csvItem(page).click())
    expect(th.name).toBe(en.name)
    expect(th.bytes.equals(en.bytes)).toBe(true)
  })

  test('TC-E-2477: an import file with a ceo_style column warns about nothing, creates no CEO row, and the exported CSV round-trips', async ({ page }) => {
    test.setTimeout(180_000)
    const seed = await seedCeA()
    await openAs(page, seed.user, '/stocks')
    await exportMenu(page).click()
    const file = await download(page, () => csvItem(page).click())

    const fresh = await newUser('e2e-ce-imp')
    await openSignedIn(page, fresh, '/import-export/import')
    await pickFile(page, file.name, file.bytes, 'text/csv')
    await expect(page.getByRole('heading', { name: 'Review' })).toBeVisible()
    await expect(page.getByText(/ceo_style\./)).toBeVisible()
    await expect(page.getByText(/Unknown column/)).toHaveCount(0)
    await chooseTarget(page, 'New list…')
    await page.getByLabel('New list name').fill('Imported')
    await importButton(page).click()
    await expect(summaryLine(page)).toContainText('9 created · 0 skipped · 0 updated · 0 failed')

    const api = await apiAs(fresh)
    const stocks = await api.stocks()
    expect(stocks).toHaveLength(9)
    expect(stocks.every((s) => s['ceoStyle'] === null)).toBe(true)
    expect((await api.backupJson()).ceoYears).toEqual([])
    // The original account keeps its history.
    expect((await seed.api.backupJson()).ceoYears).toHaveLength(9)
    await expect.poll(async () => (await seed.api.stocks()).filter((s) => s['ceoStyle'] !== null).length).toBe(7)
  })
})
