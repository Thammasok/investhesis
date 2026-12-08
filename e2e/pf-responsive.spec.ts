import { expect, test } from '@playwright/test'
import { openPf, seedPfA } from './lib/pf.ts'

test.use({ viewport: { width: 360, height: 740 }, locale: 'en-US' })

test.describe('TC-E-1921 portfolio screens at 360 px', () => {
  test('TC-E-1921: no sideways scroll on the cards, detail, stock page and trade dialog', async ({ page }) => {
    const { user, portfolios, stocks } = await seedPfA()
    for (const path of ['/portfolios', `/portfolios/${portfolios.Dime.id}`, `/stocks/${stocks.AAPL.id}`, '/concentration?scope=portfolio:' + portfolios.Dime.id]) {
      await openPf(page, user, path)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, path).toBeLessThanOrEqual(0)
    }
    await openPf(page, user, `/stocks/${stocks.AAPL.id}`)
    await page.getByRole('button', { name: /^Add (trade|buy)$/ }).first().click()
    const box = await page.getByRole('dialog').boundingBox()
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360)
  })

  test('TC-E-1922: every screen at 360 px has no sideways scroll, the detail is stacked rows and dialogs fit', async ({ page }) => {
    const { user, portfolios } = await seedPfA()
    await openPf(page, user, `/portfolios/${portfolios.Dime.id}`)
    await expect(page.locator('ul.sm\\:hidden').first()).toBeVisible()
    await expect(page.locator('table').first()).toBeHidden()
    await openPf(page, user)
    await page.getByRole('button', { name: 'New portfolio' }).first().click()
    const box = await page.getByRole('dialog').boundingBox()
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
})
