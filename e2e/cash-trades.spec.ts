import { expect, test } from '@playwright/test'
import { balanceOf, cashLine, entryDialog, logRows, ok, openAddTrade, openCash, openStockTrades, submitEntry, toastText, tradeDialogOf } from './lib/cash.ts'
import { apiAs, fillStockForm, newUser, openSignedIn, saveStock, settled, us, type SavedPortfolio } from './lib/sl.ts'
import { fillTrade, rowMenu } from './lib/ss.ts'

test.use({ locale: 'en-US' })

async function dimeWith(prefix: string, deposit: string) {
  const user = await newUser(prefix)
  const api = await apiAs(user)
  const dime = (await ok(api.addPortfolio({ name: 'Dime', currency: 'USD' }))) as SavedPortfolio
  const adbe = await api.stock(us('ADBE', { name: 'Adobe Inc' }))
  await ok(api.addCash(dime.id, { kind: 'deposit', date: '2026-11-20', currency: 'USD', amount: deposit }))
  return { user, api, dime, adbe }
}

test.describe('the trade dialog and cash', () => {
  test('TC-E-3208: a short buy shows the cash line and the problem, Add cash keeps the typed trade, and the buy then saves', async ({ page }) => {
    test.setTimeout(120_000)
    const { user, api, dime, adbe } = await dimeWith('e2e-cash-short-buy', '310.25')
    await openStockTrades(page, user, adbe.id)
    const dialog = await openAddTrade(page, 'Dime')
    await dialog.getByLabel('Shares').fill('5')
    await dialog.getByLabel('Price per share').fill('506')
    await expect(cashLine(dialog)).toContainText('$310.25')
    await expect(cashLine(dialog)).toContainText('after: −$2,219.75')
    await expect(dialog.getByText('Not enough USD: 2,219.75 short.')).toBeVisible()

    await dialog.getByRole('button', { name: 'Add cash' }).click()
    const nested = entryDialog(page)
    await expect(nested).toBeVisible()
    await expect(nested.locator('#cash-amount')).toHaveValue('2219.75')
    await submitEntry(nested).click()
    await expect(nested).toHaveCount(0)
    await expect(dialog.getByText(/Not enough USD/)).toHaveCount(0)
    await expect(cashLine(dialog)).toContainText('after: $0.00')
    await expect(dialog.getByLabel('Shares')).toBeFocused()
    await expect(dialog.getByLabel('Shares')).toHaveValue('5')
    await expect(dialog.getByLabel('Price per share')).toHaveValue('506')

    await dialog.getByRole('button', { name: 'Add trade' }).click()
    await expect(toastText(page, 'Buy added')).toBeVisible()
    expect((await api.cash(dime.id)).balances.USD).toBe('0.0000')
    await openCash(page, user, dime.id)
    await expect(balanceOf(page, 'USD')).toHaveText('$0.00')
  })

  test('TC-E-3209: editing a buy to a bigger one is refused with the amount and date, saves nothing and keeps the typed values', async ({ page }) => {
    const { user, api, dime, adbe } = await dimeWith('e2e-cash-edit-buy', '1000')
    const buy = (await ok(api.call('POST', `/stocks/${adbe.id}/transactions`, { type: 'buy', date: '2026-11-25', shares: '1', price: '800', portfolioId: dime.id }))) as { transaction: { id: string } }
    await openStockTrades(page, user, adbe.id)
    await rowMenu(page, buy.transaction.id).click()
    await page.getByRole('menuitem', { name: 'Edit' }).click()
    const dialog = tradeDialogOf(page)
    await dialog.getByLabel('Shares').fill('2')
    // The problem of the trade's own day names the amount and leaves the date to the cash line above it (cash:trade.short).
    await expect(dialog.getByText('Not enough USD: 600.00 short.')).toBeVisible()
    await expect(cashLine(dialog)).toContainText('Cash on 25 Nov 2026: $1,000.00 · after: −$600.00')
    await dialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(dialog).toBeVisible()
    await expect(dialog.getByLabel('Shares')).toHaveValue('2')
    await expect(dialog.getByText('Not enough USD: 600.00 short.')).toBeVisible()
    const saved = (await api.transactions(adbe.id)).transactions[0]!
    expect(saved).toMatchObject({ id: buy.transaction.id, shares: '1.0000' })
    expect((await api.cash(dime.id)).balances.USD).toBe('200.0000')
    // A smaller edit still saves.
    await dialog.getByLabel('Shares').fill('1')
    await fillTrade(dialog, { shares: '1', price: '700' })
    await dialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(dialog).toBeHidden()
    expect((await api.cash(dime.id)).balances.USD).toBe('300.0000')
  })
})

test.describe('the first buy', () => {
  async function firstBuy(page: import('@playwright/test').Page, deposit?: string) {
    const user = await newUser('e2e-cash-firstbuy')
    const api = await apiAs(user)
    await openSignedIn(page, user, '/stocks/new')
    await settled(page)
    await fillStockForm(page, { market: 'US', ticker: 'adbe', exchange: 'NASDAQ', name: 'Adobe Inc' })
    await page.getByRole('checkbox', { name: 'I already hold this stock' }).check()
    await page.getByRole('radio', { name: /I know the trade/ }).check()
    await page.getByLabel('Shares').fill('10')
    await page.getByLabel('Price per share').fill('120')
    await page.locator('#stock-buyFee').fill('1')
    await expect(page.getByLabel('Deposit')).toHaveValue('1201')
    if (deposit) await page.getByLabel('Deposit').fill(deposit)
    await saveStock(page).click()
    await expect(page).toHaveURL(/\/stocks\/[0-9a-f-]+$/)
    return { user, api }
  }

  test('TC-E-3211: a first buy creates Main with its Deposit, and the card and the log show it', async ({ page }) => {
    test.setTimeout(120_000)
    const { user, api } = await firstBuy(page)
    const [main] = await api.portfolios()
    expect(main).toMatchObject({ name: 'Main', currency: 'USD' })
    expect((await api.cash(main!.id)).balances).toEqual({ THB: '0.0000', USD: '0.0000' })
    await openSignedIn(page, user, '/portfolios?tab=portfolios')
    await settled(page)
    await expect(page.getByText('฿0.00 · $0.00')).toBeVisible()
    await openCash(page, user, main!.id)
    const rows = logRows(page, 'Main')
    await expect(rows).toHaveCount(2)
    await expect(rows.nth(0)).toContainText('Buy')
    await expect(rows.nth(1)).toContainText('Deposit')
    await expect(rows.nth(1)).toContainText('+1,201.00')
  })

  test('TC-E-3212: a Deposit typed by the investor is what Main holds after the buy', async ({ page }) => {
    const { user, api } = await firstBuy(page, '2000')
    const [main] = await api.portfolios()
    expect((await api.cash(main!.id)).balances.USD).toBe('799.0000')
    await openSignedIn(page, user, '/portfolios?tab=portfolios')
    await settled(page)
    await expect(page.getByText('฿0.00 · $799.00')).toBeVisible()
  })
})
