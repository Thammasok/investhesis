import type { Locator, Page } from '@playwright/test'
export { pointerUsed, trackPointer } from './hc.ts'

/** Outline width and offset of a link as the browser draws its keyboard focus (read after a keyboard focus). */
export async function focusVisibleOutline(target: Locator) {
  const page = target.page() as Page
  await page.keyboard.press('Tab')
  await target.focus()
  await page.waitForTimeout(250)
  return target.evaluate((el) => {
    const s = getComputedStyle(el)
    return { width: parseFloat(s.outlineWidth), offset: parseFloat(s.outlineOffset), style: s.outlineStyle, color: s.outlineColor }
  })
}
