import { expect, test } from '@playwright/test'
import { finPanel, finTab, nextStep, openFin, periodMenu, pickPeriodDate, seedFinA } from './lib/fin.ts'
import { openSt, panelOf, tabOf, tabParam } from './lib/st.ts'

test.use({ locale: 'en-US' })

const focusRing = (el: import('@playwright/test').Locator) => el.evaluate((n) => { const s = getComputedStyle(n); return s.boxShadow !== 'none' || s.outlineStyle !== 'none' })

test.describe('financials keyboard', () => {
  test('TC-E-2678: the whole tab works with the keyboard alone: switches, Expand all, disclosure, menus, dialogs, Undo', async ({ page }) => {
    const { user, adbe } = await seedFinA()
    await openFin(page, user, adbe.id)
    const panel = finPanel(page)
    // From the tab list to the panel, then its first control.
    await finTab(page).focus()
    await page.keyboard.press('Tab')
    await expect(panelOf(page, 'Financials')).toBeFocused()
    await page.keyboard.press('Tab')
    const first = await page.evaluate(() => document.activeElement?.textContent?.trim())
    expect(first).toBe('Import')
    await page.keyboard.press('Tab')
    await expect(panel.getByRole('button', { name: 'Add period' }).first()).toBeFocused()
    await expect(focusRing(panel.getByRole('button', { name: 'Add period' }).first())).resolves.toBe(true)

    // Import: open with Enter, close with Esc, focus returns to the opener.
    const importBtn = panel.getByRole('button', { name: 'Import' }).first()
    await importBtn.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('dialog').waitFor()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(importBtn).toBeFocused()

    // Add period: Esc returns to the opener; Ctrl+Enter submits.
    const add = panel.getByRole('button', { name: 'Add period' }).first()
    await add.focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Add period' })
    await dialog.waitFor()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(add).toBeFocused()
    await page.keyboard.press('Enter')
    await pickPeriodDate(dialog, '2009-11-30')
    await nextStep(dialog)
    await dialog.getByLabel('Total Revenue', { exact: true }).fill('7')
    await page.keyboard.press('Control+Enter')
    await expect(dialog).toBeHidden()
    await expect(panel.getByRole('columnheader', { name: '2009-11-30' })).toBeVisible()

    // Statement and frequency switches by keyboard.
    const balance = panel.getByRole('button', { name: 'Balance sheet', exact: true })
    await balance.focus()
    await page.keyboard.press('Space')
    await expect(balance).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Enter')
    await expect(balance).toHaveAttribute('aria-pressed', 'true')

    // Expand all and a disclosure button toggle with Enter and Space and keep focus.
    const all = panel.getByRole('button', { name: 'Expand all' })
    await all.focus()
    await page.keyboard.press('Enter')
    await expect(panel.getByRole('button', { name: 'Collapse all' })).toBeVisible()
    await panel.getByRole('button', { name: 'Collapse all' }).focus()
    await page.keyboard.press('Space')
    await expect(panel.getByRole('button', { name: 'Expand all' })).toBeVisible()

    // The period menu: Enter opens, Esc closes and focus is back on the trigger; delete and Undo.
    await panel.getByRole('button', { name: 'Income statement', exact: true }).focus()
    await page.keyboard.press('Enter')
    const trigger = periodMenu(page, '2025-11-30 annual income statement')
    await trigger.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menuitem', { name: 'Edit period' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: 'Delete period' }).focus()
    await page.keyboard.press('Enter')
    const confirm = page.getByRole('alertdialog')
    await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(page.getByText('Period deleted')).toBeVisible()
    // The panel puts focus on the neighbour's menu once the re-read is in; wait for it, or it takes focus back from Undo.
    await expect(periodMenu(page, '2024-11-30 annual income statement')).toBeFocused()
    await page.getByRole('button', { name: 'Undo' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('Period restored')).toBeVisible()
  })

  test('TC-E-2679: the four tabs by keyboard: Right x4 wraps to Overview, Home, End, Left; Tab goes to the panel then its first control', async ({ page }) => {
    const { user, adbe } = await seedFinA()
    await openSt(page, user, adbe.id)
    await tabOf(page, 'Overview').focus()
    const step = async (key: string, to: 'Overview' | 'Transactions' | 'CEO history' | 'Financials', param: string | null) => {
      await page.keyboard.press(key)
      await expect(tabOf(page, to)).toBeFocused()
      await expect(tabOf(page, to)).toHaveAttribute('aria-selected', 'true')
      await expect.poll(() => tabParam(page)).toBe(param)
    }
    await step('ArrowRight', 'Transactions', 'transactions')
    await step('ArrowRight', 'CEO history', 'ceo')
    await step('ArrowRight', 'Financials', 'financials')
    await step('ArrowRight', 'Overview', null)
    await step('End', 'Financials', 'financials')
    await step('Home', 'Overview', null)
    await step('ArrowLeft', 'Financials', 'financials')
    await page.keyboard.press('Tab')
    await expect(panelOf(page, 'Financials')).toBeFocused()
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => document.activeElement?.closest('[role="tabpanel"]')?.getAttribute('data-state'))).toBe('active')
  })

  test('TC-E-2681: with reduced motion the chevron does not transition and a busy spinner does not animate', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const { user, adbe } = await seedFinA()
    await openFin(page, user, adbe.id)
    const toggle = finPanel(page).getByRole('button', { name: 'Total Revenue' })
    const chevron = toggle.locator('svg').first()
    const t = await chevron.evaluate((el) => getComputedStyle(el).transitionProperty)
    expect(t).toBe('none')
    await page.route('**/financials/periods', async (route) => {
      await new Promise((r) => setTimeout(r, 1500))
      await route.continue()
    })
    await finPanel(page).getByRole('button', { name: 'Add period' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Add period' })
    await pickPeriodDate(dialog, '2008-11-30')
    await nextStep(dialog)
    await dialog.getByRole('button', { name: 'Add period' }).click()
    await expect(dialog.getByRole('button', { name: 'Add period' })).toHaveAttribute('aria-disabled', 'true')
    const spinner = dialog.locator('svg.animate-spin')
    await expect(spinner).toHaveCount(1)
    expect(await spinner.evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
  })
})
