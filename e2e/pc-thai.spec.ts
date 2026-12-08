import { expect, test } from '@playwright/test'
import { expectNoEnglish, switchInPlace } from './lib/i18n.ts'
import { openPc, seedPcA } from './lib/pc.ts'
import { openStock, positionCard } from './lib/ss.ts'

test.use({ locale: 'en-US' })
const ALLOWED = [/USD|THB|Dime|Main|AAPL|PTT|NVDA|MU|CPALL|Apple|Inc|Corporation|PTT Public Company|Micron|Technology|Sold Out|CP All|Empty|Keys|NVIDIA/]

test.describe('Thai and language switch', () => {
  test('TC-E-2022: the portfolio and trade screens read in Thai', async ({ page }) => {
    const { user, stocks } = await seedPcA()
    await openPc(page, user)
    await switchInPlace(page, 'th')
    await expectNoEnglish(page, 'portfolios', ALLOWED)
    await openStock(page, user, stocks.NVDA.id)
    await page.getByRole('button', { name: /^Add (trade|buy)$/ }).first().click()
    await page.getByRole('dialog').waitFor()
    await switchInPlace(page, 'th')
    // Radix's hidden native <option> keeps the English "Currency not set" it was built with (reported to the owner as a finding); the visible list is checked in web TC-C-2027.
    await expectNoEnglish(page, 'trade dialog', [...ALLOWED, /Currency not set/])
  })

  test('TC-E-2023: switching language with the mismatch problem open re-words it in place', async ({ page }) => {
    const { user, stocks } = await seedPcA()
    await openStock(page, user, stocks.AAPL.id)
    await page.getByRole('button', { name: /^Add (trade|buy)$/ }).first().click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('combobox', { name: 'Portfolio' }).click()
    await page.getByRole('option', { name: /^Dime THB/ }).click()
    await expect(dialog.getByText(/trades are in USD/)).toBeVisible()
    await dialog.getByLabel('Shares').fill('7')
    await switchInPlace(page, 'th')
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(dialog.getByText(/trades are in USD/)).toHaveCount(0)
    const problem = dialog.locator('#tx-portfolio-error')
    await expect(problem).toContainText('USD')
    await expect(problem).toContainText(/[฀-๿]/)
    await expect(dialog.locator('input[value="7"]')).toHaveCount(1)
  })

  test('TC-E-2015: a migrated portfolio blocks a trade until its currency is set, then works', async ({ page }) => {
    const { user, api, stocks, portfolios } = await seedPcA()
    const before = (await api.transactions(stocks.MU.id)).position
    const res = await api.addTransaction(stocks.NVDA.id, { type: 'buy', date: '2026-03-01', shares: '1', price: '5', portfolioId: portfolios.Main.id })
    expect(res.status).toBe(409)
    expect(res.body).toMatchObject({ code: 'portfolio_currency_unset' })
    expect((await api.patchPortfolio(portfolios.Main.id, { currency: 'USD' })).status).toBe(200)
    expect((await api.addTransaction(stocks.NVDA.id, { type: 'buy', date: '2026-03-01', shares: '1', price: '5', portfolioId: portfolios.Main.id })).status).toBe(201)
    expect((await api.transactions(stocks.MU.id)).position).toEqual(before)
    await openStock(page, user, stocks.MU.id)
    await expect(positionCard(page)).toContainText('$')
  })
})
