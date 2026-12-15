import { expect, test } from '@playwright/test'
import { toast } from './lib/sl.ts'
import { pickDate, addTrade, addTradeButton, fillTrade, openStock, positionCard, rowMenu, seedSsA, tradeDialog, transactionsCard } from './lib/ss.ts'

test.describe('trades on the stock page', () => {
  test('TC-E-1600: add a buy, read the position, reload', async ({ page }) => {
    const { user, api, stocks } = await seedSsA()
    await openStock(page, user, stocks.MSFT.id)
    await addTrade(page, { date: '2026-06-01', shares: '10', price: '100' })
    await expect(toast(page, 'Buy added')).toBeVisible()
    await expect(positionCard(page)).toContainText('$1,000.00')
    await expect(positionCard(page)).toContainText('$100.0000')
    await page.reload()
    await expect(positionCard(page)).toContainText('$1,000.00')
    expect((await api.getStock(stocks.MSFT.id)).holding).toEqual({ shares: '10.0000', averageCost: '100.0000', costCurrency: 'USD' })
  })

  test('TC-E-1601: P2 to P5 through the dialog', async ({ page }) => {
    const { user, stocks } = await seedSsA()
    await openStock(page, user, stocks.MSFT.id)
    await addTrade(page, { date: '2026-01-10', shares: '10', price: '100' })
    await expect(positionCard(page)).toContainText('$100.0000')
    await addTrade(page, { date: '2026-02-01', shares: '5', price: '110', fee: '5' })
    await expect(positionCard(page)).toContainText('$103.6667')
    await addTrade(page, { type: 'Sell', date: '2026-03-01', shares: '15', price: '90' })
    await expect(positionCard(page)).toContainText('Sold out')
    await addTrade(page, { date: '2026-04-01', shares: '4', price: '90' })
    await expect(positionCard(page)).toContainText('$90.0000')
    await expect(positionCard(page)).toContainText('$360.00')
  })

  test('TC-E-1602: the preview agrees with the saved position', async ({ page }) => {
    const { user, stocks } = await seedSsA()
    await openStock(page, user, stocks.AAPL.id)
    await addTradeButton(page).click()
    const dialog = tradeDialog(page)
    await fillTrade(dialog, { type: 'Sell', date: '2026-04-01', shares: '4', price: '120' })
    await expect(dialog.getByRole('status')).toContainText('After this sell in Main: 6 shares · avg $103.6667')
    await dialog.getByRole('button', { name: 'Add trade' }).click()
    await expect(positionCard(page)).toContainText('$103.6667')
    await expect(positionCard(page).getByText('6', { exact: true })).toBeVisible()
  })

  test('TC-E-1603: an oversell is refused with its date, and nothing is saved', async ({ page }) => {
    const { user, api, stocks } = await seedSsA()
    await openStock(page, user, stocks.AAPL.id)
    await addTradeButton(page).click()
    const dialog = tradeDialog(page)
    await fillTrade(dialog, { type: 'Sell', date: '2026-04-01', shares: '11', price: '1' })
    await dialog.getByRole('button', { name: 'Add trade' }).click()
    await expect(dialog).toContainText('Not enough shares in Main on 1 Apr 2026.')
    await expect(dialog).toBeVisible()
    expect((await api.transactions(stocks.AAPL.id)).transactions).toHaveLength(3)
  })

  test('TC-E-1604: editing the buy past the sell is refused, an allowed edit saves', async ({ page }) => {
    const { user, api, stocks } = await seedSsA()
    await openStock(page, user, stocks.SOLD.id)
    const buy = (await api.transactions(stocks.SOLD.id)).transactions.find((t) => t.type === 'buy')!
    await rowMenu(page, buy.id).click()
    await page.getByRole('menuitem', { name: 'Edit' }).click()
    const dialog = tradeDialog(page)
    await pickDate(dialog, '2026-03-01')
    await dialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(dialog).toContainText('10 Feb 2026')
    await pickDate(dialog, '2026-01-11')
    await dialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(dialog).toBeHidden()
    await expect.poll(async () => (await api.transactions(stocks.SOLD.id)).transactions.find((t) => t.id === buy.id)?.date).toBe('2026-01-11')
  })

  test('TC-E-1605: delete, Undo, and a refused delete', async ({ page }) => {
    const { user, api, stocks, log } = await seedSsA()
    await openStock(page, user, stocks.AAPL.id)
    const sell = log[2]!
    await rowMenu(page, sell.id).click()
    await page.getByRole('menuitem', { name: 'Delete…' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect(toast(page, 'Trade deleted')).toBeVisible()
    await expect.poll(async () => (await api.transactions(stocks.AAPL.id)).transactions.length).toBe(2)
    await toast(page, 'Trade deleted').getByRole('button', { name: 'Undo' }).click()
    await expect(toast(page, 'Trade restored')).toBeVisible()
    const after = (await api.transactions(stocks.AAPL.id)).transactions
    expect(after.map((t) => t.id)).toEqual(log.map((t) => t.id).reverse())
    // the buy of a sold-out stock is needed by its sell
    await openStock(page, user, stocks.SOLD.id)
    const needed = (await api.transactions(stocks.SOLD.id)).transactions.find((t) => t.type === 'buy')!
    await rowMenu(page, needed.id).click()
    await page.getByRole('menuitem', { name: 'Delete…' }).click()
    const confirm = page.getByRole('alertdialog')
    await confirm.getByRole('button', { name: 'Delete' }).click()
    await expect(confirm).toContainText('A later sell on 10 Feb 2026 needs these shares.')
    expect((await api.transactions(stocks.SOLD.id)).transactions).toHaveLength(2)
  })

  test('TC-E-1606: the currency is locked while the log has entries', async ({ page }) => {
    const { user, stocks } = await seedSsA()
    await openStock(page, user, stocks.AAPL.id)
    await addTradeButton(page).click()
    const dialog = tradeDialog(page)
    await expect(dialog.getByRole('radio', { name: 'THB' })).toHaveCount(0)
    // The currency is no longer typed: it is the portfolio's, shown beside its name.
    await expect(dialog.getByRole('combobox', { name: 'Portfolio' })).toContainText('USD')
  })

  test('TC-E-1607: the held mark is replaced by the first trade', async ({ page }) => {
    const { user, api, stocks } = await seedSsA()
    // A buy needs cash since Portfolio Cash: the portfolio the test buys into is funded first.
    const baht = (await api.addPortfolio({ name: 'Baht', currency: 'THB' })).body
    await api.fund(baht.id, 'THB', '100000')
    await openStock(page, user, stocks.PTTEP.id)
    await expect(positionCard(page)).toContainText('Held · amount not recorded')
    await positionCard(page).getByRole('button', { name: 'Clear held mark' }).click()
    await expect(positionCard(page)).toContainText('Not held.')
    await positionCard(page).getByRole('button', { name: 'Mark as held, no amount' }).click()
    await expect(positionCard(page)).toContainText('Held · amount not recorded')
    await addTrade(page, { date: '2026-06-01', portfolio: 'Baht', shares: '100', price: '30' })
    await expect(positionCard(page)).toContainText('฿3,000.00')
    await expect(positionCard(page).getByRole('button', { name: 'Clear held mark' })).toHaveCount(0)
    expect((await api.getStock(stocks.PTTEP.id)).holding?.shares).toBe('100.0000')
  })

  test('TC-E-1608: at 1,000 trades Add trade is disabled and a direct POST is refused', async ({ page }) => {
    const { user, api, stocks } = await seedSsA()
    const filler = await api.stock({ ticker: 'BIG', market: 'US', exchange: 'NASDAQ', name: 'Big log' })
    // 999 more through the API would be slow; the table accepts the same rows the service would
    const { psql } = await import('../scripts/lib/stack.ts')
    psql(`insert into app.portfolios (user_id, name, name_key) values ('${user.id}', 'Main', 'main') on conflict (user_id, name_key) do nothing; insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency) select '${user.id}', '${filler.id}', (select id from app.portfolios where user_id = '${user.id}' and name_key = 'main'), 'buy', '2026-01-01', 1, 1, 'USD' from generate_series(1, 1000);`)
    await openStock(page, user, filler.id)
    await expect(transactionsCard(page)).toContainText('A stock can hold up to 1,000 trades.')
    await expect(addTradeButton(page)).toHaveAttribute('aria-disabled', 'true')
    const res = await api.addTransaction(filler.id, { type: 'buy', date: '2026-06-01', shares: '1', price: '1' })
    expect([res.status, res.body.code]).toEqual([409, 'transaction_limit'])
    expect(stocks.AAPL.id).toBeTruthy()
  })
})
