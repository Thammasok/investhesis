import { expect, test } from '@playwright/test'
import { heading, openSt, pageOverflow, seedStA, tabList, tabOf } from './lib/st.ts'

test.use({ locale: 'en-US' })

const SEARCH = { Overview: '', Transactions: '?tab=transactions', 'CEO history': '?tab=ceo', Financials: '?tab=financials' } as const

for (const [width, height] of [[360, 740], [768, 900], [1280, 900]] as const) {
  test(`TC-E-2739: no page overflow on any tab at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const { user, adbe } = await seedStA()
    for (const [name, search] of Object.entries(SEARCH) as [keyof typeof SEARCH, string][]) {
      await openSt(page, user, adbe.id, search)
      expect(await pageOverflow(page), `${name} at ${width}`).toBeLessThanOrEqual(0)
      const box = (await tabOf(page, name).boundingBox())!
      expect(box.height).toBeGreaterThanOrEqual(24)
    }
    // The tab list sits in a box that scrolls on its own.
    const scrolls = await tabList(page).evaluate((el) => getComputedStyle(el.parentElement!).overflowX)
    expect(scrolls).toBe('auto')
  })
}

test('TC-E-2741: Overview is two columns at 1280 px and one at 768 px', async ({ page }) => {
  const { user, adbe } = await seedStA()
  await page.setViewportSize({ width: 1280, height: 900 })
  await openSt(page, user, adbe.id)
  const x = async (name: string) => (await heading(page, name).boundingBox())!.x
  expect(await x('Lists')).toBeGreaterThan(await x('Classification'))
  await page.setViewportSize({ width: 768, height: 900 })
  await expect.poll(async () => Math.abs((await x('Lists')) - (await x('Classification')))).toBeLessThan(40)
  const box = page.locator('[data-slot="data-table"]')
  await openSt(page, user, adbe.id, '?tab=transactions')
  await expect(box.first()).toBeVisible()
  expect(await pageOverflow(page)).toBeLessThanOrEqual(0)
})

for (const width of [360, 1280]) {
  test(`TC-E-2743: one Position card at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const { user, adbe } = await seedStA()
    await openSt(page, user, adbe.id, '?tab=transactions')
    await expect(heading(page, 'Position')).toHaveCount(1)
    await expect(heading(page, 'Position')).toBeVisible()
  })
}
