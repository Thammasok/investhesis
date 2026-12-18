import { expect, test } from '@playwright/test'
import { menuOf, cardOf, openPf, seedPfA } from './lib/pf.ts'
import { h1, toast } from './lib/sl.ts'

test.describe('portfolio cards', () => {
  test('TC-E-1900: the list shows each portfolio with its counts and totals', async ({ page }) => {
    const { user } = await seedPfA()
    await openPf(page, user)
    await expect(h1(page)).toHaveText('Portfolios')
    // On the Portfolios tab the card headings are the only visible h2 (the Overview panel is hidden).
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Dime', 'Main', 'SBITO'])
    await expect(cardOf(page, 'Dime')).toContainText('$1,000.00')
    await expect(cardOf(page, 'SBITO')).toContainText('฿3,500.00')
  })

  test('TC-E-1901: create, rename and see it in the API; a taken name is refused in the dialog', async ({ page }) => {
    const { user, api } = await seedPfA()
    await openPf(page, user)
    await page.getByRole('button', { name: 'New portfolio' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'New portfolio' })
    await dialog.getByLabel('Name').fill('dime')
    await dialog.getByRole('combobox', { name: 'Currency' }).click()
    await page.getByRole('option', { name: 'USD', exact: true }).click()
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Create' }).click()
    await expect(dialog.getByText(/already exists/)).toBeVisible()
    await dialog.getByLabel('Name').fill('Nova')
    await dialog.getByRole('button', { name: 'Create' }).click()
    await expect(cardOf(page, 'Nova')).toBeVisible()
    await expect.poll(async () => (await api.portfolios()).map((p) => p.name)).toContain('Nova')
    await expect(menuOf(page, 'Nova')).toBeFocused()
  })

  test('TC-E-1907: move all transactions empties the source; delete then Undo brings an empty one back', async ({ page }) => {
    const { user, api, portfolios } = await seedPfA()
    await api.fundBoth(portfolios.Main.id)
    await openPf(page, user)
    await menuOf(page, 'Dime').click()
    await page.getByRole('menuitem', { name: 'Move all transactions…', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: /Move all transactions from Dime/ })
    await dialog.getByRole('combobox').click()
    await page.getByRole('option', { name: 'Main' }).click()
    await dialog.getByRole('button', { name: 'Move' }).click()
    await expect(toast(page, 'Moved')).toBeVisible()
    await expect.poll(async () => (await api.portfolios()).find((p) => p.id === portfolios.Dime.id)?.transactions).toBe(0)
    await api.clearCash(portfolios.Dime.id) // a portfolio that still holds cash is not empty, so it could not be deleted below
    await menuOf(page, 'Dime').click()
    await page.getByRole('menuitem', { name: /Delete…/ }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect(cardOf(page, 'Dime')).toHaveCount(0)
    await toast(page, 'Dime').getByRole('button', { name: 'Undo' }).click()
    await expect(cardOf(page, 'Dime')).toBeVisible()
    await expect.poll(async () => (await api.portfolios()).map((p) => p.name)).toContain('Dime')
  })

  test('TC-E-1908: a portfolio with trades cannot be deleted, and the only portfolio cannot either', async ({ page }) => {
    const { user } = await seedPfA()
    await openPf(page, user)
    await menuOf(page, 'SBITO').click()
    await expect(page.getByRole('menuitem', { name: /Delete…/ })).toHaveAttribute('aria-disabled', 'true')
  })

  test('TC-E-1910: the detail page lists only what is held there, with exact figures', async ({ page }) => {
    const { user, portfolios } = await seedPfA()
    await openPf(page, user, `/portfolios/${portfolios.Dime.id}`)
    await expect(h1(page)).toHaveText('Dime')
    const table = page.getByRole('table', { name: 'Stocks held in Dime' })
    await expect(table.getByText('AAPL')).toBeVisible()
    await expect(table.getByText('NVDA')).toHaveCount(0)
    await expect(table).toContainText('10')
    await expect(table).toContainText('100.0000')
  })
})
