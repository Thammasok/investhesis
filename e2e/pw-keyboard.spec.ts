import { expect, test } from '@playwright/test'
import { openPw, ringCard, seedPwA, tradesCard } from './lib/pw.ts'

test.use({ locale: 'en-US' })

test('TC-E-2210: the panel works from the keyboard alone, with no stop on the chart', async ({ page }) => {
  const { user, portfolios } = await seedPwA()
  await openPw(page, user, `/portfolios/${portfolios.Dime.id}`)
  await expect(tradesCard(page).getByText('53 trades')).toBeVisible()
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
  // A sort button works with the keyboard and keeps its focus; a page button moves on.
  const sort = tradesCard(page).getByRole('button', { name: 'Sort by Stock' })
  await sort.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => new URL(page.url()).searchParams.get('tsort')).toBe('stock')
  await expect(sort).toBeFocused()
  const next = tradesCard(page).getByRole('button', { name: 'Next page' })
  await next.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => new URL(page.url()).searchParams.get('tpage')).toBe('2')
  // Every stop shows a focus ring.
  await first.focus()
  const ring = await first.evaluate((el) => getComputedStyle(el).boxShadow + getComputedStyle(el).outlineStyle)
  expect(ring).not.toBe('nonenone')
})
