import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { expect, test, type Page } from '@playwright/test'
import { csv, manyRows, HEADERS } from '../apps/api/test/fixtures/imports/build.ts'
import enLenses from '../apps/web/src/i18n/locales/en/lenses.ts'
import thLenses from '../apps/web/src/i18n/locales/th/lenses.ts'
import enFilters from '../apps/web/src/i18n/locales/en/filters.ts'
import thFilters from '../apps/web/src/i18n/locales/th/filters.ts'
import thExports from '../apps/web/src/i18n/locales/th/exports.ts'
import enExports from '../apps/web/src/i18n/locales/en/exports.ts'
import thImports from '../apps/web/src/i18n/locales/th/imports.ts'
import enImports from '../apps/web/src/i18n/locales/en/imports.ts'
import { expectNoEnglish, pickLanguage, rememberLanguage, userWithLanguage, type Lng } from './lib/i18n.ts'
import { openSignedIn, pickFile, settled, us } from './lib/sl.ts'
import { dateIn, seedFilterDataset, tableTickers } from './lib/sfe.ts'
import { ZONE } from './lib/vc.ts'

// i18n v2.0 T-008: data, files, order and dates are the same in both languages; every screen is Thai when the account says so.
// A wrong locator should fail in seconds, not wait out the test timeout.
test.use({ locale: 'en-US', actionTimeout: 15_000 })

/**
 * The entries of a zip (read from its central directory) by name, inflated. An .xlsx stamps `docProps/core.xml` with the
 * second it was made, which changes the compressed size, so two templates are compared by their content, not their bytes.
 */
function zipEntries(zip: Buffer): Map<string, Buffer> {
  let end = zip.length - 22
  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--
  if (end < 0) throw new Error('not a zip file')
  const entries = new Map<string, Buffer>()
  let at = zip.readUInt32LE(end + 16)
  for (let i = 0, n = zip.readUInt16LE(end + 10); i < n; i++) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error('bad zip directory')
    const method = zip.readUInt16LE(at + 10)
    const size = zip.readUInt32LE(at + 20)
    const nameLength = zip.readUInt16LE(at + 28)
    const extraLength = zip.readUInt16LE(at + 30)
    const commentLength = zip.readUInt16LE(at + 32)
    const local = zip.readUInt32LE(at + 42)
    const name = zip.subarray(at + 46, at + 46 + nameLength).toString('utf8')
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    const data = zip.subarray(start, start + size)
    entries.set(name, method === 8 ? inflateRawSync(data) : Buffer.from(data))
    at += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

/** The parts of an .xlsx that carry content: everything but the creation stamp. */
function xlsxContent(file: Buffer): [string, string][] {
  return [...zipEntries(file)].filter(([name]) => name !== 'docProps/core.xml').map(([name, data]) => [name, data.toString('base64')])
}

// A row error reads `<column of the file>: <Thai rule>`; the column name and the canonical values a cell must hold stay as the file has them.
const FILE_COLUMN_TEXT: (string | RegExp)[] = [/ต้องเป็นหนึ่งใน:[^\n]*/, /\b[a-zA-Z_]+(?=: )/]

const LENS_KEYS = ['gicsSector', 'setIndustryGroup', 'valueChainPosition', 'valueChain', 'size', 'style', 'economicCycle', 'lynchType', 'lifeCycle', 'customers', 'revenueTypes', 'moat', 'themes', 'volatility', 'market', 'indexMembership']

/** Dataset LG-B/C in miniature: the SF-A stocks, a held mix, a list, a chain, thesis entries, free text with markup. */
async function seedLg(lng: Lng | null) {
  const { user } = await userWithLanguage(lng, 'e2e-i18n-lg')
  const seed = await seedFilterDataset(user)
  const nvda = seed.stocks['NVDA']!
  await seed.api.addThesis(nvda.id, { type: 'buy', date: '2026-11-27', note: 'Buy the dip <b>x</b>', targetPrice: '180', invalidation: 'Margin below 60%.' })
  await seed.api.addThesis(nvda.id, { type: 'review', date: '2024-02-29', note: 'Leap day review.' })
  const stocks = await seed.api.stocks()
  const lists = await seed.api.lists()
  const free: (string | RegExp)[] = [
    ...stocks.flatMap((s) => [s.ticker, s.name, ...((s as { themes?: string[] }).themes ?? [])]),
    ...lists.map((l) => l.name), 'Chain', 'Buy the dip', 'Leap day review', 'Margin below', 'Core',
    /\b[A-Z]{2,6}\d?\b/, // tickers in any column
  ]
  return { ...seed, stocks: stocks, free }
}

test.describe('every screen in Thai', () => {
  test('TC-E-1005: each page, sheet, dialog and menu is Thai with data as typed and no English leaks in the real browser', async ({ page }) => {
    test.setTimeout(420_000)
    const seed = await seedLg('th')
    const nvda = seed.stocks.find((s) => s.ticker === 'NVDA')!
    const core = (await seed.api.lists()).find((l) => l.name === 'Core')!
    // Index names are not translated (FR-005).
    const allowed = [...seed.free, 'AI', 'Cloud', 'Dividend', 'ai', /Nasdaq-100|S&P 500|SET\d+|SETHD|Dow Jones/, ...FILE_COLUMN_TEXT]
    const visit = async (name: string, path: string) => {
      await page.goto(path)
      await settled(page)
      await expect(page.locator('html')).toHaveAttribute('lang', 'th')
      await expectNoEnglish(page, name, allowed)
    }
    await openSignedIn(page, seed.user, '/stocks')
    await settled(page)

    await visit('stocks', '/stocks')
    await page.getByRole('button', { name: /^ตัวกรอง/ }).click()
    await expect(page.getByRole('dialog', { name: 'ตัวกรอง' })).toBeVisible()
    await expectNoEnglish(page, 'filters sheet', allowed)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'ส่งออก' }).click()
    await expectNoEnglish(page, 'export menu', allowed)
    await page.keyboard.press('Escape')
    await visit('new stock', '/stocks/new')
    await visit('stock page', `/stocks/${nvda.id}`)
    await expect(page.getByText('Buy the dip <b>x</b>')).toBeVisible()
    await visit('edit stock', `/stocks/${nvda.id}/edit`)
    await visit('lists', '/lists')
    await visit('list page', `/lists/${core.id}`)
    await visit('import and export', '/import-export')
    await visit('import dialog', '/import-export/import')
    await pickFile(page, 'mixed.csv', csv(['ticker', 'market', 'exchange', 'name', 'sektor'], [['NEWA', 'US', 'NYSE', 'New A', 'x'], ['AAPL', 'US', 'NASDAQ', 'Apple Inc', 'x'], ['BAD', 'JP', 'XXX', '', 'x']]), 'text/csv')
    await expect(page.getByRole('heading', { name: thImports.headings.review })).toBeVisible()
    await expectNoEnglish(page, 'import review', [...allowed, 'NEWA', 'sektor', 'BAD', 'New A', 'XXX', 'mixed.csv'])
    for (const lens of LENS_KEYS.filter((k) => !['market', 'indexMembership', 'valueChain'].includes(k)).slice(0, 14)) await visit(`concentration ${lens}`, `/concentration?lens=${lens}`)
    await visit('concentration settings', '/concentration')
    await page.getByRole('button', { name: 'ตั้งค่า' }).click()
    await expectNoEnglish(page, 'settings dialog', allowed)
    await page.keyboard.press('Escape')
    await visit('chains', '/chains')
    await visit('not found', '/nope')
    await page.goto('/stocks')
    await page.getByRole('button', { name: 'เมนูบัญชี' }).click()
    await expectNoEnglish(page, 'account menu', [...allowed, /\S+@\S+/])
  })
})

async function fileOf(page: Page, trigger: () => Promise<void>) {
  const [download] = await Promise.all([page.waitForEvent('download'), trigger()])
  return { name: download.suggestedFilename(), bytes: readFileSync((await download.path())!) }
}

/** The backup with what differs between two users' accounts removed (ids and times). */
function normalise(json: string): unknown {
  const strip = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(strip)
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .filter(([k]) => !['id', 'createdAt', 'updatedAt', 'exportedAt', 'stockId', 'listIds', 'stockIds', 'usdThbRateUpdatedAt', 'chainId', 'addedAt', 'portfolioId'].includes(k))
          .map(([k, v]) => [k, strip(v)]),
      )
    }
    return value
  }
  const out = strip(JSON.parse(json)) as { cash?: unknown[] }
  // The seed funds its USD and THB portfolios in parallel, so the deposits are stored in whichever order they arrive; their content is what is compared.
  if (Array.isArray(out.cash)) out.cash = [...out.cash].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
  return out
}

test.describe('files and the clipboard', () => {
  test.use({ timezoneId: ZONE, permissions: ['clipboard-read', 'clipboard-write'] })

  test('TC-E-1006: exports, backups, templates and the error file are byte-identical for an English and a Thai investor', async ({ page }) => {
    test.setTimeout(420_000)
    const out: Record<Lng, { files: Record<string, Buffer>; names: string[]; clip: string; backup: unknown; tickers: string[] }> = {} as never
    for (const lng of ['en', 'th'] as const) {
      // Both investors use the fixture page: the error-rows download was not observed on a page of a context made with browser.newContext (cause not investigated).
      const seed = await seedLg(lng)
      await openSignedIn(page, seed.user, '/stocks')
      await settled(page)
      const t = (en: string, th: string) => (lng === 'en' ? en : th)
      const files: Record<string, Buffer> = {}
      const names: string[] = []
      const take = async (key: string, trigger: () => Promise<void>) => {
        try {
          const f = await fileOf(page, trigger)
          files[key] = f.bytes
          names.push(f.name)
        } catch (error) {
          throw new Error(`${lng} ${key}: ${(error as Error).message}`)
        }
      }

      await page.getByRole('button', { name: t(enExports.menu.export, thExports.menu.export) }).click()
      await take('stocks', () => page.getByRole('menuitem', { name: new RegExp(t(enExports.menu.downloadCsv, thExports.menu.downloadCsv)) }).click())
      await page.getByRole('button', { name: t(enExports.menu.export, thExports.menu.export) }).click()
      await page.getByRole('menuitem', { name: new RegExp(t(enExports.menu.copyTable, thExports.menu.copyTable)) }).click()
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('NVDA')
      const clip = await page.evaluate(() => navigator.clipboard.readText())

      const core = (await seed.api.lists()).find((l) => l.name === 'Core')!
      await page.goto(`/lists/${core.id}`)
      await settled(page)
      await page.getByRole('button', { name: t(enExports.menu.export, thExports.menu.export) }).click()
      await take('list', () => page.getByRole('menuitem', { name: new RegExp(t(enExports.menu.downloadCsv, thExports.menu.downloadCsv)) }).click())

      await page.goto('/import-export')
      await settled(page)
      await take('backup.json', () => page.getByRole('button', { name: new RegExp(t(enExports.backup.downloadJson, thExports.backup.downloadJson)) }).click())
      await take('backup.csv', () => page.getByRole('button', { name: new RegExp(t(enExports.backup.downloadCsv, thExports.backup.downloadCsv)) }).click())

      await page.goto('/import-export/import')
      await settled(page)
      await take('template.csv', () => page.getByRole('button', { name: new RegExp(t(enImports.templates.csv, thImports.templates.csv)) }).click())
      await take('template.xlsx', () => page.getByRole('button', { name: new RegExp(t(enImports.templates.xlsx, thImports.templates.xlsx)) }).click())

      const mixed = csv(['ticker', 'market', 'exchange', 'name', 'sektor'], [['NEWA', 'US', 'NYSE', 'New A', 'x'], ['AAPL', 'US', 'NASDAQ', 'Apple Inc', 'x'], ['BAD', 'JP', 'XXX', '', 'x']])
      await pickFile(page, 'mixed.csv', mixed, 'text/csv')
      await expect(page.getByRole('heading', { name: t(enImports.headings.review, thImports.headings.review) })).toBeVisible()
      await page.locator('#import-target').click()
      await page.getByRole('option', { name: t(enImports.target.newList, thImports.target.newList), exact: true }).click()
      await page.getByLabel(t(enImports.target.newListName, thImports.target.newListName)).fill('Imported list')
      await page.getByRole('button', { name: /^(Import|นำเข้า) \d/ }).click()
      await expect(page.getByRole('status').filter({ hasText: /1 created|สร้าง 1/ })).toBeVisible()
      await settled(page)
      await take('errors.csv', () => page.getByRole('button', { name: t(enImports.summary.downloadErrors, thImports.summary.downloadErrors) }).click())

      out[lng] = { files, names, clip, backup: normalise((await seed.api.backup('json')).text), tickers: (await seed.api.stocks()).map((s) => s.ticker).sort() }
    }

    expect(Object.keys(out.en.files)).toEqual(Object.keys(out.th.files))
    for (const key of Object.keys(out.en.files)) {
      if (key === 'template.xlsx' || key.startsWith('backup')) continue
      expect(out.th.files[key]!.equals(out.en.files[key]!), key).toBe(true)
    }
    expect(xlsxContent(out.th.files['template.xlsx']!)).toEqual(xlsxContent(out.en.files['template.xlsx']!))
    expect(out.th.names).toEqual(out.en.names)
    for (const name of out.en.names) expect(name).toMatch(/\d{4}-\d{2}-\d{2}\.(csv|json)$|template|errors/)
    expect(out.th.clip).toBe(out.en.clip)
    expect(out.th.backup).toEqual(out.en.backup)
    expect(out.th.tickers).toEqual(out.en.tickers)
  })
})

test.describe('addresses and order', () => {
  test('TC-E-1007: the address carries only canonical values and shows the same view in the other language', async ({ browser }) => {
    test.setTimeout(240_000)
    const seed = await seedLg(null)
    const core = (await seed.api.lists()).find((l) => l.name === 'Core')!
    const paths = [
      '/stocks?market=TH&valueChainPosition=Upstream&valueChainPosition=&q=PT&sort=sector&dir=desc',
      '/concentration?scope=held&lens=moat&measure=value',
      `/chains?scope=${core.id}`,
    ]
    const rows: Record<Lng, string[][]> = { en: [], th: [] }
    for (const lng of ['th', 'en'] as const) {
      const context = await browser.newContext({ locale: 'en-US' })
      await rememberLanguage(context, lng)
      const page = await context.newPage()
      await openSignedIn(page, seed.user, paths[0]!)
      await settled(page)
      await expect(page.locator('html')).toHaveAttribute('lang', lng)
      for (const path of paths) {
        await page.goto(path)
        await settled(page)
        const url = decodeURIComponent(page.url())
        expect(url).not.toMatch(/[฀-๿]/)
        expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(path)
        rows[lng].push(path.startsWith('/stocks') ? await tableTickers(page) : (await page.locator('main a[href^="/stocks/"]').evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? ''))).map((href) => seed.stocks.find((st) => href.endsWith(st.id))?.ticker ?? href))
      }
      await context.close()
    }
    expect(rows.en[0]!.length).toBeGreaterThan(0)
    expect(rows.th).toEqual(rows.en)
  })

  test('TC-E-1008: the order of rows, options and groups does not depend on the language', async ({ page }) => {
    test.setTimeout(420_000)
    const seed = await seedLg(null)
    await openSignedIn(page, seed.user, '/stocks')
    await settled(page)
    const back = (lens: string) => {
      const th = (thLenses.values as Record<string, Record<string, string>>)[lens] ?? {}
      const en = (enLenses.values as Record<string, Record<string, string>>)[lens] ?? {}
      return Object.fromEntries(Object.keys(th).map((k) => [th[k]!, en[k] ?? k]))
    }
    const ui: Record<string, string> = { [thLenses.notSet]: enLenses.notSet, [thLenses.noPosition]: enLenses.noPosition, [thLenses.holding.held]: enLenses.holding.held, [thLenses.holding.notHeld]: enLenses.holding.notHeld, [thLenses.holding.heldUnknown]: enLenses.holding.heldUnknown, [thFilters.yesNo.yes]: enFilters.yesNo.yes, [thFilters.yesNo.no]: enFilters.yesNo.no, [thFilters.notHeldAnywhere]: enFilters.notHeldAnywhere }
    const lensBack = Object.assign({}, ui, ...Object.keys(thLenses.values).map(back)) as Record<string, string>
    // A chain position is `Chain › Position`: the chain name stays as typed, the position is worded in the language.
    const same = (name: string) => {
      const at = name.lastIndexOf(' › ')
      return at < 0 ? (lensBack[name] ?? name) : `${name.slice(0, at)} › ${lensBack[name.slice(at + 3)] ?? name.slice(at + 3)}`
    }
    const read = async () => {
      const table: Record<string, string[]> = {}
      for (const column of ['ticker', 'name', 'market', 'sector', 'held']) {
        for (const dir of ['asc', 'desc']) {
          await page.goto(`/stocks?sort=${column}&dir=${dir}`)
          await settled(page)
          table[`${column} ${dir}`] = await tableTickers(page)
        }
      }
      await page.goto('/stocks')
      await settled(page)
      await page.getByRole('button', { name: /^(Filters|ตัวกรอง)/ }).click()
      for (let i = 0; i < 30 && (await page.getByRole('dialog').getByRole('button', { expanded: false }).count()) > 0; i++) await page.getByRole('dialog').getByRole('button', { expanded: false }).first().click()
      const sheetOrder: Record<string, string[]> = {}
      const names = await page.getByRole('dialog').getByRole('checkbox').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') ?? '').replace(/, \d+ .*$/, '')))
      sheetOrder['all'] = names.map(same)
      await page.keyboard.press('Escape')
      const groups: Record<string, string[]> = {}
      for (const lens of LENS_KEYS.filter((k) => k !== 'market' && k !== 'indexMembership')) {
        await page.goto(`/concentration?lens=${lens}`)
        await settled(page)
        const groupButtons = page.locator('button[aria-label]')
        // Every lens has at least a "Not set" group for this user, so wait until the groups are drawn before reading them.
        await expect.poll(async () => (await groupButtons.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''))).filter((l) => /^(Show stocks in|แสดงหุ้นใน) /.test(l)).length).toBeGreaterThan(0)
        const labels = await page.locator('button[aria-label]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? '').filter((l) => /^(Show stocks in|แสดงหุ้นใน) /.test(l)))
        groups[lens] = labels.map((l) => same(l.replace(/^(Show stocks in|แสดงหุ้นใน) /, '')))
      }
      return { table, sheetOrder, groups }
    }

    const english = await read()
    await pickLanguage(page, 'ไทย')
    const thai = await read()

    expect(Object.keys(english.table).length).toBe(10)
    expect(thai.table).toEqual(english.table)
    expect(thai.sheetOrder['all']!.length).toBeGreaterThan(10)
    expect(thai.sheetOrder).toEqual(english.sheetOrder)
    expect(Object.values(english.groups).some((g) => g.length > 1)).toBe(true)
    expect(thai.groups).toEqual(english.groups)
  })
})

test.describe('dates', () => {
  const ZONES = ['Asia/Bangkok', 'America/Los_Angeles', 'Pacific/Kiritimati', 'Etc/GMT+12']
  for (const zone of ZONES) {
    for (const lng of ['th', 'en'] as const) {
      test(`TC-E-1018: ${zone} in ${lng} shows entry dates as written, today as local, and Common Era years`, async ({ browser }) => {
        test.setTimeout(150_000)
        const { user, api } = await userWithLanguage(lng)
        const stock = await api.stock(us('NVDA'))
        for (const [type, date] of [['buy', '2026-11-27'], ['update', '2026-01-01'], ['review', '2024-02-29']] as const) await api.addThesis(stock.id, { type, date, note: `${type} ${date}` })
        const context = await browser.newContext({ locale: 'en-US', timezoneId: zone })
        const page = await context.newPage()
        await openSignedIn(page, user, `/stocks/${stock.id}`)
        await settled(page)
        const months = lng === 'th' ? ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'] : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
        const fmt = (iso: string) => `${Number(iso.slice(8))} ${months[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`

        // The Notes card has a button worded alike in Thai, so look inside the Thesis card only.
        const thesisCard = page.locator('[data-slot="card"]').filter({ has: page.getByRole('heading', { level: 2, name: lng === 'th' ? 'วิทยานิพนธ์' : 'Thesis' }) })
        await thesisCard.getByRole('button', { name: lng === 'th' ? /^เพิ่มบันทึก/ : /^Add entry/ }).first().click()
        const dialog = page.getByRole('dialog')
        await dialog.getByRole('radio', { name: lng === 'th' ? 'ซื้อ' : 'Buy' }).click()
        await dialog.getByRole('textbox', { name: /^(Thesis|วิทยานิพนธ์)/ }).fill('today entry')
        await dialog.getByRole('button', { name: lng === 'th' ? 'เพิ่มบันทึก' : 'Add entry' }).click()
        await expect(page.getByText('today entry')).toBeVisible()
        await expect(page.getByText(lng === 'th' ? '4 บันทึก' : '4 entries')).toBeVisible()
        const today = dateIn(zone)
        const body = (await page.locator('main').first().textContent()) ?? ''
        for (const d of ['2026-11-27', '2026-01-01', '2024-02-29', today]) expect(body, `${zone} ${lng} ${d}`).toContain(fmt(d))
        expect(body).not.toMatch(/2569|2567|[๐-๙]/)

        await expect.poll(async () => (await api.theses(stock.id)).some((e) => e.note === 'today entry')).toBe(true)
        const mine = (await api.theses(stock.id)).find((e) => e.note === 'today entry')!
        await api.patchThesis(stock.id, mine.id, { note: 'today entry edited' })
        await page.reload()
        await settled(page)
        const edited = ((await api.theses(stock.id)).find((e) => e.id === mine.id) as { updatedAt: string }).updatedAt
        const editedDay = dateIn(zone, new Date(edited))
        await expect(page.getByText(new RegExp(`${lng === 'th' ? 'แก้ไขเมื่อ' : 'Edited'}.*${fmt(editedDay).replace(/[.]/g, '\\.')}`))).toBeVisible()
        await context.close()
      })
    }
  }
})

test.describe('import in Thai', () => {
  test('TC-E-1024: preview, review, confirm and the error file are Thai on screen and English in the file, and a 1,001-row file names the limit', async ({ page }) => {
    test.setTimeout(240_000)
    const files: Record<Lng, Buffer> = {} as never
    for (const lng of ['th', 'en'] as const) {
      const { user, api } = await userWithLanguage(lng)
      await api.stock(us('AAPL', { name: 'Apple Inc' }))
      await openSignedIn(page, user, '/import-export/import')
      await settled(page)
      const c = lng === 'th' ? thImports : enImports
      const file = csv(['ticker', 'market', 'exchange', 'name'], [['NEWA', 'US', 'NYSE', '=1+1'], ['AAPL', 'US', 'NASDAQ', 'Apple Inc'], ['BAD', 'JP', 'XXX', '']])
      await pickFile(page, 'prototype.csv', file, 'text/csv')
      await expect(page.getByRole('heading', { name: c.headings.review })).toBeVisible()
      // The "must be one of" message lists the canonical lens values, which are the values a file must hold, so they stay as stored.
      if (lng === 'th') await expectNoEnglish(page, 'import review', ['NEWA', 'AAPL', 'BAD', 'New A', 'Apple Inc', 'XXX', 'prototype.csv', 'sector', 'market', 'name', ...FILE_COLUMN_TEXT])
      await page.locator('#import-target').click()
      await page.getByRole('option', { name: c.target.newList, exact: true }).click()
      await page.getByLabel(c.target.newListName).fill('Imported')
      await page.getByRole('button', { name: /^(Import|นำเข้า) \d/ }).click()
      await expect(page.getByRole('status').filter({ hasText: /1 created|สร้าง 1/ })).toBeVisible()
      await settled(page)
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: c.summary.downloadErrors }).click()])
      files[lng] = readFileSync((await download.path())!)
      const saved = await api.stocks()
      expect(saved.find((s) => s.ticker === 'NEWA')).toMatchObject({ market: 'US', exchange: 'NYSE', name: '=1+1' })

      await page.goto('/import-export/import')
      await pickFile(page, 'big.csv', csv(HEADERS, manyRows(1001)), 'text/csv')
      await expect(page.getByRole('alert')).toContainText(lng === 'th' ? 'ขีดจำกัดคือ 1,000 แถว' : 'the limit is 1,000')
    }
    expect(files.th.equals(files.en)).toBe(true)
    expect(files.th.toString('utf8')).toContain('market: must be one of')
  })
})
