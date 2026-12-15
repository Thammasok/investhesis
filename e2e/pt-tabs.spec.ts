import { expect, test } from '@playwright/test'
import { holdings, legendOf, openPw, seedPwA, stocksTab, tabList, weightsTab } from './lib/pt.ts'

test.use({ locale: 'en-US' })

const tabParam = (page: import('@playwright/test').Page) => new URL(page.url()).searchParams.get('tab')

test.describe('portfolio detail tabs', () => {
  test('TC-E-2300: Stocks by default, Weights by click, deep link, reload and back keep the tab', async ({ page }) => {
    const { user, portfolios } = await seedPwA()
    const base = `/portfolios/${portfolios.Dime.id}`
    await openPw(page, user, base)
    await expect(tabList(page).getByRole('tab')).toHaveText(['Stocks', 'Weights', 'Cash'])
    await expect(stocksTab(page)).toHaveAttribute('aria-selected', 'true')
    await expect(holdings(page)).toBeVisible()
    await weightsTab(page).click()
    await expect.poll(() => tabParam(page)).toBe('weights')
    await expect(weightsTab(page)).toHaveAttribute('aria-selected', 'true')
    await expect(legendOf(page).getByRole('link')).toHaveCount(8)
    await page.reload()
    await expect(weightsTab(page)).toHaveAttribute('aria-selected', 'true')
    await stocksTab(page).click()
    await expect.poll(() => tabParam(page)).toBeNull()
    await expect(holdings(page)).toBeVisible()
    // The writes replace the entry: back leaves the page, it does not step between tabs.
    await openPw(page, user, `${base}?tab=weights`)
    await expect(weightsTab(page)).toHaveAttribute('aria-selected', 'true')
    // A bad value shows Stocks with one note and is not rewritten.
    await openPw(page, user, `${base}?tab=trades`)
    await expect(stocksTab(page)).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByText('"trades" isn\'t a view of this page, so Stocks is shown.')).toBeVisible()
    expect(tabParam(page)).toBe('trades')
  })

  test('TC-E-2301: search and filters are hidden on Weights and come back with their values; a switch sends no request', async ({ page }) => {
    const { user, portfolios } = await seedPwA()
    await openPw(page, user, `/portfolios/${portfolios.Dime.id}`)
    await page.getByRole('searchbox').fill('nvda')
    await expect(holdings(page).getByRole('row')).toHaveCount(2)
    const requests: string[] = []
    page.on('request', (r) => r.url().includes('/api/') && requests.push(r.url()))
    await weightsTab(page).click()
    await expect(legendOf(page).getByRole('link')).toHaveCount(8)
    await expect(page.getByRole('searchbox')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Filters/ })).toHaveCount(0)
    await expect(holdings(page)).toHaveCount(0)
    await stocksTab(page).click()
    await expect(page.getByRole('searchbox')).toHaveValue('nvda')
    await expect(holdings(page).getByRole('row')).toHaveCount(2)
    expect(requests).toEqual([])
  })

  test('TC-E-2306: the ring chunk is fetched only when Weights is first shown', async ({ page }) => {
    const { user, portfolios } = await seedPwA()
    const chunks: string[] = []
    page.on('request', (r) => /components\/ring\/portfolio-ring\.tsx/.test(r.url()) && chunks.push(r.url()))
    await openPw(page, user, `/portfolios/${portfolios.Dime.id}`)
    await expect(holdings(page)).toBeVisible()
    expect(chunks).toEqual([])
    await weightsTab(page).click()
    await expect(page.getByTestId('ring-centre')).toBeVisible()
    expect(chunks.length).toBeGreaterThan(0)
  })

  // portfolio-cash ADR-010: a new portfolio needs Cash before its first buy, so the three tabs always show.
  test('TC-E-2300: a portfolio with nothing held still has the three tabs and the empty card on Stocks', async ({ page }) => {
    const { user, portfolios } = await seedPwA()
    for (const which of ['Sold', 'Empty'] as const) {
      await openPw(page, user, `/portfolios/${portfolios[which].id}`)
      await expect(page.getByText(`Nothing held in ${which}`)).toBeVisible()
      await expect(tabList(page).getByRole('tab')).toHaveText(['Stocks', 'Weights', 'Cash'])
    }
  })
})
