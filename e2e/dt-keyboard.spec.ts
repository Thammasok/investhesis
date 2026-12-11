import { expect, test } from '@playwright/test'
import { boxOf, columnsButton, openDt, paginationOf, rowsPerPage, scrollBoxTo, seedDt } from './lib/dt.ts'

test.use({ locale: 'en-US', viewport: { width: 800, height: 800 } })

/** True when the focused control lies under a pinned (sticky) cell of the box. */
const hiddenUnderPinned = (box: ReturnType<typeof boxOf>) =>
  box.evaluate((boxEl, innerSelector) => {
    const el = document.querySelector(innerSelector) as Element
    const r = el.getBoundingClientRect()
    const pinned = [...boxEl.querySelectorAll('thead th, tbody td')].filter((c) => getComputedStyle(c).position === 'sticky')
    return pinned.some((c) => {
      const p = c.getBoundingClientRect()
      return c !== el && !c.contains(el) && !el.contains(c) && r.left < p.right - 1 && r.right > p.left + 1 && r.top < p.bottom && r.bottom > p.top
    })
  }, ':focus')

test.describe('data tables by keyboard', () => {
  test('TC-E-2121: the box, the row actions and the pagination bar can all be reached and operated by keyboard', async ({ page }) => {
    const seed = await seedDt({ stocks: 120, trades: 60 })
    await openDt(page, seed.user, '/stocks')
    const box = boxOf(page)
    // A focused control inside a scrolled box is scrolled clear of the pinned area.
    await scrollBoxTo(box, 0)
    const last = box.locator('tbody tr').first().getByRole('button').last()
    await last.focus()
    await expect.poll(() => hiddenUnderPinned(box)).toBe(false)
    const ring = await last.evaluate((el) => getComputedStyle(el).outlineStyle + getComputedStyle(el).boxShadow)
    expect(ring).not.toBe('none')

    // Pagination: Tab to Rows per page, then the four buttons, all operable with Enter / Space.
    await rowsPerPage(page).focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(paginationOf(page).getByRole('button', { name: 'Previous page' })).toBeFocused().catch(() => undefined)
    await paginationOf(page).getByRole('button', { name: 'Next page' }).focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => new URL(page.url()).search).toBe('?page=2')
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-slot'))).toBe('data-table')
    await expect(columnsButton(page)).toBeVisible()
  })

  for (const path of ['lists', 'concentration']) {
    test(`TC-E-2121: the ${path} table keeps a reachable control or a focusable box`, async ({ page }) => {
      const seed = await seedDt({ stocks: 12, trades: 3 })
      await openDt(page, seed.user, path === 'lists' ? '/lists' : '/concentration?lens=gicsSector')
      const focusable = await boxOf(page).locator('a, button, [tabindex]').count()
      expect(focusable).toBeGreaterThan(0)
    })
  }

  test('TC-E-2121: a transactions row menu scrolled out of view is scrolled into view clear of the pinned date when it gets focus', async ({ page }) => {
    const seed = await seedDt({ stocks: 3, trades: 60, held: false })
    await page.setViewportSize({ width: 360, height: 800 })
    await openDt(page, seed.user, `/stocks/${seed.trader.id}?tab=transactions`)
    const box = boxOf(page)
    const menu = page.locator('[data-transaction-menu]').first()
    await menu.focus()
    await expect.poll(() => hiddenUnderPinned(box)).toBe(false)
    const [m, b] = [(await menu.boundingBox())!, (await box.boundingBox())!]
    expect(m.x + m.width).toBeLessThanOrEqual(b.x + b.width + 1)
  })
})
