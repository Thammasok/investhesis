import { expect, type Locator, type Page } from '@playwright/test'
import { CEO_STYLES } from '../../packages/domain/src/index.ts'
import { psql } from './kit.ts'
import { apiAs, newUser, openSignedIn, settled, th, us, type Api, type CeoRow, type SavedList, type SavedStock, type TestUser } from './sl.ts'

export { CEO_STYLES }
export { noSideScroll } from './vcm.ts'
export const ZONE = 'Asia/Bangkok'

/** The English labels of the seven styles, in `CEO_STYLES` order. */
export const STYLE_LABELS = ['Founder-led', 'Professional manager', 'Turnaround', 'Operator', 'Visionary', 'Financial engineer', 'Other'] as const
/** The Thai labels, same order. */
export const STYLE_LABELS_TH = ['ผู้ก่อตั้งบริหารเอง', 'ผู้บริหารมืออาชีพ', 'พลิกฟื้นกิจการ', 'นักปฏิบัติการ', 'ผู้มีวิสัยทัศน์', 'นักบริหารการเงิน', 'อื่น ๆ'] as const

export type CeSeed = { user: TestUser; api: Api; core: SavedList; stocks: Record<string, SavedStock>; rows: Record<string, CeoRow[]> }

/**
 * Dataset CE-B plus CE-D (test-cases.md): NVDA with 2021 John Smith founder-led, 2023 and 2024 Jane Doe turnaround (a note on
 * 2024); PTT with 2022 operator; one stock per other style; AAPL and N1 with none. Every stock is in the list `Core`.
 * Current styles: NVDA turnaround, PTT operator, F1 founder-led, P1 professional manager, V1 visionary, E1 financial
 * engineer, O1 other, AAPL and N1 not set.
 */
export async function seedCeA(user?: TestUser): Promise<CeSeed> {
  const owner = user ?? (await newUser('e2e-ce'))
  const api = await apiAs(owner)
  const stocks: Record<string, SavedStock> = {}
  const save = async (key: string, body: Record<string, unknown>) => (stocks[key] = await api.stock(body))
  await save('NVDA', us('NVDA', { name: 'NVIDIA Corporation', gicsSector: 'Information Technology' }))
  await save('PTT', th('PTT', { name: 'PTT Public Company Limited', gicsSector: 'Energy', setIndustryGroup: 'Resources' }))
  await save('AAPL', us('AAPL', { name: 'Apple Inc' }))
  for (const key of ['F1', 'P1', 'V1', 'E1', 'O1', 'N1']) await save(key, us(key, { name: `${key} Corp` }))
  const core = await api.list('Core')
  for (const s of Object.values(stocks)) await api.addToList(core.id, s.id)
  const rows: Record<string, CeoRow[]> = {}
  const add = async (key: string, year: number, ceoName: string, style: string, note?: string) => {
    const row = await api.addCeoYear((stocks[key] as SavedStock).id, { year, ceoName, style, ...(note !== undefined && { note }) })
    ;(rows[key] ??= []).unshift(row)
  }
  await add('NVDA', 2021, 'John Smith', 'founder_led')
  await add('NVDA', 2023, 'Jane Doe', 'turnaround')
  await add('NVDA', 2024, 'Jane Doe', 'turnaround', 'Cut costs.\nExited two segments.')
  await add('PTT', 2022, 'Somchai Jaidee', 'operator')
  await add('F1', 2020, 'Founder One', 'founder_led')
  await add('P1', 2020, 'Pro One', 'professional_manager')
  await add('V1', 2020, 'Vision One', 'visionary')
  await add('E1', 2020, 'Finance One', 'financial_engineer')
  await add('O1', 2020, 'Other One', 'other')
  return { user: owner, api, core, stocks, rows }
}

/** One user with NVDA only and no CEO rows. */
export async function seedBare(prefix = 'e2e-ce'): Promise<CeSeed> {
  const user = await newUser(prefix)
  const api = await apiAs(user)
  const core = await api.list('Core')
  const nvda = await api.stock(us('NVDA', { name: 'NVIDIA Corporation' }))
  return { user, api, core, stocks: { NVDA: nvda }, rows: {} }
}

/** Dataset CE-C: NVDA with 40 rows (1985..2024), 100-character names and 1,000-character notes. */
export async function seedCeC(prefix = 'e2e-ce-c'): Promise<CeSeed> {
  const seed = await seedBare(prefix)
  const id = (seed.stocks['NVDA'] as SavedStock).id
  psql(
    `insert into app.ceo_years (user_id, stock_id, year, ceo_name, style, note)
       select '${seed.user.id}', '${id}', 1985 + g, 'N' || repeat('x', 99), (array['founder_led','professional_manager','turnaround','operator','visionary','financial_engineer','other'])[1 + g % 7],
              repeat('Note word ', 100)
         from generate_series(0, 39) g;`,
  )
  seed.rows['NVDA'] = await seed.api.ceoYears(id)
  return seed
}

/** The stock page's CEO history card. */
export const NAME = /^(CEO history|ประวัติซีอีโอ)$/
export const card = (page: Page): Locator => page.locator('[data-slot="card"]').filter({ has: page.getByRole('heading', { level: 2, name: NAME }) })
export const cardHeading = (page: Page) => page.getByRole('heading', { level: 2, name: NAME })
export const rowsOf = (page: Page) => card(page).locator('article')
export const rowFor = (page: Page, year: number | string) => rowsOf(page).filter({ has: page.locator(`time[datetime="${year}"]`) })
export const editBtn = (page: Page, year: number | string) => card(page).getByRole('button', { name: new RegExp(`^(Edit ${year} CEO entry|แก้ไขรายการซีอีโอปี ${year})$`) })
export const deleteBtn = (page: Page, year: number | string) => card(page).getByRole('button', { name: new RegExp(`^(Delete ${year} CEO entry|ลบรายการซีอีโอปี ${year})$`) })
export const addYear = (page: Page) => card(page).getByRole('button', { name: /^(Add year|เพิ่มปี)$/ }).first()
export const currentLine = (page: Page) => card(page).getByText(/^(Current: |ปัจจุบัน: )/)
export const yearsOf = async (page: Page) => (await rowsOf(page).locator('time').allTextContents()).map((t) => t.trim())

export async function openStock(page: Page, seed: { user: TestUser; stocks: Record<string, SavedStock> }, ticker = 'NVDA') {
  await openSignedIn(page, seed.user, `/stocks/${(seed.stocks[ticker] as SavedStock).id}?tab=ceo`)
  await expect(cardHeading(page)).toBeVisible()
  await expect(card(page).locator('[aria-busy="true"]')).toHaveCount(0)
  await settled(page)
}

// ---- the dialog ---------------------------------------------------------------------------------

export const dialog = (page: Page) => page.getByRole('dialog', { name: /^(Add CEO year|Edit CEO year|เพิ่มปีของซีอีโอ|แก้ไขปีของซีอีโอ)/ })
export const yearBox = (page: Page) => dialog(page).locator('#ceo-year')
export const nameBox = (page: Page) => dialog(page).locator('#ceo-name')
export const styleBox = (page: Page) => dialog(page).locator('#ceo-style')
export const noteBox = (page: Page) => dialog(page).locator('#ceo-note')
export const submitBtn = (page: Page) => dialog(page).getByRole('button', { name: /^(Add year|Save|เพิ่มปี|บันทึก)$/ })

export type RowSpec = { year?: string; name?: string; style?: string; note?: string }

/** Fills the dialog that is open; a field left out is not touched. */
export async function fillRow(page: Page, spec: RowSpec) {
  if (spec.year !== undefined) await yearBox(page).fill(spec.year)
  if (spec.name !== undefined) await nameBox(page).fill(spec.name)
  if (spec.style !== undefined) {
    await styleBox(page).click()
    await page.getByRole('option', { name: spec.style, exact: true }).click()
    await expect(page.getByRole('option')).toHaveCount(0)
  }
  if (spec.note !== undefined) await noteBox(page).fill(spec.note)
}

/** Adds a year through the UI and waits until the dialog has closed. */
export async function addViaUi(page: Page, spec: RowSpec & { year: string; name: string; style: string }) {
  await addYear(page).click()
  await expect(dialog(page)).toBeVisible()
  await fillRow(page, spec)
  await submitBtn(page).click()
  await expect(dialog(page)).toHaveCount(0)
}

export const toastOf = (page: Page, text: string | RegExp) => page.locator('[data-sonner-toast]').filter({ hasText: text })
export const deleteConfirm = (page: Page) => page.getByRole('alertdialog', { name: /^(Delete the \d{4} CEO entry\?|ลบรายการซีอีโอปี \d{4} หรือไม่)/ })

// ---- the lens -------------------------------------------------------------------------------

/** The names of the data rows of the stock table (the ticker links). */
export const shownTickers = async (page: Page) => (await page.locator('table tbody a[href^="/stocks/"]').allTextContents()).map((t) => t.trim()).filter((t) => /^[A-Z0-9]+$/.test(t))

/** Elements past the right edge, outside a data table's own scroll box. */
export const overflowing = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('main *')]
      .filter((el) => !el.closest('[data-slot="data-table"], [aria-hidden="true"]') && el.getBoundingClientRect().right > document.documentElement.clientWidth + 1 && getComputedStyle(el).position !== 'fixed')
      .map((el) => `${el.tagName}.${String(el.className).slice(0, 40)}`)
      .slice(0, 5),
  )

// ---- states ---------------------------------------------------------------------------------

export type CeState = { name: string; fresh?: boolean; run: (page: Page, ctx: CeCtx) => Promise<void> }
export type CeCtx = CeSeed & { long: SavedStock }

const NEVER = (page: Page, stockId: string, mode: 'hold' | 'abort') =>
  page.route(new RegExp(`/api/stocks/${stockId}/ceo-years$`), (route) => (mode === 'abort' ? route.abort() : undefined))

/** Seeds the dataset plus one stock with a very long name and note (the `long-content` state). */
export async function seedForCeo(): Promise<CeCtx> {
  const seed = await seedCeA()
  const long = await seed.api.stock(us('LONG', { name: 'Long Content Corp' }))
  await seed.api.addCeoYear(long.id, { year: 2024, ceoName: 'N'.padEnd(100, 'x'), style: 'visionary', note: 'Long note. '.repeat(90).slice(0, 1000) })
  return { ...seed, stocks: { ...seed.stocks, LONG: long }, long }
}

const stockOf = (ctx: CeCtx, ticker: string) => (ctx.stocks[ticker] as SavedStock).id
const openNvda = async (page: Page, ctx: CeCtx) => openStock(page, ctx)

export const CE_STATES: CeState[] = [
  { name: 'section-rows', run: openNvda },
  { name: 'section-empty', run: async (p, c) => openStock(p, c, 'AAPL') },
  {
    name: 'section-loading',
    run: async (p, c) => {
      await NEVER(p, stockOf(c, 'NVDA'), 'hold')
      await openSignedIn(p, c.user, `/stocks/${stockOf(c, 'NVDA')}?tab=ceo`)
      await expect(cardHeading(p)).toBeVisible()
      await expect(card(p).locator('[aria-busy="true"]')).toBeVisible()
    },
  },
  {
    name: 'section-error',
    run: async (p, c) => {
      await NEVER(p, stockOf(c, 'NVDA'), 'abort')
      await openSignedIn(p, c.user, `/stocks/${stockOf(c, 'NVDA')}?tab=ceo`)
      await expect(card(p).getByRole('alert')).toBeVisible()
    },
  },
  { name: 'dialog-add', run: async (p, c) => { await openNvda(p, c); await addYear(p).click(); await expect(dialog(p)).toBeVisible() } },
  {
    name: 'dialog-add-errors',
    run: async (p, c) => {
      await openNvda(p, c)
      await addYear(p).click()
      await fillRow(p, { year: '2024', name: ' ' })
      await submitBtn(p).click()
      await expect(dialog(p).locator('[id^="ceo-"][id$="-error"]').first()).toBeVisible()
    },
  },
  { name: 'dialog-edit', run: async (p, c) => { await openNvda(p, c); await editBtn(p, 2023).click(); await expect(dialog(p)).toBeVisible() } },
  { name: 'dialog-delete', run: async (p, c) => { await openNvda(p, c); await deleteBtn(p, 2023).click(); await expect(deleteConfirm(p)).toBeVisible() } },
  {
    name: 'toast-undo',
    fresh: true,
    run: async (p, c) => {
      await openNvda(p, c)
      await deleteBtn(p, 2023).click()
      await deleteConfirm(p).getByRole('button', { name: /^(Delete|ลบ)$/ }).click()
      await expect(toastOf(p, /Entry deleted|ลบรายการแล้ว/)).toBeVisible()
    },
  },
  {
    name: 'long-content',
    run: async (p, c) => {
      await openStock(p, c, 'LONG')
      await card(p).getByRole('button', { name: /^(Show more|แสดงเพิ่ม)$/ }).click()
    },
  },
  {
    name: 'filters-ceo-section',
    run: async (p, c) => {
      await openSignedIn(p, c.user, '/stocks')
      await settled(p)
      await p.getByRole('button', { name: /^(Filters|ตัวกรอง)/ }).click()
      const sheet = p.getByRole('dialog')
      await expect(sheet).toBeVisible()
      await sheet.getByRole('button', { name: /^(CEO style|สไตล์ซีอีโอ)/ }).click()
      await expect(sheet.getByRole('group', { name: /^(CEO style|สไตล์ซีอีโอ)$/ })).toBeVisible()
    },
  },
  {
    name: 'concentration-ceo',
    run: async (p, c) => {
      await openSignedIn(p, c.user, '/concentration?lens=ceoStyle')
      await expect(p.getByRole('button', { name: /^(Show stocks in|แสดงหุ้นใน)/ }).first()).toBeVisible()
      await settled(p)
    },
  },
]

export const seedKey = (ctx: CeCtx) => ctx.user.id
