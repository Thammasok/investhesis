import { expect, test } from '@playwright/test'
import { openPw, ringCard, seedPwA } from './lib/pw.ts'

test.use({ locale: 'en-US' })

// TC-E-2209: layouts at 360, 768 and 1280 px.
for (const [width, height] of [[360, 740], [768, 900], [1280, 900]] as const) {
  test(`TC-E-2209: the panel at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const { user, portfolios } = await seedPwA()
    await openPw(page, user, `/portfolios/${portfolios.Dime.id}?tab=weights`)
    await expect(ringCard(page).getByRole('figure').locator('svg.recharts-surface')).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, 'the page scrolls sideways').toBeLessThanOrEqual(0)
    const ring = (await ringCard(page).getByRole('figure').boundingBox())!
    const rings = (await ringCard(page).boundingBox())!
    expect(ring.width).toBeGreaterThanOrEqual(200)
    expect(rings.x + rings.width).toBeLessThanOrEqual(width + 1)
  })
}
