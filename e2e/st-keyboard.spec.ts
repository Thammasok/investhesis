import { expect, test } from '@playwright/test'
import { openSt, panelOf, seedStA, tabOf, tabParam } from './lib/st.ts'

test.use({ locale: 'en-US' })

test('TC-E-2733: arrows, Home and End move between the tabs; Tab goes to the panel, then its first control', async ({ page }) => {
  const { user, adbe } = await seedStA()
  await openSt(page, user, adbe.id)
  await tabOf(page, 'Overview').focus()
  await page.keyboard.press('ArrowRight')
  await expect(tabOf(page, 'Transactions')).toBeFocused()
  await expect(tabOf(page, 'Transactions')).toHaveAttribute('aria-selected', 'true')
  await expect.poll(() => tabParam(page)).toBe('transactions')
  await page.keyboard.press('End')
  await expect(tabOf(page, 'CEO history')).toBeFocused()
  await page.keyboard.press('Home')
  await expect(tabOf(page, 'Overview')).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(tabOf(page, 'CEO history')).toBeFocused()
  await page.keyboard.press('Home')
  await page.keyboard.press('Tab')
  await expect(panelOf(page, 'Overview')).toBeFocused()
  await page.keyboard.press('Tab')
  // The first control is inside the shown panel.
  const first = await page.evaluate(() => document.activeElement?.closest('[role="tabpanel"]')?.getAttribute('data-state') ?? null)
  expect(first).toBe('active')
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(tabOf(page, 'Overview')).toBeFocused()
  const ring = await tabOf(page, 'Overview').evaluate((el) => getComputedStyle(el).boxShadow + getComputedStyle(el).outlineStyle)
  expect(ring).not.toBe('nonenone')
})

test('TC-E-2734: focus stays on the tab after a click and Tab never lands in a hidden panel', async ({ page }) => {
  const { user, adbe } = await seedStA()
  await openSt(page, user, adbe.id)
  await tabOf(page, 'CEO history').click()
  await expect(tabOf(page, 'CEO history')).toHaveAttribute('aria-selected', 'true')
  await expect(tabOf(page, 'CEO history')).toBeFocused()
  await page.keyboard.press('Tab')
  const where = await page.evaluate(() => {
    const el = document.activeElement
    return { panel: el?.closest('[role="tabpanel"]')?.getAttribute('data-state') ?? null, id: el?.getAttribute('role') ?? el?.tagName }
  })
  expect(where.panel).toBe('active')
})
