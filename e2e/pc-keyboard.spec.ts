import { expect, test } from '@playwright/test'
import { currencyBox, editDialog, menuOf, newDialog, openPc, seedPcA } from './lib/pc.ts'

test.use({ locale: 'en-US' })

test.describe('TC-E-2021 keyboard only', () => {
  test('TC-E-2021: a missing currency is fixed with keys, and a locked portfolio is skipped', async ({ page }) => {
    const { user, api } = await seedPcA()
    await openPc(page, user)
    await page.getByRole('button', { name: 'New portfolio' }).first().focus()
    await page.keyboard.press('Enter')
    const dialog = newDialog(page)
    await expect(dialog.getByLabel('Name')).toBeFocused()
    await page.keyboard.type('Keys Two')
    const create = dialog.getByRole('button', { name: 'Create' })
    await create.focus()
    await page.keyboard.press('Enter')
    await expect(dialog.getByText('Choose a currency.')).toBeVisible()
    await expect(currencyBox(dialog)).toBeFocused()
    // Enter opens the list (first option, USD, is active); Enter picks it and focus returns to the combobox.
    await page.keyboard.press('Enter')
    await expect(page.getByRole('option', { name: 'USD', exact: true })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expect(currencyBox(dialog)).toHaveText('USD')
    await expect(currencyBox(dialog)).toBeFocused()
    await create.focus()
    await page.keyboard.press('Enter')
    await expect(menuOf(page, 'Keys Two')).toBeFocused()
    expect((await api.portfolios()).find((p) => p.name === 'Keys Two')?.currency).toBe('USD')
  })

  test('TC-E-2021: Edit on a locked portfolio has no Currency combobox tab stop', async ({ page }) => {
    const { user } = await seedPcA()
    await openPc(page, user)
    await menuOf(page, 'Dime USD').focus()
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: /^Edit…/ }).focus()
    await page.keyboard.press('Enter')
    const dialog = editDialog(page)
    await expect(dialog.getByLabel('Name')).toBeFocused()
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab')
      expect(await page.evaluate(() => document.activeElement?.getAttribute('role'))).not.toBe('combobox')
    }
  })

  test('TC-E-2021: Escape closes only the nested Set currency dialog', async ({ page }) => {
    const { user, stocks } = await seedPcA()
    await openPc(page, user, `/stocks/${stocks.NVDA.id}?tab=transactions`)
    await page.getByRole('button', { name: /^Add (trade|buy)$/ }).first().click()
    const trade = page.getByRole('dialog')
    await trade.getByRole('combobox', { name: 'Portfolio' }).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('option', { name: /^Main/ }).click()
    await trade.getByRole('button', { name: 'Set currency' }).click()
    await expect(editDialog(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(editDialog(page)).toHaveCount(0)
    await expect(page.getByRole('dialog', { name: /Add trade/ })).toBeVisible()
  })
})
