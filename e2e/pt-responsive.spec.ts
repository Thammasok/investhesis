import { expect, test } from '@playwright/test'
import { openPw, seedPwA, stocksTab, weightsTab } from './lib/pt.ts'

test.use({ locale: 'en-US' })

// TC-E-2304: both tabs at 360, 768 and 1280 px: no sideways scroll, the tabs are reachable and at least 24 px high.
for (const [width, height] of [[360, 740], [768, 900], [1280, 900]] as const) {
  test(`TC-E-2304: the tabs at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const { user, portfolios } = await seedPwA()
    await openPw(page, user, `/portfolios/${portfolios.Dime.id}`)
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(await overflow(), 'Stocks scrolls sideways').toBeLessThanOrEqual(0)
    for (const tab of [stocksTab(page), weightsTab(page)]) {
      const box = (await tab.boundingBox())!
      expect(box.height).toBeGreaterThanOrEqual(24)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
    }
    await weightsTab(page).click()
    await expect(page.getByTestId('ring-centre')).toBeVisible()
    expect(await overflow(), 'Weights scrolls sideways').toBeLessThanOrEqual(0)
  })
}
