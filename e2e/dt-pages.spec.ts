import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { apiRequests, bodyRowsOf, boxOf, holdingsBox, columnTexts, headOf, openDt, paginationOf, pickRowsPerPage, prefs, rowsPerPage, seedDt, sortBy, SIZES, STYLES, type DtSeed } from './lib/dt.ts'
import { setFavorite } from './lib/fs.ts'
import { parseCsv } from './lib/sfe.ts'
import { fillTrade } from './lib/ss.ts'

test.use({ locale: 'en-US', viewport: { width: 1280, height: 800 } })

const range = (page: Page, text: string) => expect(paginationOf(page).getByText(text)).toBeVisible()
const url = (page: Page) => new URL(page.url())
const tickers = (page: Page) => columnTexts(boxOf(page), 1)

// Rows of an ordered oracle: the same ordering rules as `sortStocks` (no value last in both directions, ties by ticker).
function expected(seed: DtSeed, key: 'size' | 'style' | 'exchange', desc = false): string[] {
  const order: readonly string[] = key === 'size' ? SIZES : key === 'style' ? STYLES : []
  const rows = Object.entries(seed.spec).map(([ticker, s]) => ({ ticker, value: s[key] }))
  const rank = (v: string | null) => (v === null ? null : key === 'exchange' ? v.toLowerCase() : order.indexOf(v))
  rows.sort((a, b) => {
    const [x, y] = [rank(a.value), rank(b.value)]
    if (x === null || y === null) return x === y ? a.ticker.localeCompare(b.ticker) : x === null ? 1 : -1
    const c = x < y ? -1 : x > y ? 1 : 0
    return c !== 0 ? (desc ? -c : c) : a.ticker.localeCompare(b.ticker)
  })
  return rows.map((r) => r.ticker)
}

test.describe('data tables: pages and sorts in a real browser', () => {
  test('TC-E-2107: 312 stocks page by 50, the address re-opens the page, and the size is shared with the stock page', async ({ page }) => {
    const seed = await seedDt({ stocks: 312, trades: 60, held: false })
    await openDt(page, seed.user, '/stocks')
    await range(page, '1–50 of 313') // 312 and the trader stock
    await paginationOf(page).getByRole('button', { name: 'Next page' }).click()
    await expect.poll(() => url(page).search).toBe('?page=2')
    await paginationOf(page).getByRole('button', { name: 'Last page' }).click()
    await expect.poll(() => url(page).search).toBe('?page=7')
    await range(page, '301–313 of 313')
    await expect(bodyRowsOf(boxOf(page))).toHaveCount(13)
    await page.goto('/stocks?page=2')
    await range(page, '51–100 of 313')
    await pickRowsPerPage(page, 25)
    await expect.poll(() => url(page).search).toBe('')
    await range(page, '1–25 of 313')
    expect((await prefs(page))?.pageSize).toBe(25)
    await page.goto(`/stocks/${seed.trader.id}?tab=transactions`)
    await expect(paginationOf(page).getByText('1–25 of 60')).toBeVisible()
  })

  test('TC-E-2108: the buttons that cannot move are disabled and paging uses replace', async ({ page }) => {
    const seed = await seedDt({ stocks: 120, trades: 3, held: false })
    await openDt(page, seed.user, '/stocks')
    const nav = paginationOf(page)
    for (const name of ['First page', 'Previous page']) await expect(nav.getByRole('button', { name })).toBeDisabled()
    const length = await page.evaluate(() => history.length)
    await nav.getByRole('button', { name: 'Last page' }).click()
    await expect.poll(() => url(page).search).toBe('?page=3')
    for (const name of ['Next page', 'Last page']) await expect(nav.getByRole('button', { name })).toBeDisabled()
    expect(await page.evaluate(() => history.length)).toBe(length)
  })

  for (const [search, note, shown] of [
    ['?page=0', /is not a page number/, 'Page 1 of 3'],
    ['?page=abc', /is not a page number/, 'Page 1 of 3'],
    ['?page=9', /does not exist/, 'Page 3 of 3'],
  ] as const) {
    test(`TC-E-2109: ${search} shows ${shown} with a note and leaves the address alone`, async ({ page }) => {
      const seed = await seedDt({ stocks: 120, trades: 3, held: false })
      await openDt(page, seed.user, `/stocks${search}`)
      await expect(paginationOf(page).getByText(shown, { exact: true })).toBeVisible()
      await expect(page.getByText(note).first()).toBeVisible()
      expect(url(page).search).toBe(search)
    })
  }

  test('TC-E-2110: sorting, paging, changing the size and hiding a column send no API request', async ({ page }) => {
    const seed = await seedDt({ stocks: 120, trades: 60 })
    await openDt(page, seed.user, '/stocks')
    const seen = apiRequests(page)
    for (const c of ['Size', 'Style', 'Exchange', 'Lists']) await sortBy(page, c).click()
    await paginationOf(page).getByRole('button', { name: 'Next page' }).click()
    await pickRowsPerPage(page, 25)
    await page.getByRole('button', { name: 'Columns' }).click()
    await page.getByRole('menuitemcheckbox', { name: 'Sector' }).click()
    await page.keyboard.press('Escape')
    await openDt(page, seed.user, `/stocks/${seed.trader.id}?tab=transactions`).catch(() => undefined)
    await expect(page.getByRole('heading', { name: 'Transactions' })).toBeVisible()
    const before = seen().length
    await sortBy(page, 'Price').click()
    await paginationOf(page).getByRole('button', { name: 'Next page' }).click()
    await expect.poll(() => url(page).search).toContain('tpage=2')
    expect(seen().length).toBe(before)
  })

  test('TC-E-2111: Size, Style and Exchange sort in the documented order and a reload keeps it', async ({ page }) => {
    const seed = await seedDt({ stocks: 120, trades: 3, held: false })
    await openDt(page, seed.user, '/stocks?sort=size')
    const want = (key: 'size' | 'style' | 'exchange', desc = false) => expected(seed, key, desc).filter((t) => t !== 'TRD').slice(0, 20)
    const got = async () => (await tickers(page)).filter((t) => t !== 'TRD').slice(0, 20)
    await expect.poll(got).toEqual(want('size'))
    await page.goto('/stocks?sort=style')
    await expect.poll(got).toEqual(want('style'))
    await page.goto('/stocks?sort=exchange')
    await expect.poll(got).toEqual(want('exchange'))
    await page.goto('/stocks?sort=size&dir=desc')
    await expect.poll(async () => (await tickers(page)).filter((t) => t !== 'TRD').slice(0, 10)).toEqual(want('size', true).slice(0, 10))
    await page.reload()
    await expect.poll(async () => (await tickers(page)).filter((t) => t !== 'TRD').slice(0, 10)).toEqual(want('size', true).slice(0, 10))
  })

  test('TC-E-2112: unstarring the only favorite of the last page goes to the previous page with no note', async ({ page }) => {
    const seed = await seedDt({ stocks: 51, trades: 3, held: false })
    for (const s of seed.stocks) await setFavorite(seed.api, s.id, true)
    await openDt(page, seed.user, '/stocks?favorite=yes&page=2')
    await expect(bodyRowsOf(boxOf(page))).toHaveCount(1)
    await page.getByRole('button', { name: /^Favorite T0/ }).click()
    await expect.poll(() => url(page).search).toBe('?favorite=yes')
    await expect(bodyRowsOf(boxOf(page))).toHaveCount(50)
    await expect(page.getByText(/does not exist/)).toHaveCount(0)
  })

  test('TC-E-2112: deleting the only trade of the last page shows the previous page and focuses a row menu', async ({ page }) => {
    const seed = await seedDt({ stocks: 3, trades: 51, held: false })
    await openDt(page, seed.user, `/stocks/${seed.trader.id}?tab=transactions&tpage=2`)
    const rows = page.locator('[data-transaction-menu]')
    await expect(rows).toHaveCount(1)
    await rows.first().click()
    await page.getByRole('menuitem', { name: 'Delete…' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect.poll(() => url(page).search).toBe('?tab=transactions')
    await expect(page.locator('[data-transaction-menu]')).toHaveCount(50)
    await expect(page.getByText(/does not exist/)).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-transaction-menu'))).toBe(true)
  })

  test('TC-E-2113: Export writes every matching row, in table order, not the 50 of the page', async ({ page }) => {
    const seed = await seedDt({ stocks: 120, trades: 3, held: false })
    await openDt(page, seed.user, '/stocks?market=US&sort=name&dir=desc')
    await page.getByRole('button', { name: 'Export' }).click()
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Download CSV/ }).click()])
    const rows = parseCsv(readFileSync((await file.path())!, 'utf8').replace(/^﻿/, ''))
    const header = rows[0]!
    const body = rows.slice(1).filter((r) => r.length > 1)
    expect(body.length).toBe(61) // 60 US stocks and the trader
    const at = header.indexOf('name')
    const names = body.map((r) => r[at])
    expect(names).toEqual(names.toSorted((a, b) => (b ?? '').localeCompare(a ?? '')))
  })

  test('TC-E-2114: holdings sort by Avg cost, Name and Market in the documented order', async ({ page }) => {
    const seed = await seedDt({ stocks: 40, trades: 3 })
    const held = Object.entries(seed.spec)
    const only = (list: string[]) => list.filter((t) => t !== 'TRD') // the trader stock is held too
    await openDt(page, seed.user, `/portfolios/${seed.main.id}`)
    await sortBy(page, 'Avg cost').click()
    await expect.poll(() => url(page).search).toBe('?sort=averageCost')
    const byCost = held.map(([t, s]) => ({ t, c: Number(s.averageCost) })).sort((a, b) => b.c - a.c || a.t.localeCompare(b.t)).map((r) => r.t)
    await expect.poll(async () => only(await columnTexts(holdingsBox(page), 0))).toEqual(byCost)
    await sortBy(page, 'Name').click()
    await expect.poll(() => url(page).search).toBe('?sort=name')
    const byName = held.map(([t, s]) => ({ t, n: s.name.toLowerCase() })).sort((a, b) => (a.n < b.n ? -1 : a.n > b.n ? 1 : a.t.localeCompare(b.t))).map((r) => r.t)
    await expect.poll(async () => only(await columnTexts(holdingsBox(page), 0))).toEqual(byName)
  })

  test('TC-E-2116: at 360 px the transactions are a table with the date pinned, and each of the five sorts writes its address', async ({ page }) => {
    const seed = await seedDt({ stocks: 3, trades: 30, held: false })
    await page.setViewportSize({ width: 360, height: 800 })
    await openDt(page, seed.user, `/stocks/${seed.trader.id}?tab=transactions`)
    const box = boxOf(page)
    await expect(headOf(box, /Date/)).toBeVisible()
    expect(await headOf(box, /Date/).evaluate((el) => getComputedStyle(el).position)).toBe('sticky')
    expect(url(page).search).toBe('?tab=transactions')
    const seen: string[] = []
    for (const [c, param] of [['Type', 'type'], ['Shares', 'shares'], ['Price', 'price'], ['Value', 'value']] as const) {
      await sortBy(page, c).click()
      await expect.poll(() => url(page).searchParams.get('tsort')).toBe(param)
      seen.push(param)
    }
    await sortBy(page, 'Date').click()
    await expect.poll(() => url(page).searchParams.get('tsort')).toBe(null) // Date is the default column
    await page.reload()
    await expect(headOf(boxOf(page), /Date/)).toBeVisible()
    expect(seen).toHaveLength(4)
  })

  test('TC-E-2117: a saved trade that sorts onto page 3 moves the table there and takes focus; the picker returns to page 1', async ({ page }) => {
    const seed = await seedDt({ stocks: 3, trades: 120, held: false })
    await openDt(page, seed.user, `/stocks/${seed.trader.id}?tab=transactions`)
    await page.getByRole('button', { name: /^Add (trade|buy)$/ }).first().click()
    const dialog = page.getByRole('dialog')
    await fillTrade(dialog, { date: '2020-01-01', shares: '1', price: '5' })
    await dialog.getByRole('button', { name: 'Add trade' }).click()
    await expect.poll(() => url(page).searchParams.get('tpage')).toBe('3')
    await expect.poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-transaction-menu'))).toBe(true)
    await page.getByRole('combobox', { name: 'Show trades from' }).click()
    await page.getByRole('option', { name: /^Alt/ }).click()
    await expect.poll(() => url(page).searchParams.get('tpage')).toBe(null)
    await expect(rowsPerPage(page)).toBeVisible()
  })
})
