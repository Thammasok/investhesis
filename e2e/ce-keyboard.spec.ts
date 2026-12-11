import { expect, test, type Page } from '@playwright/test'
import { addYear, cardHeading, deleteBtn, deleteConfirm, dialog, editBtn, nameBox, noteBox, rowFor, seedBare, styleBox, submitBtn, toastOf, yearBox, ZONE } from './lib/ce.ts'
import { pointerUsed, trackPointer } from './lib/hc.ts'
import { openSignedIn } from './lib/sl.ts'
import { seedCeA } from './lib/ce.ts'

test.use({ timezoneId: ZONE, locale: 'en-US' })

const focusedName = (page: Page) => page.evaluate(() => (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').trim().slice(0, 60))
async function tabTo(page: Page, match: RegExp, max = 80) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    if (match.test(await focusedName(page))) return
  }
  throw new Error(`Tab never reached ${match}; at ${await focusedName(page)}`)
}

test.describe('keyboard only', () => {
  test('TC-E-2483: add, edit, delete with Undo, filter and group by work without a pointer, with focus where the UX says', async ({ page }) => {
    test.setTimeout(180_000)
    const seed = await seedBare('e2e-ce-key')
    await trackPointer(page)
    await openSignedIn(page, seed.user, `/stocks/${seed.stocks['NVDA']!.id}?tab=ceo`)
    await expect(cardHeading(page)).toBeVisible()
    await cardHeading(page).focus()

    // Add: Tab to the button, Enter; Year -> CEO name -> Style (arrows, Enter) -> Note -> Cancel -> Save order.
    await tabTo(page, /^Add year$/)
    await page.keyboard.press('Enter')
    await expect(dialog(page)).toBeVisible()
    await expect(yearBox(page)).toBeFocused()
    await yearBox(page).fill('2022') // select-all differs by platform, so fill replaces the preset year
    await page.keyboard.press('Tab')
    await expect(nameBox(page)).toBeFocused()
    await page.keyboard.type('Keyboard Boss')
    await page.keyboard.press('Tab')
    await expect(styleBox(page)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('listbox')).toBeVisible()
    const lit = page.locator('[role="option"][data-highlighted]')
    await expect(lit).toContainText('Founder-led') // the open list highlights the current value before keys count
    await page.keyboard.press('ArrowDown')
    await expect(lit).toContainText('Professional manager')
    await page.keyboard.press('ArrowDown')
    await expect(lit).toContainText('Turnaround')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expect(styleBox(page)).toContainText('Turnaround')
    await expect(styleBox(page)).toBeFocused() // focus returns to the trigger once the list has unmounted
    await page.keyboard.press('Tab')
    await expect(noteBox(page)).toBeFocused()
    await page.keyboard.type('Typed by keyboard')
    await page.keyboard.press('Tab')
    await expect(dialog(page).getByRole('button', { name: 'Cancel' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(submitBtn(page)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(dialog(page)).toHaveCount(0)
    await expect(rowFor(page, 2022)).toContainText('Keyboard Boss')
    await expect(editBtn(page, 2022)).toBeFocused()

    // Esc closes and focus returns to the opener.
    await page.keyboard.press('Enter')
    await expect(dialog(page)).toBeVisible()
    await expect(nameBox(page)).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    await expect(editBtn(page, 2022)).toBeFocused()

    // Edit with Ctrl+Enter.
    await page.keyboard.press('Enter')
    await expect(nameBox(page)).toBeFocused()
    await page.keyboard.type(' II')
    await page.keyboard.press('Control+Enter')
    await expect(dialog(page)).toHaveCount(0)
    await expect(rowFor(page, 2022)).toContainText('Keyboard Boss II')
    await expect(editBtn(page, 2022)).toBeFocused()

    // A second year, so a delete has a neighbour.
    await addYear(page).focus()
    await page.keyboard.press('Enter')
    await yearBox(page).fill('2020')
    await page.keyboard.press('Tab')
    await page.keyboard.type('Older Boss')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(page.locator('[role="option"][data-highlighted]')).toBeVisible()
    await page.keyboard.press('Enter') // the first style
    await expect(styleBox(page)).toBeFocused()
    await page.keyboard.press('Control+Enter')
    await expect(dialog(page)).toHaveCount(0)
    await expect(rowFor(page, 2020)).toBeVisible()

    // Delete the newer one: Cancel first, then confirm; focus goes to the neighbour; Undo from the toast.
    await deleteBtn(page, 2022).focus()
    await page.keyboard.press('Enter')
    await expect(deleteConfirm(page)).toBeVisible()
    await expect(deleteConfirm(page).getByRole('button', { name: 'Cancel' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(deleteConfirm(page)).toHaveCount(0)
    await expect(deleteBtn(page, 2022)).toBeFocused()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await expect(deleteConfirm(page).getByRole('button', { name: 'Delete', exact: true })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(rowFor(page, 2022)).toHaveCount(0)
    await expect(editBtn(page, 2020)).toBeFocused()
    const undo = toastOf(page, 'Entry deleted').getByRole('button', { name: 'Undo' })
    await undo.focus()
    await expect(undo).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(rowFor(page, 2022)).toBeVisible()

    expect(await pointerUsed(page)).toBe(false)
  })

  test('TC-E-2483: the CEO style filter and Group by work from the keyboard', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedCeA()
    await trackPointer(page)
    await openSignedIn(page, seed.user, '/stocks')
    await expect(page.locator('table tbody tr').first()).toBeVisible()
    await page.getByRole('button', { name: /^Filters/ }).focus()
    await page.keyboard.press('Enter')
    const sheet = page.getByRole('dialog', { name: 'Filters' })
    await expect(sheet).toBeVisible()
    const trigger = sheet.getByRole('button', { name: /^CEO style/ })
    await trigger.focus()
    await page.keyboard.press('Enter')
    const box = sheet.getByRole('checkbox', { name: /^Turnaround, / })
    await box.focus()
    await page.keyboard.press('Space')
    await expect(box).toBeChecked()
    await expect(page).toHaveURL(/ceoStyle=turnaround/)
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Filters/ })).toBeFocused()
    await expect(page.locator('table tbody tr')).toHaveCount(1)

    await page.goto('/concentration')
    const lens = page.getByRole('combobox', { name: 'Group by' })
    await expect(lens).toBeVisible()
    await lens.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('option', { name: 'CEO style' }).focus()
    await page.keyboard.press('Enter')
    await expect(lens).toContainText('CEO style')
    await expect(page).toHaveURL(/lens=ceoStyle/)
    expect(await pointerUsed(page)).toBe(false)
  })
})
