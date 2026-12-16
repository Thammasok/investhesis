import { expect, test, type Locator, type Page } from '@playwright/test'
import { action, balanceOf, deleteDialog, entryDialog, focusUndo, menuOfEntry, ok, openStockTrades, seedCashA, toastText, tradeDialogOf } from './lib/cash.ts'
import { pointerUsed, trackPointer } from './lib/hc.ts'
import { openCash } from './lib/cash.ts'
import { apiAs, arrow, newUser, openSignedIn, settled, us, type SavedPortfolio } from './lib/sl.ts'

test.use({ locale: 'en-US' })

/** Presses Tab until `target` has focus (at most `max` times) and returns what each press landed on, as `id` or `role` or tag. */
async function tabUntil(page: Page, target: Locator, max = 12): Promise<string[]> {
  const visited: string[] = []
  const focused = () => target.evaluate((el) => el === document.activeElement)
  for (let i = 0; i < max && !(await focused()); i++) {
    await page.keyboard.press('Tab')
    visited.push(await page.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute('role') || document.activeElement?.tagName.toLowerCase() || 'none'))
  }
  await expect(target).toBeFocused()
  return visited
}

test.describe('cash by keyboard only', () => {
  test('TC-E-3223: reach the Cash tab, deposit, convert and cancel, buy short, Add cash in a nested dialog, and buy, with no pointer', async ({ page }) => {
    test.setTimeout(180_000)
    const user = await newUser('e2e-cash-kbd')
    const api = await apiAs(user)
    const dime = (await ok(api.addPortfolio({ name: 'Dime', currency: 'USD' }))) as SavedPortfolio
    const adbe = await api.stock(us('ADBE', { name: 'Adobe Inc' }))
    await trackPointer(page)
    await openSignedIn(page, user, `/portfolios/${dime.id}`)
    await settled(page)

    // The Cash tab with End, then Tab into its panel: the panel, then Deposit.
    await page.getByRole('tab', { name: 'Stocks' }).focus()
    await page.keyboard.press('End')
    await expect(page.getByRole('tab', { name: 'Cash' })).toHaveAttribute('aria-selected', 'true')
    await expect(action(page, 'Deposit')).toBeVisible()
    // Tab goes to the panel itself (it is a tab stop, tabindex 0), then to Deposit.
    await page.keyboard.press('Tab')
    await expect(page.getByRole('tabpanel')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(action(page, 'Deposit')).toBeFocused()

    // Deposit: Enter opens the dialog on its kind, Tab walks Date, Time, Currency, Amount; Ctrl or Cmd + Enter submits.
    await page.keyboard.press('Enter')
    const dialog = entryDialog(page)
    await expect(dialog.getByRole('radio', { name: 'Deposit', exact: true })).toBeFocused()
    // The time field has a stop for each part of its value, so count the stops by what they are: Date, Time, Currency, then Amount.
    const walked = await tabUntil(page, dialog.locator('#cash-amount'))
    expect(walked[0]).toBe('cash-date')
    const currencyStop = walked.findIndex((w) => w.startsWith('cash-currency-'))
    expect(currencyStop, `the currency radios are a stop after the date and the time: ${walked.join(' > ')}`).toBeGreaterThan(1)
    await page.keyboard.type('5000')
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(dialog).toHaveCount(0)
    await expect(balanceOf(page, 'USD')).toHaveText('$5,000.00')
    const id = (await api.cash(dime.id)).entries[0]!.id
    await expect(menuOfEntry(page, id)).toBeFocused()

    // Convert: choose THB with the arrow keys, type, then Escape saves nothing and focus returns to Convert.
    await action(page, 'Convert').focus()
    await page.keyboard.press('Enter')
    await expect(dialog.getByRole('radio', { name: 'Convert', exact: true })).toBeFocused()
    await tabUntil(page, dialog.getByRole('radio', { name: 'THB → USD' }))
    await arrow(page, 'ArrowRight')
    await expect(dialog.getByRole('radio', { name: 'USD → THB' })).toBeChecked()
    await page.keyboard.press('Tab')
    await expect(dialog.locator('#cash-amount')).toBeFocused()
    await page.keyboard.type('1000')
    await page.keyboard.press('Tab')
    await expect(dialog.locator('#cash-rate')).toBeFocused()
    await page.keyboard.type('35')
    await expect(dialog.locator('output')).toContainText('You receive ฿35,000.00')
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(action(page, 'Convert')).toBeFocused()
    expect((await api.cash(dime.id)).entries).toHaveLength(1)

    // A buy that needs more than the 5,000: the shortfall, Add cash (focus trapped, Escape closes only it), then a saved deposit.
    await openStockTrades(page, user, adbe.id)
    await page.getByRole('button', { name: /^Add (trade|buy)$/ }).first().focus()
    await page.keyboard.press('Enter')
    const trade = tradeDialogOf(page)
    await expect(trade).toBeVisible()
    await trade.getByLabel('Shares').focus()
    await page.keyboard.type('10')
    await page.keyboard.press('Tab')
    await page.keyboard.type('600')
    await expect(trade.getByText('Not enough USD: 1,000.00 short.')).toBeVisible()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    const addCash = trade.getByRole('button', { name: 'Add cash' })
    await expect(addCash).toBeFocused()
    await page.keyboard.press('Enter')
    const nested = entryDialog(page)
    await expect(nested).toBeVisible()
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab')
      expect(await nested.locator(':focus').count(), `Tab ${i + 1} stays inside the nested dialog`).toBe(1)
    }
    await page.keyboard.press('Escape')
    await expect(nested).toHaveCount(0)
    await expect(trade).toBeVisible()
    await expect(trade.getByLabel('Shares')).toBeFocused()

    await addCash.focus()
    await page.keyboard.press('Enter')
    await expect(nested).toBeVisible()
    await expect(nested.locator('#cash-amount')).toHaveValue('1000')
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(nested).toHaveCount(0)
    await expect(trade.getByText(/Not enough USD/)).toHaveCount(0)
    await expect(trade.getByLabel('Shares')).toBeFocused()
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(toastText(page, 'Buy added')).toBeVisible()
    expect((await api.cash(dime.id)).balances.USD).toBe('0.0000')
    expect(await pointerUsed(page)).toBe(false)
  })

  test('TC-E-3224: the row menu, Edit, Delete and Undo by keyboard, with focus on the neighbour and then on the restored row', async ({ page }) => {
    test.setTimeout(180_000)
    const seed = await seedCashA()
    const dime = seed.portfolios.DimeUsd.id
    const [dividend, conversion] = [seed.entries.dividend, seed.entries.conversion]
    await trackPointer(page)
    await openCash(page, seed.user, dime)

    const menu = menuOfEntry(page, dividend.id)
    await menu.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menuitem', { name: 'Edit', exact: true })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('menuitem', { name: 'Delete…', exact: true })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(menu).toBeFocused()

    await page.keyboard.press('Enter')
    await expect(page.getByRole('menuitem', { name: 'Edit', exact: true })).toBeFocused()
    await page.keyboard.press('Enter')
    const dialog = entryDialog(page)
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(menu).toBeFocused()

    await page.keyboard.press('Enter')
    await expect(page.getByRole('menuitem', { name: 'Edit', exact: true })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('menuitem', { name: 'Delete…', exact: true })).toBeFocused()
    await page.keyboard.press('Enter')
    const confirm = deleteDialog(page)
    await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(confirm.getByRole('button', { name: 'Delete', exact: true })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(toastText(page, 'Dividend deleted')).toBeVisible()
    await expect(menuOfEntry(page, dividend.id)).toHaveCount(0)
    await expect(menuOfEntry(page, conversion.id)).toBeFocused()
    expect((await seed.api.cash(dime)).entries.some((e) => e.id === dividend.id)).toBe(false)

    await focusUndo(page)
    await page.keyboard.press('Enter')
    await expect(toastText(page, 'Cash entry restored')).toBeVisible()
    await expect(menuOfEntry(page, dividend.id)).toBeFocused()
    expect((await seed.api.cash(dime)).entries.some((e) => e.id === dividend.id)).toBe(true)
    expect(await pointerUsed(page)).toBe(false)
  })
})
