import { expect, test } from '@playwright/test'
import { cashTab, holdings, openPw, seedPwA, stocksTab, weightsTab } from './lib/pt.ts'

test.use({ locale: 'en-US' })

test('TC-E-2302: the tabs work from the keyboard alone and focus stays on the tab', async ({ page }) => {
  const { user, portfolios } = await seedPwA()
  await openPw(page, user, `/portfolios/${portfolios.Dime.id}`)
  await stocksTab(page).focus()
  await page.keyboard.press('ArrowRight')
  await expect(weightsTab(page)).toBeFocused()
  await expect(weightsTab(page)).toHaveAttribute('aria-selected', 'true')
  await expect.poll(() => new URL(page.url()).searchParams.get('tab')).toBe('weights')
  await page.keyboard.press('Home')
  await expect(stocksTab(page)).toBeFocused()
  await expect(stocksTab(page)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('End')
  await expect(cashTab(page)).toBeFocused()
  await expect(cashTab(page)).toHaveAttribute('aria-selected', 'true')
  // Tab leaves the tablist into the panel's first control; Shift+Tab comes back to the selected tab.
  await page.keyboard.press('Tab')
  await expect(cashTab(page)).not.toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(cashTab(page)).toBeFocused()
  await page.keyboard.press('Home')
  await expect(holdings(page)).toBeVisible()
  // The focus ring shows.
  const ring = await stocksTab(page).evaluate((el) => getComputedStyle(el).boxShadow + getComputedStyle(el).outlineStyle)
  expect(ring).not.toBe('nonenone')
})
