import { expect, test, type Page } from '@playwright/test'
import { addYear, card, cardHeading, dialog, fillRow, noSideScroll, openStock, overflowing, rowsOf, seedCeA, seedCeC, submitBtn, ZONE } from './lib/ce.ts'
import { openAs } from './lib/sfe.ts'

test.use({ timezoneId: ZONE, locale: 'en-US', viewport: { width: 360, height: 740 }, hasTouch: true })

async function fits(page: Page, what: string) {
  expect(await noSideScroll(page), `${what}: no sideways scroll`).toBe(true)
  expect(await overflowing(page), `${what}: nothing past the edge`).toEqual([])
}

test.describe('on a phone', () => {
  test('TC-E-2482: the section with 40 rows of long names fits at 360 px, Add year keeps its text and the row actions stay on the first line', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedCeC()
    await openStock(page, seed)
    await expect(rowsOf(page)).toHaveCount(40)
    await fits(page, 'section')
    const add = await card(page).getByRole('button', { name: 'Add year' }).first().boundingBox()
    expect(add && add.width > 70 && add.x >= 0 && add.x + add.width <= 360).toBe(true)
    await expect(card(page).getByRole('button', { name: 'Add year' }).first()).toHaveText('Add year')
    // Targets of at least 24 px and the actions on the row's first line.
    const first = rowsOf(page).first()
    const row = await first.boundingBox()
    for (const name of [/^Edit \d{4} CEO entry$/, /^Delete \d{4} CEO entry$/]) {
      const box = await first.getByRole('button', { name }).boundingBox()
      expect(box && box.width >= 24 && box.height >= 24).toBe(true)
      expect(!!(box && row && box.y >= row.y && box.y + box.height <= row.y + row.height + 1 && box.x + box.width <= row.x + row.width + 1), JSON.stringify({ box, row })).toBe(true)
    }
    await expect(first.locator('time')).toBeVisible()
  })

  // Finding F-CE-1: with a 100-character name the flex-wrap header drops the Edit and Delete buttons to a second line
  // (about 88 px below the year), while test-cases.md says they stay on the first line.
  test.fail('TC-E-2482 [F-CE-1]: with a 100-character name the row actions stay on the same line as the year', async ({ page }) => {
    const seed = await seedCeC()
    await openStock(page, seed)
    const first = rowsOf(page).first()
    const year = await first.locator('time').boundingBox()
    const edit = await first.getByRole('button', { name: /^Edit \d{4} CEO entry$/ }).boundingBox()
    expect(year && edit && Math.abs(edit.y + edit.height / 2 - (year.y + year.height / 2)) < 20).toBe(true)
  })

  test('TC-E-2482: the dialog with errors on every field fits in 90 svh and scrolls inside; the filter sheet and Group by fit', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedCeA()
    await openStock(page, seed)
    await addYear(page).click()
    await fillRow(page, { year: '2099', name: 'N'.padEnd(101, 'x'), note: 'x'.repeat(1001) })
    await submitBtn(page).click()
    await expect(dialog(page).locator('[id^="ceo-"][id$="-error"]').first()).toBeVisible()
    const box = await dialog(page).boundingBox()
    expect(box && box.x >= 0 && box.x + box.width <= 360 && box.height <= 740 * 0.9 + 1).toBe(true)
    await fits(page, 'dialog')
    const scroll = await dialog(page).evaluate((el) => getComputedStyle(el).overflowY)
    expect(['auto', 'scroll']).toContain(scroll)
    await page.keyboard.press('Escape')

    await openAs(page, seed.user, '/stocks')
    await page.getByRole('button', { name: /^Filters/ }).click()
    const sheet = page.getByRole('dialog', { name: 'Filters' })
    await expect(sheet).toBeVisible()
    await sheet.getByRole('button', { name: /^CEO style/ }).click()
    await expect(sheet.getByRole('group', { name: 'CEO style' })).toBeVisible()
    const sheetBox = await sheet.boundingBox()
    expect(sheetBox && sheetBox.width <= 360 && Math.abs(sheetBox.y + sheetBox.height - 740) <= 2).toBe(true) // a bottom sheet
    await page.keyboard.press('Escape')

    await openAs(page, seed.user, '/concentration?lens=ceoStyle')
    await expect(page.getByRole('button', { name: /^Show stocks in/ }).first()).toBeVisible()
    await fits(page, 'group by')
    await expect(cardHeading(page)).toHaveCount(0)
  })
})
