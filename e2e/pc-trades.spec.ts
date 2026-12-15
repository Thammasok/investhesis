import { expect, test, type Page } from '@playwright/test'
import { apiAs, fillStockForm, newUser, saveStock, toast, us } from './lib/sl.ts'
import { editDialog, openPc, pickCurrency, seedPcA, writes } from './lib/pc.ts'
import { addTradeButton, fillTrade, openStock, positionCard, tradeDialog } from './lib/ss.ts'

test.use({ locale: 'en-US' })

const portfolioSelect = (page: Page) => tradeDialog(page).getByRole('combobox', { name: 'Portfolio' })
async function pickPortfolio(page: Page, name: RegExp) {
  await portfolioSelect(page).click()
  await page.getByRole('option', { name }).click()
}
async function openAdd(page: Page) {
  await addTradeButton(page).click()
  await tradeDialog(page).waitFor()
}

test.describe('trades take the currency of their portfolio', () => {
  test('TC-E-2005: no Currency field; the symbol follows the pick; the trade is stored in the portfolio currency', async ({ page }) => {
    const { user, api, stocks, portfolios } = await seedPcA()
    await openStock(page, user, stocks.NVDA.id)
    await openAdd(page)
    const dialog = tradeDialog(page)
    await expect(dialog.getByRole('combobox', { name: /currency/i })).toHaveCount(0)
    await portfolioSelect(page).click()
    await expect(page.getByRole('option', { name: 'Dime THB · THB' })).toBeVisible()
    await expect(page.getByRole('option', { name: 'Dime USD · USD' })).toBeVisible()
    await page.getByRole('option', { name: 'Dime THB · THB' }).click()
    await fillTrade(dialog, { shares: '2', price: '100' })
    await expect(dialog.getByText('฿').first()).toBeVisible()
    await pickPortfolio(page, /^Dime USD/)
    await expect(dialog.getByText('$').first()).toBeVisible()
    await pickPortfolio(page, /^Dime THB/)
    await dialog.getByRole('button', { name: 'Add trade' }).click()
    await expect(toast(page, 'Buy added')).toBeVisible()
    const log = await api.transactions(stocks.NVDA.id)
    expect(log.transactions).toHaveLength(1)
    expect(log.transactions[0]).toMatchObject({ currency: 'THB', portfolioId: portfolios.DimeThb.id })
  })

  test('TC-E-2006: a US stock in a THB portfolio shows its position in baht, unconverted', async ({ page }) => {
    const { user, api, stocks, portfolios } = await seedPcA()
    await must201(api.addTransaction(stocks.NVDA.id, { type: 'buy', date: '2026-03-01', shares: '3', price: '123.45', portfolioId: portfolios.DimeThb.id }))
    await openStock(page, user, stocks.NVDA.id)
    await expect(positionCard(page)).toContainText('฿123.4500')
    await expect(positionCard(page)).not.toContainText('$')
    await openPc(page, user)
    await expect(page.getByText('฿3,870.35').first()).toBeVisible()
  })

  const ROWS = [
    { id: 'D4', stock: 'AAPL', portfolio: /^Dime USD/, ok: true },
    { id: 'D5', stock: 'PTT', portfolio: /^Dime USD/, ok: false, text: /trades are in THB; Dime USD uses USD/ },
    { id: 'D6', stock: 'AAPL', portfolio: /^Dime THB/, ok: false, text: /trades are in USD; Dime THB uses THB/ },
    { id: 'D7', stock: 'PTT', portfolio: /^Dime THB/, ok: true },
  ] as const
  for (const row of ROWS) {
    test(`TC-E-2007 ${row.id}: ${row.stock} into ${String(row.portfolio)} is ${row.ok ? 'saved' : 'refused before any request'}`, async ({ page }) => {
      const { user, api, stocks } = await seedPcA()
      const stock = stocks[row.stock]
      await openStock(page, user, stock.id)
      await openAdd(page)
      const dialog = tradeDialog(page)
      await fillTrade(dialog, { shares: '1', price: '10' })
      const seen = writes(page)
      await pickPortfolio(page, row.portfolio)
      if (!row.ok) {
        await expect(dialog.getByText(row.text)).toBeVisible()
        await dialog.getByRole('button', { name: 'Add trade' }).click()
        expect(seen()).toEqual([])
        await expect(portfolioSelect(page)).toBeFocused()
        const other = row.stock === 'AAPL' ? /^Dime USD/ : /^Dime THB/
        await pickPortfolio(page, other)
        await expect(dialog.getByText(row.text)).toHaveCount(0)
      }
      await dialog.getByRole('button', { name: 'Add trade' }).click()
      await expect(toast(page, 'Buy added')).toBeVisible()
      expect((await api.transactions(stock.id)).transactions).toHaveLength(2)
    })
  }

  test('TC-E-2008: an unset portfolio is a problem; Set currency opens a nested dialog and keeps the typed values', async ({ page }) => {
    const { user, api, stocks, portfolios } = await seedPcA()
    await openStock(page, user, stocks.NVDA.id)
    await openAdd(page)
    const dialog = tradeDialog(page)
    await fillTrade(dialog, { shares: '2', price: '50', note: 'keep me' })
    await pickPortfolio(page, /^Main/)
    await expect(dialog.getByText(/Set a currency for Main first/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Set currency' }).click()
    const nested = editDialog(page)
    await pickCurrency(nested, 'USD')
    await nested.getByRole('button', { name: 'Save' }).click()
    await expect(nested).toHaveCount(0)
    await expect(dialog.getByText(/Set a currency for Main first/)).toHaveCount(0)
    await expect(dialog.getByLabel('Shares')).toHaveValue('2')
    await expect(dialog.getByLabel('Note')).toHaveValue('keep me')
    await expect(portfolioSelect(page)).toBeFocused()
    await dialog.getByRole('button', { name: 'Add trade' }).click()
    await expect(toast(page, 'Buy added')).toBeVisible()
    const t = (await api.transactions(stocks.NVDA.id)).transactions[0]
    expect(t).toMatchObject({ currency: 'USD', portfolioId: portfolios.Main.id })
  })

  test('TC-E-2009: Add stock with a first buy has no Cost currency; an unset portfolio blocks Save; a new user gets Main in the stock currency', async ({ page }) => {
    const { user, api } = await seedPcA()
    await openPc(page, user, '/stocks/new')
    await fillStockForm(page, { market: 'TH', ticker: 'zz2009', exchange: 'SET', name: 'Baht Corp' })
    await page.getByRole('checkbox', { name: 'I already hold this stock' }).check()
    await page.getByRole('radio', { name: /I know the trade/ }).check()
    await expect(page.getByText('Cost currency')).toHaveCount(0)
    await page.getByLabel('Portfolio').click()
    await page.getByRole('option', { name: /^Main/ }).click()
    await page.getByLabel('Shares').fill('3')
    await page.getByLabel('Price per share').fill('10')
    await saveStock(page).click()
    await expect(page.getByText(/Set a currency for Main first/)).toBeVisible()
    expect((await api.stocks()).some((s) => s.ticker === 'ZZ2009')).toBe(false)

    const fresh = await newUser('e2e-pc-new')
    const freshApi = await apiAs(fresh)
    // Since Portfolio Cash no first buy can create Main (nothing can fund it) until the form gets its Deposit field in T-006,
    // so the new user's Main is made and funded through the API; what is checked is that it is in the stock's currency.
    const freshMain = (await freshApi.addPortfolio({ name: 'Main', currency: 'THB' })).body
    await freshApi.fund(freshMain.id, 'THB', '100000')
    await openPc(page, fresh, '/stocks/new')
    await fillStockForm(page, { market: 'TH', ticker: 'zz2010', exchange: 'SET', name: 'Baht Two' })
    await page.getByRole('checkbox', { name: 'I already hold this stock' }).check()
    await page.getByRole('radio', { name: /I know the trade/ }).check()
    await page.getByLabel('Portfolio').click()
    await page.getByRole('option', { name: /^Main/ }).click()
    await page.getByLabel('Shares').fill('3')
    await page.getByLabel('Price per share').fill('10')
    await saveStock(page).click()
    await expect(page).toHaveURL(/\/stocks\/[0-9a-f-]+$/)
    const made = await freshApi.portfolios()
    expect(made.map((p) => [p.name, p.currency])).toEqual([['Main', 'THB']])
  })

  test('TC-E-2010: edit and move keep the stored currency, whatever the portfolio', async ({ page }) => {
    const { user, api, stocks, portfolios } = await seedPcA()
    const trade = (await api.transactions(stocks.AAPL.id)).transactions[0]!
    for (const target of [portfolios.DimeThb.id, portfolios.Main.id]) {
      const res = await api.patchTransaction(stocks.AAPL.id, trade.id, { portfolioId: target })
      expect(res.status).toBe(200)
      expect((await api.transactions(stocks.AAPL.id)).transactions[0]?.currency).toBe('USD')
    }
    const res = await api.patchTransaction(stocks.AAPL.id, trade.id, { price: '101' })
    expect(res.status).toBe(200)
    await openStock(page, user, stocks.AAPL.id)
    await expect(positionCard(page)).toContainText('$')
    expect((await api.transactions(stocks.AAPL.id)).transactions[0]).toMatchObject({ currency: 'USD', price: '101.0000' })
  })
})

async function must201(res: Promise<{ status: number; body: unknown }>) {
  const r = await res
  if (r.status !== 201) throw new Error(`expected 201, got ${r.status} ${JSON.stringify(r.body)}`)
}
void us
