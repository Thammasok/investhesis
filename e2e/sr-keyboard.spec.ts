import { expect, test, type Page } from '@playwright/test'
import { pointerUsed, trackPointer } from './lib/hc.ts'
import { openSignedIn } from './lib/sl.ts'
import { addRelation, dialogOf, entry, menuBtn, pasteButton, relationsHeading, relSwitch, seedBare, seedChainRel, seedSrA, section, toastOf, ZONE } from './lib/sr.ts'

test.use({ timezoneId: ZONE, locale: 'en-US' })

const focusedName = (page: Page) => page.evaluate(() => (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').trim().slice(0, 60))

async function tabTo(page: Page, match: RegExp, max = 60) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    if (match.test(await focusedName(page))) return
  }
  throw new Error(`Tab never reached ${match}; at ${await focusedName(page)}`)
}

test.describe('keyboard only', () => {
  test('TC-E-1521: add, edit, delete, undo and paste work without a pointer, with focus where the UX says', async ({ page }) => {
    test.setTimeout(180_000)
    const seed = await seedSrA()
    await trackPointer(page)
    await openSignedIn(page, seed.user, `/stocks/${seed.stocks['NVDA']!.id}`)
    await expect(relationsHeading(page)).toBeVisible()
    await relationsHeading(page).focus()

    // Add a competitor: Tab to the button, Enter, choose the kind with the arrow keys, pick the party with the keyboard.
    await tabTo(page, /^Add relation$/)
    await page.keyboard.press('Enter')
    const d = dialogOf(page)
    await expect(d.getByRole('heading', { name: 'Add relation' })).toBeVisible()
    await expect(d.getByRole('radio').first()).toBeFocused()
    // Radix checks a radio a moment after focus arrives; wait for focus, then confirm with Space.
    await page.keyboard.press('ArrowDown')
    await expect(d.getByRole('radio', { name: /^Customer/ })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(d.getByRole('radio', { name: /^Competitor/ })).toBeFocused()
    await page.keyboard.press('Space')
    await expect(d.getByRole('radio', { name: /^Competitor/ })).toBeChecked()
    await page.keyboard.press('Tab')
    await expect(d.getByRole('combobox', { name: 'Company' })).toBeFocused()
    await page.keyboard.press('Enter')
    await page.keyboard.type('AMZN')
    await expect(page.getByRole('option', { name: /AMZN/ }).first()).toBeVisible()
    for (let i = 0; i < 4 && !(await page.getByRole('option', { name: /AMZN Inc/ }).first().getAttribute('aria-selected').then((v) => v === 'true')); i++) await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(d.getByRole('combobox', { name: 'Company' })).toContainText('AMZN Inc')
    await d.getByRole('button', { name: 'Add', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(toastOf(page, /Added AMZN Inc\. as a competitor/)).toBeVisible()
    await expect(menuBtn(page, 'AMZN Inc.', 'competitor')).toBeFocused()

    // Edit through the menu, with Enter.
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menu')).toBeVisible()
    await page.getByRole('menuitem', { name: 'Edit relation' }).focus()
    await page.keyboard.press('Enter')
    await expect(d).toBeVisible()
    await d.getByLabel('Note (optional)').focus()
    await page.keyboard.type('by keyboard')
    await d.getByRole('button', { name: 'Save', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(toastOf(page, 'Relation updated')).toBeVisible()
    await expect(entry(page, 'AMZN Inc.')).toContainText('by keyboard')
    await expect(menuBtn(page, 'AMZN Inc.', 'competitor')).toBeFocused()

    // Delete, then Undo from the toast.
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: 'Delete relation' }).focus()
    await page.keyboard.press('Enter')
    await expect(entry(page, 'AMZN Inc.')).toHaveCount(0)
    const undo = toastOf(page, /Removed AMZN Inc\./).getByRole('button', { name: 'Undo' })
    await undo.focus()
    await page.keyboard.press('Enter')
    await expect(toastOf(page, 'Relation restored')).toBeVisible()
    await expect(entry(page, 'AMZN Inc.')).toContainText('by keyboard')

    // Watch point: Move up from its menu.
    await page.getByRole('button', { name: 'Actions for watch point 2', exact: true }).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: 'Move up' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('Moved to position 1 of 4')).toBeAttached()
    await expect(page.getByRole('button', { name: 'Actions for watch point 1', exact: true })).toBeFocused()

    // Paste: preview and save with the keyboard; focus ends on the heading.
    await pasteButton(page).focus()
    await page.keyboard.press('Enter')
    await d.getByLabel('JSON').focus()
    await page.keyboard.insertText(JSON.stringify({ customers: [{ name: 'Keyboard Co' }] }))
    await d.getByRole('button', { name: 'Preview' }).focus()
    await page.keyboard.press('Enter')
    const save = d.getByRole('button', { name: /^Save 1 relation/ })
    await expect(save).toBeVisible()
    await save.focus()
    await page.keyboard.press('Enter')
    await expect(toastOf(page, /relations added/)).toBeVisible()
    await expect(relationsHeading(page)).toBeFocused()

    expect(await pointerUsed(page)).toBe(false)
  })

  test('TC-E-1521b: the Show relations switch works with Space on /chains', async ({ page }) => {
    const seed = await seedChainRel()
    await trackPointer(page)
    await openSignedIn(page, seed.user, '/chains?view=graph')
    await relSwitch(page).focus()
    await page.keyboard.press('Space')
    await expect(relSwitch(page)).toHaveAttribute('aria-checked', 'true')
    await expect(page).toHaveURL(/rel=1/)
    expect(await pointerUsed(page)).toBe(false)
  })

  test('TC-E-1522: dialogs start focus on the right control, trap Tab and give focus back', async ({ page }) => {
    test.setTimeout(180_000)
    const seed = await seedSrA()
    await openSignedIn(page, seed.user, `/stocks/${seed.stocks['NVDA']!.id}`)
    await expect(relationsHeading(page)).toBeVisible()

    const stays = async (label: string) => {
      const inside = async () => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"], [role="alertdialog"]'))
      for (let i = 0; i < 14; i++) {
        await page.keyboard.press('Tab')
        expect(await inside(), `${label}: Tab ${i} stayed in the dialog`).toBe(true)
      }
    }

    // Add dialog: first radio; Esc returns to the opener.
    await addRelation(page).click()
    await expect(dialogOf(page).getByRole('radio').first()).toBeFocused()
    await stays('add')
    await page.keyboard.press('Escape')
    await expect(dialogOf(page)).toHaveCount(0)
    await expect(addRelation(page)).toBeFocused()

    // A combobox closes before its dialog.
    await addRelation(page).click()
    await dialogOf(page).getByRole('combobox', { name: 'Company' }).click()
    await expect(page.getByRole('option').first()).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('option')).toHaveCount(0)
    await expect(dialogOf(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialogOf(page)).toHaveCount(0)

    // Add supplier of TSMC: starts on the company combobox.
    await menuBtn(page, 'TSMC', 'supplier').click()
    await page.getByRole('menuitem', { name: 'Add supplier of TSMC' }).click()
    await expect(dialogOf(page).getByRole('combobox', { name: 'Company' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialogOf(page)).toHaveCount(0)

    // Edit relation: the first field.
    await menuBtn(page, 'TSMC', 'supplier').click()
    await page.getByRole('menuitem', { name: 'Edit relation' }).click()
    await expect(dialogOf(page)).toBeVisible()
    await expect(dialogOf(page).locator(':focus')).toHaveCount(1)
    await stays('edit')
    await dialogOf(page).getByRole('button', { name: 'Cancel' }).click()
    await expect(dialogOf(page)).toHaveCount(0)

    // Link alert dialog: Cancel has focus.
    await menuBtn(page, 'TSMC', 'supplier').click()
    await page.getByRole('menuitem', { name: 'Link to saved stock…' }).click()
    await expect(page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' })).toBeFocused()
    await stays('link')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('alertdialog')).toHaveCount(0)

    // Paste and watch dialogs close with the × and return focus.
    await pasteButton(page).click()
    await expect(dialogOf(page)).toBeVisible()
    await stays('paste')
    await dialogOf(page).getByRole('button', { name: 'Close' }).click()
    await expect(dialogOf(page)).toHaveCount(0)
    await expect(pasteButton(page)).toBeFocused()
    await section(page).getByRole('button', { name: 'Add point' }).click()
    await expect(dialogOf(page).getByLabel('What to watch')).toBeFocused()
    await stays('watch')
    await page.keyboard.press('Escape')
    await expect(section(page).getByRole('button', { name: 'Add point' })).toBeFocused()
  })

  test('TC-E-1522b: an empty stock page offers Add relation first', async ({ page }) => {
    const seed = await seedBare('e2e-sr-kb')
    await openSignedIn(page, seed.user, `/stocks/${seed.stocks['NVDA']!.id}`)
    await expect(section(page).getByRole('button', { name: 'Add relation', exact: true })).toBeVisible()
  })
})
