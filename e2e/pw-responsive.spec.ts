import { expect, test } from '@playwright/test'
import { openPw, ringCard, seedPwA, tradesCard } from './lib/pw.ts'

test.use({ locale: 'en-US' })

// TC-E-2209: layouts at 360, 768 and 1280 px.
for (const [width, height] of [[360, 740], [768, 900], [1280, 900]] as const) {
  test(`TC-E-2209: the panel at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const { user, portfolios } = await seedPwA()
    await openPw(page, user, `/portfolios/${portfolios.Dime.id}`)
    await expect(tradesCard(page).getByText('53 trades')).toBeVisible()
    await expect(ringCard(page).getByRole('figure').locator('svg.recharts-surface')).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, 'the page scrolls sideways').toBeLessThanOrEqual(0)
    const ring = (await ringCard(page).getByRole('figure').boundingBox())!
    const trades = (await tradesCard(page).boundingBox())!
    const rings = (await ringCard(page).boundingBox())!
    expect(ring.width).toBeGreaterThanOrEqual(200)
    if (width >= 1024) {
      // Two columns: the ring card on the left, about two fifths of the row.
      expect(trades.x).toBeGreaterThan(rings.x + rings.width - 2)
      const share = rings.width / (rings.width + trades.width)
      expect(share).toBeGreaterThan(0.33)
      expect(share).toBeLessThan(0.47)
    } else {
      expect(trades.y).toBeGreaterThan(rings.y + rings.height - 2)
    }
    // The trades table scrolls inside its own box.
    const box = tradesCard(page).locator('[data-slot="data-table"]')
    const inner = await box.evaluate((el) => el.scrollWidth - el.clientWidth)
    if (width === 360) expect(inner).toBeGreaterThan(0)
  })
}
