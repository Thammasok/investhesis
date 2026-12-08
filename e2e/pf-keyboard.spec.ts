import { expect, test } from '@playwright/test'
import { menuOf, openPf, seedPfA } from './lib/pf.ts'

test.describe('TC-E-1923 keyboard only', () => {
  test('TC-E-1923: create a portfolio with keys alone and focus lands on its menu', async ({ page }) => {
    const { user, api } = await seedPfA()
    await openPf(page, user)
    await page.getByRole('button', { name: 'New portfolio' }).first().focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog', { name: 'New portfolio' })
    await expect(dialog.getByLabel('Name')).toBeFocused()
    await page.keyboard.type('Keys')
    // Name, then the Currency combobox (one tab stop); Enter opens the list, Enter picks USD and focus returns to it, Tab reaches Create.
    await page.keyboard.press('Tab')
    await expect(dialog.getByRole('combobox', { name: 'Currency' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('option', { name: 'USD', exact: true })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expect(dialog.getByRole('combobox', { name: 'Currency' })).toHaveText('USD')
    await expect(dialog.getByRole('combobox', { name: 'Currency' })).toBeFocused()
    const create = dialog.getByRole('button', { name: 'Create' })
    for (let i = 0; i < 4 && !(await create.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
    await expect(create).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(menuOf(page, 'Keys')).toBeFocused()
    await expect.poll(async () => (await api.portfolios()).map((p) => p.name)).toContain('Keys')
  })

  test('TC-E-1923: Escape closes the move dialog and returns focus to the menu button', async ({ page }) => {
    const { user } = await seedPfA()
    await openPf(page, user)
    await menuOf(page, 'Dime').focus()
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: 'Move all transactions…', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(menuOf(page, 'Dime')).toBeFocused()
  })
})
