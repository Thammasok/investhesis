import { expect, test } from '@playwright/test'
import portfolios from '../apps/web/src/i18n/locales/th/portfolios.ts'
import { expectNoEnglish, userWithLanguage } from './lib/i18n.ts'
import { byCurrency, byPortfolio, holdingsTable, openOverview, ownFigure, rowsOf, section, seedOvA, tickersOf, totalOf } from './lib/ov.ts'

test.use({ locale: 'en-US', viewport: { width: 1280, height: 900 } })

const ALLOWED = [/Dime|Main|ADBE|AAPL|PTT|Adobe|Apple|Inc|Public|Company|USD|THB|US/]

test.describe('the overview in Thai', () => {
  test('TC-E-3186: every label is Thai, the figures and the order are the English ones, the address carries sort=ticker, and sort, expand and links work', async ({ page }) => {
    test.setTimeout(120_000)
    const { user } = await userWithLanguage('th', 'e2e-ov-th')
    const seed = await seedOvA(user)
    await openOverview(page, seed.user)
    await expect(page.locator('html')).toHaveAttribute('lang', 'th')

    await expect(section(page).getByRole('heading', { level: 2, name: portfolios.overview.title, exact: true })).toBeVisible()
    await expect(totalOf(page)).toHaveText('฿333,150.00')
    await expect(section(page).getByText('ลงทุนตามต้นทุน ฿314,150.00 · เงินสด ฿19,000.00')).toBeVisible()
    // The rate reads "ต่อ USD".
    await expect(section(page).getByText('ที่อัตรา ฿35.00 ต่อ USD')).toBeVisible()
    await expect(ownFigure(page, portfolios.overview.usStocks)).toHaveText('$7,990.00')
    await expect(section(page).getByRole('heading', { level: 3, name: portfolios.overview.byPortfolio })).toBeVisible()
    await expect(section(page).getByRole('heading', { level: 3, name: portfolios.overview.byCurrency })).toBeVisible()
    await expectNoEnglish(page, 'the overview in Thai', ALLOWED)

    // The same figures, in the same order as in English.
    const [fromPortfolio, fromCurrency] = [await rowsOf(byPortfolio(page, portfolios.overview.capPortfolio)), await rowsOf(byCurrency(page, portfolios.overview.capCurrency))]
    expect(fromPortfolio.map((r) => r.slice(1))).toEqual([
      ['฿175,000.00', '฿3,500.00', '฿178,500.00', '53.6 %'],
      ['฿34,500.00', '฿5,500.00', '฿40,000.00', '12.0 %'],
      ['฿104,650.00', '฿10,000.00', '฿114,650.00', '34.4 %'],
    ])
    expect(fromCurrency.map((r) => r[3])).toEqual(['83.9 %', '10.4 %', '1.1 %', '4.7 %'])
    const holdings = holdingsTable(page, portfolios.overview.holdings.caption)
    expect(await tickersOf(holdings)).toEqual(['ADBE', 'PTT', 'AAPL'])
    expect((await rowsOf(holdings))[0]!.slice(3)).toEqual(['15', '$506.0000', '$7,590.00', '฿265,650.00', '84.6'])

    // Sort: the address has the column's canonical name.
    await holdings.getByRole('button', { name: portfolios.overview.holdings.sortBy.replace('{{column}}', portfolios.overview.holdings.columns.ticker) }).click()
    await expect(page).toHaveURL(/\/portfolios\?sort=ticker$/)
    await expect.poll(() => tickersOf(holdings)).toEqual(['AAPL', 'ADBE', 'PTT'])
    // Expand: the lines and the links work.
    await holdings.getByRole('button', { name: portfolios.overview.holdings.show.replace('{{ticker}}', 'ADBE') }).click()
    const hide = holdings.getByRole('button', { name: portfolios.overview.holdings.hide.replace('{{ticker}}', 'ADBE') })
    await expect(hide).toHaveAttribute('aria-expanded', 'true')
    await holdings.getByRole('link', { name: 'Dime', exact: true }).first().click()
    await expect(page).toHaveURL(new RegExp(`/portfolios/${seed.portfolios.Dime.id}`))
  })

  test('TC-E-3186: without a rate the not-counted words are Thai too', async ({ page }) => {
    const { user } = await userWithLanguage('th', 'e2e-ov-th-nr')
    await seedOvA(user, { rate: null })
    await openOverview(page, user)
    await expect(section(page).getByRole('alert')).toContainText(portfolios.overview.noRate)
    await expect(section(page).getByText(portfolios.overview.notCounted).first()).toBeVisible()
    await expectNoEnglish(page, 'the overview without a rate in Thai', ALLOWED)
  })
})
