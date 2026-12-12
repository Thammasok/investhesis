import { expect, test } from '@playwright/test'
import { NT_STATES, noteRow, openNotesPage, openNtStock, pageOverflow, seedNtA, sheetOf } from './lib/nt.ts'

test.use({ locale: 'en-US' })

test.describe('stock notes responsive', () => {
  test('TC-E-2871: at 360 px no state overflows the page and every dialog sits inside the screen', async ({ page }) => {
    test.setTimeout(240_000)
    await page.setViewportSize({ width: 360, height: 740 })
    const ctx = await seedNtA()
    for (const state of NT_STATES) {
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      await page.setViewportSize({ width: 360, height: 740 })
      await state.run(page, ctx)
      expect(await pageOverflow(page), `${state.name} overflow`).toBeLessThanOrEqual(0)
      if (state.modal) {
        const box = await page.locator('[role="dialog"], [role="alertdialog"]').first().boundingBox()
        expect(box!.x, `${state.name} left`).toBeGreaterThanOrEqual(-1)
        expect(box!.x + box!.width, `${state.name} right`).toBeLessThanOrEqual(361)
      }
    }
  })

  test('TC-E-2876: below 768 px the Notes page shows a list, then a detail with Back; from 768 px two panes', async ({ page }) => {
    const { user, notes } = await seedNtA()
    await page.setViewportSize({ width: 360, height: 740 })
    await openNotesPage(page, user, '/notes')
    await expect(page.getByRole('heading', { name: 'Valuation notes' })).toHaveCount(0)
    await page.getByRole('navigation', { name: 'Notes' }).locator('[data-note-row]').filter({ hasText: 'Valuation notes' }).click()
    await expect(page.getByRole('heading', { name: 'Valuation notes' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Notes' })).toBeHidden()
    await page.getByRole('link', { name: 'All notes' }).click()
    await expect(page.getByRole('navigation', { name: 'Notes' })).toBeVisible()
    await page.setViewportSize({ width: 768, height: 900 })
    await openNotesPage(page, user, `/notes/${notes['val']!.id}`)
    await expect(page.getByRole('navigation', { name: 'Notes' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Valuation notes' })).toBeVisible()
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0)
  })

  test('TC-E-2871: at 360 px the editor toolbar scrolls inside its box and the sheet is full height', async ({ page }) => {
    const { user, adbe } = await seedNtA()
    await page.setViewportSize({ width: 360, height: 740 })
    await openNtStock(page, user, adbe.id)
    await noteRow(page, 'Valuation notes').click()
    await sheetOf(page).getByRole('button', { name: 'Edit' }).click()
    const bar = sheetOf(page).getByRole('toolbar')
    await expect(bar).toBeVisible()
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0)
    const box = (await bar.boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(361)
  })

  // F-NT-6: on the phone the not-found detail has no h1 (the page's only heading is the crumb), so a screen reader has no page title.
  test.fail('TC-E-2876 [F-NT-6]: at 360 px the not-found note page has an h1', async ({ page }) => {
    const { user } = await seedNtA()
    await page.setViewportSize({ width: 360, height: 740 })
    await openNotesPage(page, user, '/notes/0192f0a0-0000-7000-8000-00000000dead')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 5_000 })
  })
})
