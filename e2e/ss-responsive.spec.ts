import { expect, test, type Page } from '@playwright/test'
import { noHorizontalScroll, storeSession } from './lib/sl.ts'
import { addTradeButton, seedSsA, tradeDialog } from './lib/ss.ts'

const overflowing = (page: Page) =>
  page.evaluate(() => {
    const limit = window.innerWidth
    return [...document.querySelectorAll('body *')]
      .filter((el) => {
        if (el.closest('[data-slot="table-container"], [data-slot="data-table"], [data-sonner-toaster], [aria-hidden="true"]')) return false
        const box = el.getBoundingClientRect()
        return box.width > 0 && box.height > 0 && getComputedStyle(el).position !== 'fixed' && box.right > limit + 1
      })
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)}`)
  })

for (const width of [320, 360, 768]) {
  test(`TC-E-1652: the stock page and the add-trade dialog fit ${width} px`, async ({ page }) => {
    const { user, stocks } = await seedSsA()
    await page.setViewportSize({ width, height: 740 })
    await storeSession(page, user)
    await page.goto(`/stocks/${stocks.AAPL.id}?tab=transactions`)
    await page.waitForLoadState('networkidle')
    expect(await noHorizontalScroll(page)).toBe(true)
    expect(await overflowing(page)).toEqual([])
    await addTradeButton(page).click()
    const box = await tradeDialog(page).boundingBox()
    expect(box && box.x >= 0 && box.x + box.width <= width).toBe(true)
    for (const name of ['Cancel', 'Add trade']) {
      const b = await tradeDialog(page).getByRole('button', { name }).last().boundingBox()
      expect(b && b.x >= 0 && b.x + b.width <= width, `${name} inside the viewport`).toBe(true)
    }
  })
}
