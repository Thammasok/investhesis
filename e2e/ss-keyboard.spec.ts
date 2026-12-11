import { expect, test } from '@playwright/test'
import { storeSession, toast } from './lib/sl.ts'
import { pickDate, addTradeButton, positionCard, seedSsA, tradeDialog } from './lib/ss.ts'

test('TC-E-1654: add a trade with the keyboard only, focus returns to the row menu', async ({ page }) => {
  const { user, stocks } = await seedSsA()
  await storeSession(page, user)
  await page.goto(`/stocks/${stocks.MSFT.id}?tab=transactions`)
  await page.waitForLoadState('networkidle')
  await addTradeButton(page).focus()
  await page.keyboard.press('Enter')
  const dialog = tradeDialog(page)
  await expect(dialog).toBeVisible()
  await pickDate(dialog, '2026-06-01')
  await dialog.getByLabel('Shares').fill('10')
  await dialog.getByLabel('Price per share').fill('100')
  await dialog.getByRole('button', { name: 'Add trade' }).focus()
  await page.keyboard.press('Enter')
  await expect(toast(page, 'Buy added')).toBeVisible()
  await expect(positionCard(page)).toContainText('$1,000.00')
  await expect(dialog).toBeHidden()
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-transaction-menu') !== null)).toBe(true)
})

test('TC-E-1655: Escape closes the dialog and returns focus to Add trade', async ({ page }) => {
  const { user, stocks } = await seedSsA()
  await storeSession(page, user)
  await page.goto(`/stocks/${stocks.AAPL.id}?tab=transactions`)
  await page.waitForLoadState('networkidle')
  const opener = addTradeButton(page)
  await opener.focus()
  await page.keyboard.press('Enter')
  await expect(tradeDialog(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(tradeDialog(page)).toBeHidden()
  await expect(opener).toBeFocused()
})
