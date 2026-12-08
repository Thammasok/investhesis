import { expect, test } from '@playwright/test'
import { openPf, seedPfA } from './lib/pf.ts'
import { fillStockForm, saveStock } from './lib/sl.ts'
import { addTradeButton, openStock, positionCard, tradeDialog, transactionsCard } from './lib/ss.ts'

test.describe('trades and portfolios', () => {
  test('TC-E-1902: the stock page shows the total and one row per portfolio, each linking to its page', async ({ page }) => {
    const { user, stocks, portfolios } = await seedPfA()
    await openStock(page, user, stocks.AAPL.id)
    const card = positionCard(page)
    await expect(card).toContainText('20')
    await expect(card.getByRole('link', { name: 'Dime' })).toHaveAttribute('href', `/portfolios/${portfolios.Dime.id}`)
    await expect(card.getByRole('link', { name: 'SBITO' })).toBeVisible()
  })

  test('TC-E-1903: a sell larger than its own portfolio holds is refused naming the portfolio, though the total covers it', async ({ page }) => {
    const { user, api, stocks } = await seedPfA()
    await openStock(page, user, stocks.AAPL.id)
    await addTradeButton(page).click()
    const dialog = tradeDialog(page)
    await dialog.getByRole('radio', { name: 'Sell' }).click()
    await dialog.getByLabel('Portfolio').click()
    await page.getByRole('option', { name: 'Dime' }).click()
    await dialog.getByLabel('Shares').fill('15')
    await dialog.getByLabel('Price per share').fill('120')
    await dialog.getByRole('button', { name: 'Add trade' }).click()
    await expect(dialog.getByText(/Not enough shares in Dime/)).toBeVisible()
    await dialog.getByLabel('Shares').fill('4')
    await dialog.getByRole('button', { name: 'Add trade' }).click()
    await expect.poll(async () => (await api.transactions(stocks.AAPL.id)).transactions.length).toBe(3)
  })

  test('TC-E-1904: the portfolio picker narrows the Transactions section without a request', async ({ page }) => {
    const { user, stocks } = await seedPfA()
    await openStock(page, user, stocks.AAPL.id)
    const requests: string[] = []
    page.on('request', (r) => requests.push(`${r.method()} ${new URL(r.url()).pathname}`))
    const section = transactionsCard(page)
    await section.getByRole('combobox', { name: 'Show trades from' }).click()
    await page.getByRole('option', { name: 'SBITO' }).click()
    await expect(section).toContainText('1 of 2')
    expect(requests.filter((r) => r.startsWith('GET '))).toEqual([])
  })

  test('TC-E-1905: a trade changes portfolio through the API and the breakdown follows', async ({ page }) => {
    const { user, api, stocks, portfolios } = await seedPfA()
    const sbito = (await api.transactions(stocks.AAPL.id)).transactions.find((t) => t['portfolioId'] === portfolios.SBITO.id)
    expect((await api.patchTransaction(stocks.AAPL.id, sbito?.id as string, { portfolioId: portfolios.Main.id })).status).toBe(200)
    await openStock(page, user, stocks.AAPL.id)
    const card = positionCard(page)
    await expect(card.getByRole('link', { name: 'Main' })).toBeVisible()
    await expect(card.getByRole('link', { name: 'SBITO' })).toHaveCount(0)
  })

  test('TC-E-1906: Add stock with a first buy names its portfolio', async ({ page }) => {
    const { user, api, portfolios } = await seedPfA()
    await openPf(page, user, '/stocks/new')
    await fillStockForm(page, { market: 'US', ticker: 'zz1906', exchange: 'NASDAQ', name: 'Zed Corp' })
    await page.getByRole('checkbox', { name: 'I already hold this stock' }).check()
    await page.getByRole('radio', { name: /I know the trade/ }).check()
    await page.getByLabel('Portfolio').click()
    await page.getByRole('option', { name: 'SBITO' }).click()
    await page.getByLabel('Shares').fill('3')
    await page.getByLabel('Price per share').fill('10')
    await saveStock(page).click()
    await expect(page).toHaveURL(/\/stocks\/[0-9a-f-]+$/)
    const stock = (await api.stocks()).find((s) => s.ticker === 'ZZ1906')
    const log = await api.transactions(stock?.id as string)
    expect(log.transactions[0]?.['portfolioId']).toBe(portfolios.SBITO.id)
  })
})
