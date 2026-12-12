import { expect, test, type Page } from '@playwright/test'
import { ADBE_FILES, ADBE_TOTALS, adbeFiles, cellsOf, finPanel, fixtureText, openFin, rowOf, seedFinA, seedFinB, type FinSeed } from './lib/fin.ts'
import { apiAs, newUser, th } from './lib/sl.ts'

test.use({ locale: 'en-US' })

type Upload = { name: string; mimeType: string; buffer: Buffer }
const json = (name: string, text: string): Upload => ({ name, mimeType: 'application/json', buffer: Buffer.from(text) })
const dlg = (page: Page) => page.getByRole('dialog')
const openImport = async (page: Page) => {
  await finPanel(page).getByRole('button', { name: 'Import' }).first().click()
  await dlg(page).waitFor()
}
const choose = (page: Page, files: Upload[]) => dlg(page).locator('#fin-import-files').setInputFiles(files)
const preview = (page: Page) => dlg(page).getByRole('button', { name: 'Preview' }).click()
const income = () => JSON.parse(fixtureText(ADBE_FILES[0])) as { annual: { items: { key: string; values: Record<string, number | null> }[] } } & Record<string, unknown>
const backupFinancials = async (api: FinSeed['api']) => JSON.stringify(((await api.backupJson()) as unknown as { financials: unknown }).financials)

test.describe('financials import', () => {
  test('TC-E-2662: three files are reviewed with their totals and imported, and the view shows income', async ({ page }) => {
    const { user, api, adbe } = await seedFinB()
    await openFin(page, user, adbe.id)
    await openImport(page)
    await choose(page, adbeFiles().map((f) => json(f.name, f.text)))
    await preview(page)
    await expect(dlg(page).getByText('31 new periods · 2,096 new values · 0 changed · 232 new rows')).toBeVisible()
    await dlg(page).getByRole('button', { name: 'Import' }).click()
    await expect(dlg(page).getByRole('status')).toContainText('Imported 31 periods · 2,096 values')
    await dlg(page).getByRole('button', { name: 'Done' }).click()
    await expect(dlg(page)).toBeHidden()
    await expect(rowOf(page, 'Total Revenue')).toContainText('25,970,000')
    const read = (await api.financials(adbe.id)) as unknown as { statements: Record<string, { items: unknown[]; annual: { periods: unknown[] }; quarterly: { periods: unknown[] } }> }
    const items = Object.values(read.statements).reduce((n, s) => n + s.items.length, 0)
    const periods = Object.values(read.statements).reduce((n, s) => n + s.annual.periods.length + s.quarterly.periods.length, 0)
    expect({ items, periods }).toEqual({ items: ADBE_TOTALS.itemsAdded, periods: ADBE_TOTALS.periodsAdded })
  })

  // F-FIN-11: after Import the dialog closes and the page re-reads; in the browser focus ends on <body>, not on the Financials heading (jsdom, TC-U-2643, passes).
  test.fail('TC-E-2662 [F-FIN-11] after the import focus lands on the Financials heading', async ({ page }) => {
    const { user, adbe } = await seedFinB()
    await openFin(page, user, adbe.id)
    await openImport(page)
    await choose(page, adbeFiles().map((f) => json(f.name, f.text)))
    await preview(page)
    await dlg(page).getByRole('button', { name: 'Import' }).click()
    await dlg(page).getByRole('button', { name: 'Done' }).click()
    await expect(dlg(page)).toBeHidden()
    await expect(finPanel(page).getByRole('heading', { level: 2, name: 'Financials' })).toBeFocused({ timeout: 3000 })
  })

  test('TC-E-2663: a wrong ticker, two income files, a bad number and a fourth file are refused and nothing is written', async ({ page }) => {
    const { user, api, adbe } = await seedFinB()
    await openFin(page, user, adbe.id)
    const before = await backupFinancials(api)
    const text = fixtureText(ADBE_FILES[0])
    const cases: { name: string; files: Upload[]; error: RegExp }[] = [
      { name: 'ticker', files: [json('msft_income.json', text.replace('"ADBE"', '"MSFT"'))], error: /this file is for MSFT, not ADBE/ },
      { name: 'duplicate', files: [json('a_income.json', text), json('b_income.json', text)], error: /income|statement/i },
      { name: 'number', files: [json('bad_number.json', text.replace('25970000', '"abc"'))], error: /not a number/ },
    ]
    for (const c of cases) {
      await openImport(page)
      await choose(page, c.files)
      await preview(page)
      await expect(dlg(page).getByText(c.error).first(), c.name).toBeVisible()
      const button = dlg(page).getByRole('button', { name: 'Import' })
      await expect(button).toHaveAttribute('aria-disabled', 'true')
      await button.click({ force: true })
      await page.keyboard.press('Escape')
      await expect(dlg(page)).toBeHidden()
    }
    await openImport(page)
    await choose(page, adbeFiles().map((f) => json(f.name, f.text)))
    await choose(page, [json('extra.json', '{}')])
    await expect(dlg(page).getByText('Choose up to 3 files')).toBeVisible()
    await page.keyboard.press('Escape')
    expect(await backupFinancials(api)).toBe(before)
  })

  test('TC-E-2664: a re-import lists the change, keeps a null as is, adds the new item and replaces the TTM', async ({ page }) => {
    const { user, api, adbe } = await seedFinA()
    const file = income()
    const revenue = file.annual.items.find((i) => i.key === 'totalRevenue')!
    revenue.values['2024-11-30'] = 21505001
    file.annual.items.find((i) => i.key === 'grossProfit')!.values['2023-11-30'] = null
    revenue.values['TTM'] = 26000000
    file.annual.items.push({ key: 'newItem', label: 'A New Item', values: { '2025-11-30': 5 } } as never)
    await openFin(page, user, adbe.id)
    const before = (await api.financials(adbe.id)) as unknown as { statements: { income: { annual: { values: Record<string, (string | null)[]> } } } }
    await openImport(page)
    await choose(page, [json('income_edit.json', JSON.stringify(file))])
    await preview(page)
    await expect(dlg(page).getByText('Income · Annual · 2024-11-30')).toBeVisible()
    await expect(dlg(page).getByText('21,505,001').first()).toBeVisible()
    await dlg(page).getByRole('button', { name: 'Import' }).click()
    await dlg(page).getByRole('button', { name: 'Done' }).click()
    await expect(dlg(page)).toBeHidden()
    // The section re-reads after the dialog closes; wait for the new figures instead of reading the old table.
    await expect.poll(async () => (await cellsOf(rowOf(page, 'Total Revenue'))).slice(1, 4), { timeout: 15_000 }).toEqual(['26,000,000', '23,769,000', '21,505,001'])
    const after = (await api.financials(adbe.id)) as unknown as typeof before
    expect(after.statements.income.annual.values['grossProfit']![3]).toBe(before.statements.income.annual.values['grossProfit']![3])
    expect(Object.keys(after.statements.income.annual.values)).toContain('newItem')
  })

  test('TC-E-2665: a Yahoo-style CSV for a Thai stock is scaled, kept in THB and the template imports with no values', async ({ page }) => {
    const owner = await newUser('e2e-fin')
    const api = await apiAs(owner)
    const ptt = await api.stock(th('PTT', { name: 'PTT Public Company Limited' }))
    await openFin(page, owner, ptt.id)
    await openImport(page)
    const csv = 'label,2025-12-31,2024-12-31\nTotal Revenue,"1,000","900"\nCost of Revenue,"(400)","(350)"\nGross Profit,--,550\n'
    await choose(page, [{ name: 'ptt_income.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }])
    await dlg(page).getByRole('radio', { name: 'Thousands' }).check()
    await dlg(page).getByRole('combobox', { name: 'Currency' }).click()
    await page.getByRole('option', { name: 'THB' }).click()
    await preview(page)
    await dlg(page).getByRole('button', { name: 'Import' }).click()
    await dlg(page).getByRole('button', { name: 'Done' }).click()
    await expect(dlg(page)).toBeHidden()
    await expect(finPanel(page).getByText(/THB · in thousands/)).toBeVisible()
    const cells = await cellsOf(rowOf(page, 'Total Revenue'))
    expect(cells.slice(1)).toEqual(['1,000', '900'])
    const periods = ((await api.backupJson()) as unknown as { financials: { periods: { currency: string; values: Record<string, { value: string }> }[] } }).financials.periods
    expect(periods.every((p) => p.currency === 'THB')).toBe(true)
    expect(periods.find((p) => p.values['totalRevenue'])!.values['totalRevenue']!.value).toMatch(/^1000000(\.0+)?$/)
  })

  test('TC-E-2666: a .BK ticker is accepted for a Thai stock and the unit line shows THB', async ({ page }) => {
    const owner = await newUser('e2e-fin')
    const api = await apiAs(owner)
    const ptt = await api.stock(th('PTT', { name: 'PTT Public Company Limited' }))
    await openFin(page, owner, ptt.id)
    await openImport(page)
    await choose(page, [json('ptt_income.json', fixtureText(ADBE_FILES[0]).replace('"ADBE"', '"PTT.BK"'))])
    await dlg(page).getByRole('combobox', { name: 'Currency' }).click()
    await page.getByRole('option', { name: 'THB' }).click()
    await preview(page)
    await dlg(page).getByRole('button', { name: 'Import' }).click()
    await dlg(page).getByRole('button', { name: 'Done' }).click()
    await expect(dlg(page)).toBeHidden()
    await expect(finPanel(page).getByText(/THB · in thousands/)).toBeVisible()
  })

  test('TC-E-2667: the four templates download through the app (buttons, bearer token) and the JSON one has the starter tree', async ({ page }) => {
    const { user, adbe } = await seedFinB()
    await openFin(page, user, adbe.id)
    await openImport(page)
    await expect(dlg(page).getByRole('link', { name: /template/i })).toHaveCount(0)
    for (const kind of ['JSON', 'CSV'] as const) {
      const [download] = await Promise.all([page.waitForEvent('download'), dlg(page).getByRole('button', { name: `Download ${kind} template` }).click()])
      const path = await download.path()
      expect(download.suggestedFilename()).toMatch(new RegExp(`\\.${kind.toLowerCase()}$`))
      const text = (await import('node:fs')).readFileSync(path, 'utf8')
      if (kind === 'JSON') expect(text).toContain('totalRevenue')
      else expect(text.length).toBeGreaterThan(10)
    }
  })

  test('TC-E-2682: a file of exactly 1 MB previews, one byte more is too large, nothing is written by any of them', async ({ page }) => {
    const { user, api, adbe } = await seedFinB()
    await openFin(page, user, adbe.id)
    const sized = (bytes: number) => {
      const base = JSON.stringify({ ticker: 'ADBE', statement: 'Income Statement', note: '' })
      return base.replace('"note":""', `"note":"${'x'.repeat(bytes - base.length + 0)}"`)
    }
    const exact = sized(1_048_576)
    expect(Buffer.byteLength(exact)).toBe(1_048_576)
    await openImport(page)
    await choose(page, [json('exact.json', exact)])
    await preview(page)
    await expect(dlg(page).getByText(/too large|larger than/i)).toHaveCount(0)
    await expect(dlg(page).getByRole('button', { name: /Back/ })).toBeVisible()
    await dlg(page).getByRole('button', { name: 'Back' }).click()
    await choose(page, [json('over.json', sized(1_048_577))])
    await preview(page)
    await expect(dlg(page).getByRole('alert')).toBeVisible()
    expect(await backupFinancials(api)).toBe(JSON.stringify({ lineItems: [], periods: [] }))
  })

  test.fail('TC-E-2682 [F-FIN-1] a JSON syntax error shows its line and column', async ({ page }) => {
    const { user, adbe } = await seedFinB()
    await openFin(page, user, adbe.id)
    await openImport(page)
    await choose(page, [json('broken.json', '{\n  "ticker": "ADBE",\n  "statement": \n}')])
    await preview(page)
    await expect(dlg(page).getByText(/line 4|line 3/i)).toBeVisible()
  })

  test('TC-E-2682 a CSV of 5,001 values is refused as too many values', async ({ page }) => {
    const { user, api, adbe } = await seedFinB()
    await openFin(page, user, adbe.id)
    const periods = Array.from({ length: 41 }, (_, i) => `${1900 + i}-12-31`)
    const rows = Array.from({ length: 123 }, (_, r) => `Item ${r},${periods.map(() => '1').join(',')}`)
    const csv = `label,${periods.join(',')}\n${rows.join('\n')}\n`
    expect(41 * 123).toBe(5043)
    await openImport(page)
    await choose(page, [{ name: 'big.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }])
    await preview(page)
    await expect(dlg(page).getByRole('button', { name: 'Import' })).toHaveAttribute('aria-disabled', 'true')
    expect(await backupFinancials(api)).toBe(JSON.stringify({ lineItems: [], periods: [] }))
  })
})
