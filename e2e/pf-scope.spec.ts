import { expect, test } from '@playwright/test'
import { openPf, seedPfA } from './lib/pf.ts'
import { h1 } from './lib/sl.ts'

test.describe('portfolio scope and filter', () => {
  test('TC-E-1912: picking a portfolio on /concentration writes the address and sends no request', async ({ page }) => {
    const { user } = await seedPfA()
    await openPf(page, user, '/concentration')
    const requests: string[] = []
    page.on('request', (r) => requests.push(`${r.method()} ${new URL(r.url()).pathname}`))
    await page.getByRole('combobox', { name: 'Scope' }).click()
    await page.getByRole('option', { name: /^Dime/ }).click()
    await expect(page).toHaveURL(/scope=portfolio(%3A|:)/)
    await expect(page.getByRole('combobox', { name: 'Scope' })).toContainText('Dime')
    expect(requests.filter((r) => r.startsWith('GET '))).toEqual([])
  })

  test('TC-E-1913: an unknown portfolio scope falls back to all stocks and leaves the address alone', async ({ page }) => {
    const { user } = await seedPfA()
    await openPf(page, user, '/concentration?scope=portfolio:gone')
    await expect(h1(page)).toHaveText('Concentration')
    await expect(page.getByRole('combobox', { name: 'Scope' })).toContainText('All stocks')
    await expect(page).toHaveURL(/scope=portfolio(%3A|:)gone/)
  })

  test('TC-E-1914: the Portfolio filter narrows /stocks and the address keeps it', async ({ page }) => {
    const { user, portfolios } = await seedPfA()
    await openPf(page, user, `/stocks?portfolio=${portfolios.SBITO.id}`)
    const table = page.getByRole('table')
    const link = (t: string) => table.getByRole('link', { name: t, exact: true })
    await expect(link('PTT')).toBeVisible()
    await expect(link('AAPL')).toBeVisible()
    await expect(link('NVDA')).toHaveCount(0)
    await page.reload()
    await expect(link('PTT')).toBeVisible()
    await expect(link('NVDA')).toHaveCount(0)
  })
})
