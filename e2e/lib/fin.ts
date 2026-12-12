import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { apiAs, newUser, openSignedIn, psql, settled, th, us, type Api, type SavedStock, type TestUser } from './sl.ts'

/** The three ADBE files of the owner (the same fixtures the API and domain tests read). */
// Playwright loads specs as CommonJS (no import.meta); __dirname is the e2e/lib folder.
const dir = join(__dirname, '../../packages/domain/src/fixtures/financials')
export const ADBE_FILES = ['ADBE_income_statement.json', 'ADBE_balance_sheet.json', 'ADBE_cash_flow.json'] as const
export const fixtureText = (name: string): string => readFileSync(join(dir, name), 'utf8')
export const adbeFiles = () => ADBE_FILES.map((name) => ({ name, text: fixtureText(name) }))
export const ADBE_TOTALS = { periodsAdded: 31, valuesAdded: 2096, itemsAdded: 232 } as const

export type FinSeed = { user: TestUser; api: Api; adbe: SavedStock }

/** Dataset FIN-A: ADBE (US, USD) with the three ADBE files imported through the API (232 items, 31 periods, 2,096 values). */
export async function seedFinA(user?: TestUser): Promise<FinSeed> {
  const owner = user ?? (await newUser('e2e-fin'))
  const api = await apiAs(owner)
  const adbe = await api.stock(us('ADBE', { name: 'Adobe Inc.' }))
  const res = await api.importFinancials(adbe.id, adbeFiles())
  if (res.status !== 200) throw new Error(`fin seed import -> ${res.status} ${JSON.stringify(res.body)}`)
  return { user: owner, api, adbe }
}

/** Dataset FIN-B: ADBE with nothing, and PTT (TH, THB) with nothing. */
export async function seedFinB(user?: TestUser): Promise<FinSeed & { ptt: SavedStock }> {
  const owner = user ?? (await newUser('e2e-fin'))
  const api = await apiAs(owner)
  const adbe = await api.stock(us('ADBE', { name: 'Adobe Inc.' }))
  const ptt = await api.stock(th('PTT', { name: 'PTT Public Company Limited' }))
  return { user: owner, api, adbe, ptt }
}

/**
 * Dataset FIN-C (performance): 120 items per statement, 10 annual and 20 quarterly dated periods plus a TTM, all three
 * statements, written through SQL (about 11,000 values). `items`, `annual` and `quarterly` scale the extended variant.
 */
export async function seedFinC(o: { items?: number; annual?: number; quarterly?: number } = {}): Promise<FinSeed> {
  const owner = await newUser('e2e-fin')
  const api = await apiAs(owner)
  const adbe = await api.stock(us('ADBE', { name: 'Adobe Inc.' }))
  const items = o.items ?? 120
  const sizes = { annual: o.annual ?? 10, quarterly: o.quarterly ?? 20 }
  const sql = [
    `insert into app.financial_line_items (user_id, stock_id, statement, key, label, parent_key, position, kind)
     select '${owner.id}', '${adbe.id}', s, 'item' || g, 'Item ' || g, case when (g - 1) % 10 = 0 then null else 'item' || (g - (g - 1) % 10) end, g, 'money'
     from unnest(array['income','balance','cashflow']) s, generate_series(1, ${items}) g;`,
    ...(['annual', 'quarterly'] as const).flatMap((f) => [
      `insert into app.financial_periods (user_id, stock_id, statement, frequency, period_end, currency)
       select '${owner.id}', '${adbe.id}', s, '${f}', (date '1900-12-31' + (g * ${f === 'annual' ? 12 : 3} || ' months')::interval)::date, 'USD'
       from unnest(array['income','balance','cashflow']) s, generate_series(1, ${sizes[f]}) g;`,
      `insert into app.financial_periods (user_id, stock_id, statement, frequency, is_ttm, period_end, currency)
       select '${owner.id}', '${adbe.id}', s, '${f}', true, null, 'USD' from unnest(array['income','balance','cashflow']) s;`,
    ]),
    `insert into app.financial_values (period_id, line_item_id, user_id, value, source)
     select p.id, i.id, '${owner.id}', (i.position * 1000 + extract(day from coalesce(p.period_end, date '2030-01-01')))::numeric * 1000, 'manual'
     from app.financial_periods p join app.financial_line_items i on i.stock_id = p.stock_id and i.statement = p.statement
     where p.stock_id = '${adbe.id}';`,
  ].join('\n')
  const r = psql(sql)
  if (r.status !== 0) throw new Error(`seedFinC failed: ${r.err}`)
  return { user: owner, api, adbe }
}

/** Row counts of the three financials tables for one stock, by privileged SQL. */
export function financialCounts(stockId: string): { items: number; periods: number; values: number } {
  const n = (sql: string) => Number(psql(sql).out)
  return {
    items: n(`select count(*) from app.financial_line_items where stock_id = '${stockId}';`),
    periods: n(`select count(*) from app.financial_periods where stock_id = '${stockId}';`),
    values: n(`select count(*) from app.financial_values v join app.financial_periods p on p.id = v.period_id where p.stock_id = '${stockId}';`),
  }
}

export async function openFin(page: Page, user: TestUser, id: string, search = '?tab=financials') {
  await openSignedIn(page, user, `/stocks/${id}${search}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await settled(page)
}

export const finPanel = (page: Page): Locator => page.getByRole('tabpanel', { name: /^(Financials|งบการเงิน)$/, includeHidden: true })
export const finTab = (page: Page): Locator => page.getByRole('tab', { name: /^(Financials|งบการเงิน)$/ })
export const finTable = (page: Page): Locator => finPanel(page).locator('[data-slot="data-table"]')
/** The text of every column header, left to right (the first is the tree column). */
export const periodHeaders = (page: Page): Promise<string[]> => finPanel(page).getByRole('columnheader').allInnerTexts().then((t) => t.map((x) => x.trim()))
/** The row whose label button or text is `label`. */
export const rowOf = (page: Page, label: string): Locator => finPanel(page).getByRole('row').filter({ has: page.getByText(label, { exact: true }) }).first()
/** The cell texts of a row (label first). */
export const cellsOf = (row: Locator): Promise<string[]> => row.getByRole('cell').allInnerTexts().then((t) => t.map((x) => x.trim()))
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** Picks a `YYYY-MM-DD` day in the period dialog's Date Picker: opens it, chooses the year and month in the caption selects, presses the day. */
export async function pickPeriodDate(dialog: Locator, date: string) {
  const page = dialog.page()
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  await dialog.getByRole('button', { name: 'Period end date' }).click()
  await page.getByLabel('Choose the Year').selectOption(String(year))
  await page.getByLabel('Choose the Month').selectOption(String(month - 1))
  await page.getByRole('button', { name: new RegExp(`${MONTHS[month - 1]} ${day}(st|nd|rd|th), ${year}$`) }).click()
  await page.getByRole('grid').waitFor({ state: 'detached' })
}

/** Add period step 1 -> 2: presses Next and waits for the line items. */
export async function nextStep(dialog: Locator) {
  await dialog.getByRole('button', { name: 'Next' }).click()
  await expect(dialog.getByRole('searchbox', { name: 'Find a line item' })).toBeVisible()
}

export const statementBtn = (page: Page, name: 'Income statement' | 'Balance sheet' | 'Cash flow') => finPanel(page).getByRole('button', { name, exact: true })
export const freqBtn = (page: Page, name: 'Annual' | 'Quarterly') => finPanel(page).getByRole('button', { name, exact: true })
export const periodMenu = (page: Page, name: string) => finPanel(page).getByRole('button', { name: `Actions for ${name}`, exact: true })

/** The statement shown, read from the address. */
export const finParams = (page: Page) => {
  const q = new URL(page.url()).searchParams
  return { tab: q.get('tab'), fin: q.get('fin'), freq: q.get('freq') }
}

export type FinState = { name: string; fresh?: boolean; modal?: boolean; run: (page: Page, c: FinSeedCtx) => Promise<void> }
export type FinSeedCtx = FinSeed & { bare: FinSeed }

/** The seed of the walkers: ADBE with the three files and a second stock `BARE` with nothing (the empty states). */
export async function seedFinStates(): Promise<FinSeedCtx> {
  const a = await seedFinA()
  const bare = await a.api.stock(us('BARE', { name: 'Bare Corp' }))
  return { ...a, bare: { ...a, adbe: bare } }
}

const at = (search: string, which: 'adbe' | 'bare' = 'adbe') => async (p: Page, c: FinSeedCtx) => openFin(p, c.user, which === 'adbe' ? c.adbe.id : c.bare.adbe.id, search)

export const FIN_STATES: FinState[] = [
  { name: 'empty', run: at('?tab=financials', 'bare') },
  { name: 'income-annual', run: at('?tab=financials') },
  {
    name: 'expanded-all',
    run: async (p, c) => {
      await at('?tab=financials')(p, c)
      await p.getByRole('button', { name: 'Expand all' }).click()
      await expect(p.getByRole('button', { name: 'Collapse all' })).toBeVisible()
    },
  },
  { name: 'balance-quarterly', run: at('?tab=financials&fin=balance&freq=quarterly') },
  {
    name: 'add-dialog',
    modal: true,
    run: async (p, c) => {
      await at('?tab=financials')(p, c)
      await finPanel(p).getByRole('button', { name: 'Add period' }).click()
      await p.getByRole('dialog', { name: 'Add period' }).waitFor()
    },
  },
  {
    name: 'add-dialog-values',
    modal: true,
    run: async (p, c) => {
      await at('?tab=financials')(p, c)
      await finPanel(p).getByRole('button', { name: 'Add period' }).click()
      const dialog = p.getByRole('dialog', { name: 'Add period' })
      await pickPeriodDate(dialog, '2012-11-30')
      await nextStep(dialog)
    },
  },
  {
    name: 'edit-dialog-search',
    modal: true,
    run: async (p, c) => {
      await at('?tab=financials')(p, c)
      await periodMenu(p, '2025-11-30 annual income statement').click()
      await p.getByRole('menuitem', { name: 'Edit period' }).click()
      const dialog = p.getByRole('dialog', { name: 'Edit period' })
      await dialog.getByRole('searchbox', { name: 'Find a line item' }).fill('revenue')
    },
  },
  {
    name: 'import-review-errors',
    modal: true,
    run: async (p, c) => {
      await at('?tab=financials')(p, c)
      await finPanel(p).getByRole('button', { name: 'Import' }).click()
      const dialog = p.getByRole('dialog')
      await dialog.getByLabel('Files').setInputFiles([{ name: 'msft_income.json', mimeType: 'application/json', buffer: Buffer.from(fixtureText(ADBE_FILES[0]).replace('"ADBE"', '"MSFT"')) }])
      await dialog.getByRole('button', { name: 'Preview' }).click()
      await dialog.getByText(/this file is for MSFT/).waitFor()
    },
  },
  {
    name: 'import-review-three',
    modal: true,
    run: async (p, c) => {
      await at('?tab=financials', 'bare')(p, c)
      await finPanel(p).getByRole('button', { name: 'Import' }).click()
      const dialog = p.getByRole('dialog')
      await dialog.getByLabel('Files').setInputFiles(adbeFiles().map((f) => ({ name: f.name, mimeType: 'application/json', buffer: Buffer.from(f.text.replace('"ADBE"', '"BARE"')) })))
      await dialog.getByRole('button', { name: 'Preview' }).click()
      await dialog.getByRole('button', { name: 'Import' }).waitFor()
    },
  },
  {
    name: 'import-done',
    fresh: true,
    modal: true,
    run: async (p, c) => {
      await at('?tab=financials', 'bare')(p, c)
      await finPanel(p).getByRole('button', { name: 'Import' }).click()
      const dialog = p.getByRole('dialog')
      await dialog.getByLabel('Files').setInputFiles(adbeFiles().map((f) => ({ name: f.name, mimeType: 'application/json', buffer: Buffer.from(f.text.replace('"ADBE"', '"BARE"')) })))
      await dialog.getByRole('button', { name: 'Preview' }).click()
      await dialog.getByRole('button', { name: 'Import' }).click()
      await dialog.getByRole('button', { name: 'Done' }).waitFor()
    },
  },
  {
    name: 'delete-confirm',
    modal: true,
    run: async (p, c) => {
      await at('?tab=financials')(p, c)
      await periodMenu(p, '2025-11-30 annual income statement').click()
      await p.getByRole('menuitem', { name: 'Delete period' }).click()
      await p.getByRole('alertdialog').waitFor()
    },
  },
]

export const pageOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/** The API requests a page makes after the call. */
export function apiRequests(page: Page): () => string[] {
  const seen: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/api/')) seen.push(`${r.method()} ${new URL(r.url()).pathname}`)
  })
  return () => seen
}
