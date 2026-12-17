import { expect, test } from '@playwright/test'
import { columnsButton, toggleColumn } from './lib/dt.ts'
import { addHeldStocksSql, apiCalls, byPortfolio, HOLDINGS, holdingsBox, holdingsTable, openOverview, rowsOf, section, seedOvA, seedOvF, sortHeader, tickersOf } from './lib/ov.ts'
import { openSignedIn, settled } from './lib/sl.ts'

test.use({ locale: 'en-US' })

const pager = (page: import('@playwright/test').Page) => page.getByRole('navigation', { name: `Pages of ${HOLDINGS}` })
const range = (page: import('@playwright/test').Page) => pager(page).getByText(/ of \d+$/).first()
const sideNav = (page: import('@playwright/test').Page) => page.getByRole('navigation', { name: 'Main' })

test.describe('combined holdings: address, pages, rows', () => {
  test('TC-E-3178: sort and page live in the address with replace; reload and bookmark show the same rows; a typed page past the end shows the last with a note', async ({ page }) => {
    test.setTimeout(120_000)
    const { user } = await seedOvF(51)
    // Arrive from /stocks so the history has a page to go back to (a `replace` adds no entry).
    await openSignedIn(page, user, '/stocks')
    await settled(page)
    await sideNav(page).getByRole('link', { name: 'Portfolios' }).click()
    await expect(holdingsTable(page)).toBeVisible()
    await expect(range(page)).toHaveText('1–50 of 51')
    expect((await tickersOf(holdingsTable(page)))[0]).toBe('S051') // default: cost descending

    await sortHeader(page, 'Ticker').click()
    await expect(page).toHaveURL(/\/portfolios\?sort=ticker$/)
    await expect.poll(async () => (await tickersOf(holdingsTable(page)))[0]).toBe('S001')
    await sortHeader(page, 'Ticker').click()
    await expect(page).toHaveURL(/\/portfolios\?sort=ticker&dir=desc$/)
    await expect.poll(async () => (await tickersOf(holdingsTable(page)))[0]).toBe('S051')
    await expect(holdingsTable(page).getByRole('columnheader', { name: /Ticker/ })).toHaveAttribute('aria-sort', 'descending')

    await pager(page).getByRole('button', { name: 'Next page' }).click()
    await expect(page).toHaveURL(/\/portfolios\?sort=ticker&dir=desc&page=2$/)
    await expect(range(page)).toHaveText('51–51 of 51')
    expect(await tickersOf(holdingsTable(page))).toEqual(['S001'])

    // Reload and bookmark show the same rows.
    await page.reload()
    await expect(range(page)).toHaveText('51–51 of 51')
    expect(await tickersOf(holdingsTable(page))).toEqual(['S001'])
    await page.goto('/portfolios?sort=ticker&dir=desc&page=2')
    await expect(range(page)).toHaveText('51–51 of 51')
    expect(await tickersOf(holdingsTable(page))).toEqual(['S001'])

    // A page past the end shows the last page with a note, and the address is not rewritten.
    await page.goto('/portfolios?page=9')
    await expect(range(page)).toHaveText('51–51 of 51')
    await expect(section(page).getByRole('status').filter({ hasText: 'Page 9 does not exist. Showing page 2, the last.' })).toBeVisible()
    await expect(page).toHaveURL(/\/portfolios\?page=9$/)

    // Back leaves /portfolios: the sorts and pages were `replace`, so the first history step back is the page before, not a sort.
    await page.goto('/stocks')
    await sideNav(page).getByRole('link', { name: 'Portfolios' }).click()
    await sortHeader(page, 'Name').click()
    await expect(page).toHaveURL(/\/portfolios\?sort=name$/)
    await pager(page).getByRole('button', { name: 'Next page' }).click()
    await expect(page).toHaveURL(/\/portfolios\?sort=name&page=2$/)
    await page.goBack()
    await expect(page).toHaveURL(/\/stocks/)
  })

  test('TC-E-3179: a stock held in two portfolios opens by keyboard, its lines and the ticker link to their pages, a one-portfolio row has no disclosure', async ({ page }) => {
    test.setTimeout(90_000)
    const seed = await seedOvA()
    const { Dime, DimeThb } = seed.portfolios
    await openOverview(page, seed.user)
    const table = holdingsTable(page)
    const show = table.getByRole('button', { name: 'Show portfolios of ADBE' })
    await expect(show).toHaveAttribute('aria-expanded', 'false')
    // PTT is held in one portfolio: no disclosure, its portfolio under the ticker.
    await expect(table.getByRole('button', { name: /PTT/ })).toHaveCount(0)
    await expect(table.getByRole('link', { name: 'Dime THB' })).toHaveAttribute('href', `/portfolios/${DimeThb.id}`)

    await show.focus()
    await page.keyboard.press('Enter')
    const hide = table.getByRole('button', { name: 'Hide portfolios of ADBE' })
    await expect(hide).toHaveAttribute('aria-expanded', 'true')
    await expect(hide).toBeFocused()
    const lines = table.locator('tbody tr[id] li')
    await expect(lines).toHaveText(['Dime 10 $500.0000 $5,000.00', 'Main 5 $518.0000 $2,590.00'])
    await page.keyboard.press('Space')
    await expect(table.getByRole('button', { name: 'Show portfolios of ADBE' })).toHaveAttribute('aria-expanded', 'false')
    await expect(table.getByRole('button', { name: 'Show portfolios of ADBE' })).toBeFocused()
    await expect(lines).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expect(lines).toHaveCount(2)

    // The line's portfolio link, then back; the ticker link, then back; the By portfolio link.
    await lines.first().getByRole('link', { name: 'Dime', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/portfolios/${Dime.id}$`))
    await page.goBack()
    await expect(holdingsTable(page)).toBeVisible()
    await holdingsTable(page).getByRole('link', { name: 'ADBE', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/stocks/${seed.stocks.ADBE.id}`))
    await page.goBack()
    await expect(holdingsTable(page)).toBeVisible()
    await byPortfolio(page).getByRole('link', { name: 'Dime', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/portfolios/${Dime.id}$`))
  })

  test('TC-E-3180: one read of each of the three routes per visit, and a sort, a page, an expand and the Columns menu send nothing', async ({ page }) => {
    test.setTimeout(90_000)
    const seed = await seedOvA()
    addHeldStocksSql(seed.user, seed.portfolios.DimeThb.id, 51)
    const calls = apiCalls(page)
    await openOverview(page, seed.user)
    await expect(holdingsTable(page)).toBeVisible()
    const visit = calls()
    expect(visit.filter((c) => c === 'GET /portfolios')).toHaveLength(1)
    expect(visit.filter((c) => c === 'GET /stocks')).toHaveLength(1)
    // `GET /settings` is also read once by the account-preference sync after sign-in, outside the loader.
    expect(visit.filter((c) => c === 'GET /settings').length).toBeGreaterThanOrEqual(1)
    expect(visit.filter((c) => c === 'GET /settings').length).toBeLessThanOrEqual(2)
    expect(visit.filter((c) => !c.startsWith('GET '))).toEqual([])
    const mark = visit.length

    await holdingsTable(page).getByRole('button', { name: 'Show portfolios of ADBE' }).click()
    await expect(holdingsTable(page).getByRole('button', { name: 'Hide portfolios of ADBE' })).toBeVisible()
    await sortHeader(page, 'Ticker').click()
    await expect(page).toHaveURL(/sort=ticker$/)
    await sortHeader(page, 'Ticker').click()
    await expect(page).toHaveURL(/sort=ticker&dir=desc$/)
    await pager(page).getByRole('button', { name: 'Next page' }).click()
    await expect(page).toHaveURL(/page=2$/)
    await toggleColumn(page, 'Market')
    await expect(columnsButton(page)).toBeVisible()
    await settled(page)
    expect(calls().slice(mark)).toEqual([])
  })
})

test.describe('combined holdings: how many stocks', () => {
  for (const count of [50, 51, 500]) {
    test(`TC-E-3185: ${count} held stocks: the count or range, the last page, and Weight sorts descending first`, async ({ page }) => {
      test.setTimeout(180_000)
      const { user } = await seedOvF(count)
      await openOverview(page, user, { rings: false })
      await expect(page.getByRole('heading', { level: 3, name: `Combined holdings (${count})` })).toBeVisible()
      // The stocks are in cost order by default: S<count> costs the most.
      expect((await tickersOf(holdingsTable(page)))[0]).toBe(`S${String(count).padStart(3, '0')}`)
      if (count === 50) {
        // Deviation: everything fits on one page, so the pager draws only the count, not `1–50 of 50`.
        await expect(section(page).getByText('50 held stocks', { exact: true })).toBeVisible()
        await expect(pager(page)).toHaveCount(0)
        return
      }
      await expect(range(page)).toHaveText(`1–50 of ${count}`)
      await pager(page).getByRole('button', { name: 'Last page' }).click()
      const last = count === 51 ? '51–51 of 51' : '451–500 of 500'
      await expect(range(page)).toHaveText(last)
      await expect(pager(page).getByRole('button', { name: 'Next page' })).toBeDisabled()
      await expect(await rowsOf(holdingsTable(page))).toHaveLength(count === 51 ? 1 : 50)

      await sortHeader(page, 'Weight %').click()
      await expect(page).toHaveURL(/\/portfolios\?sort=weight$/)
      await expect(holdingsTable(page).getByRole('columnheader', { name: /Weight %/ })).toHaveAttribute('aria-sort', 'descending')
      await expect(range(page)).toHaveText(`1–50 of ${count}`)
      // Weight sorts by the one-decimal figure shown, so near equal costs tie and fall back to the ticker: the weights only ever go down.
      const weights = (await rowsOf(holdingsTable(page))).map((r) => Number(r[7]))
      expect(weights).toEqual([...weights].sort((a, b) => b - a))
      expect(weights[0]).toBeGreaterThan(weights.at(-1)! - 0.0001)
      await expect(holdingsBox(page)).toBeVisible()
    })
  }
})
