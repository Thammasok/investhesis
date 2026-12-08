import { expect, test } from '@playwright/test'
import { apiAs, newUser } from './lib/sl.ts'
import { seedPfA } from './lib/pf.ts'

test.describe('portfolio privacy', () => {
  test('TC-E-1916: another investor cannot read, change, move, delete or trade into a portfolio', async () => {
    const { portfolios, stocks } = await seedPfA()
    const other = await apiAs(await newUser('e2e-pf-other'))
    const mine = (await other.addPortfolio({ name: 'Theirs' })).body
    expect((await other.portfolios()).map((p) => p.name)).toEqual(['Theirs'])
    expect((await other.patchPortfolio(portfolios.Dime.id, { name: 'X' })).status).toBe(404)
    expect((await other.deletePortfolio(portfolios.SBITO.id)).status).toBe(404)
    expect((await other.movePortfolio(portfolios.Dime.id, mine.id)).status).toBe(404)
    expect((await other.addTransaction(stocks.AAPL.id, { type: 'buy', date: '2026-01-01', shares: '1', price: '1', portfolioId: portfolios.Dime.id })).status).toBe(404)
  })

  test('TC-E-1917: names and descriptions reach the page as text and no URL carries them', async ({ page }) => {
    const { user, api } = await seedPfA()
    await api.addPortfolio({ name: '<img src=x onerror=alert(1)>', description: '**bold** <b>x</b>' })
    const urls: string[] = []
    page.on('request', (r) => urls.push(r.url()))
    await page.goto('/')
    const { openPf } = await import('./lib/pf.ts')
    await openPf(page, user)
    await expect(page.getByRole('heading', { level: 2, name: '<img src=x onerror=alert(1)>' })).toBeVisible()
    await expect(page.locator('main img[src="x"]')).toHaveCount(0)
    expect(urls.filter((u) => u.includes('onerror') || u.includes('bold'))).toEqual([])
  })
})
