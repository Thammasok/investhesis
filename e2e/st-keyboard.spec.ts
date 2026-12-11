import { expect, test } from '@playwright/test'
import { openSt, panelOf, seedStA, tabOf, tabParam, type StTab } from './lib/st.ts'

test.use({ locale: 'en-US' })

test('TC-E-2733: arrows, Home and End move between the tabs; Tab goes to the panel, then its first control', async ({ page }) => {
  const { user, adbe } = await seedStA()
  await openSt(page, user, adbe.id)
  await tabOf(page, 'Overview').focus()
  // Each key waits for its own switch to land (selection and address). Two writes sent within a few milliseconds can
  // finish out of order (finding F-ST-1, test-report.md); a person does not press that fast.
  const press = async (key: string, to: StTab, param: string | null) => {
    await page.keyboard.press(key)
    await expect(tabOf(page, to)).toBeFocused()
    await expect(tabOf(page, to)).toHaveAttribute('aria-selected', 'true')
    await expect.poll(() => tabParam(page)).toBe(param)
  }
  await press('ArrowRight', 'Transactions', 'transactions')
  await press('End', 'Financials', 'financials')
  await press('Home', 'Overview', null)
  await press('ArrowLeft', 'Financials', 'financials')
  await press('ArrowLeft', 'CEO history', 'ceo')
  await press('Home', 'Overview', null)
  await expect(panelOf(page, 'Overview')).toHaveAttribute('data-state', 'active')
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

test('TC-E-2746: keys pressed back to back end on the last tab with the address in step (F-ST-1)', async ({ page }) => {
  const { user, adbe } = await seedStA()
  await openSt(page, user, adbe.id)
  await tabOf(page, 'Overview').focus()
  for (const key of ['ArrowRight', 'End', 'Home', 'ArrowLeft', 'Home']) await page.keyboard.press(key)
  await expect(tabOf(page, 'Overview')).toBeFocused()
  await expect(tabOf(page, 'Overview')).toHaveAttribute('aria-selected', 'true')
  await expect.poll(() => tabParam(page)).toBeNull()
  await expect(panelOf(page, 'Overview')).toHaveAttribute('data-state', 'active')
  await page.reload()
  await expect(tabOf(page, 'Overview')).toHaveAttribute('aria-selected', 'true')
})
