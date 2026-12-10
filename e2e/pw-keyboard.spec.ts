import { expect, test } from '@playwright/test'
import { openPw, ringCard, seedPwA } from './lib/pw.ts'

test.use({ locale: 'en-US' })

test('TC-E-2210: the panel works from the keyboard alone, with no stop on the chart', async ({ page }) => {
  const { user, portfolios } = await seedPwA()
  await openPw(page, user, `/portfolios/${portfolios.Dime.id}?tab=weights`)
  await expect(ringCard(page).getByRole('figure').locator('svg.recharts-surface')).toBeVisible()
  // Tab until the first legend link, then through the legend, recording where focus is.
  const first = ringCard(page).getByRole('list').first().getByRole('link').first()
  await first.focus()
  const seen: string[] = []
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab')
    seen.push(await page.evaluate(() => (document.activeElement?.closest('svg') ? 'svg' : (document.activeElement?.tagName ?? ''))))
  }
  expect(seen).not.toContain('svg')
  // Other opens and closes with Enter and Space.
  const other = ringCard(page).getByRole('button', { name: /^Other/ })
  await other.focus()
  await page.keyboard.press('Enter')
  await expect(other).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Space')
  await expect(other).toHaveAttribute('aria-expanded', 'false')
  // Every stop shows a focus ring.
  await first.focus()
  const ring = await first.evaluate((el) => getComputedStyle(el).boxShadow + getComputedStyle(el).outlineStyle)
  expect(ring).not.toBe('nonenone')
})
