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
    // Name, Description, then the Currency group (its first radio takes focus); Space picks it, Tab reaches Create (Enter on a radio does not submit).
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(dialog.getByRole('radio', { name: 'USD' })).toBeFocused()
    await page.keyboard.press('Space')
    await expect(dialog.getByRole('radio', { name: 'USD' })).toBeChecked()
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
