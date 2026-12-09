import { expect, test, type Page } from '@playwright/test'
import { boxOf, holdingsBox, columnsButton, DT_STATES, headOf, openDt, pageOverflow, paginationOf, seedDt } from './lib/dt.ts'
import { englishLeaks, switchInPlace } from './lib/i18n.ts'
import { stateTests } from './lib/state-tests.ts'

test.use({ locale: 'en-US' })

const WIDTHS = [360, 640, 768, 1280] as const
const VARIANTS = ['360', '640', '768', '1280', 'th-360', 'th-768'] as const

/** A control's box lies inside the viewport. */
const inside = async (page: Page, target: ReturnType<Page['locator']>, label: string) => {
  if (!(await target.count())) return
  const box = await target.first().boundingBox()
  const vw = page.viewportSize()!.width
  if (box) {
    expect(box.x, `${label} starts left of the viewport`).toBeGreaterThanOrEqual(-0.5)
    expect(box.x + box.width, `${label} ends right of the viewport`).toBeLessThanOrEqual(vw + 0.5)
  }
}

test.describe('data tables at every width', () => {
  stateTests({
    id: 'TC-E-2101',
    title: 'no page-level sideways scroll and no clipped pagination bar or Columns menu',
    states: DT_STATES,
    variants: VARIANTS,
    seed: () => seedDt(),
    enter: async (page, state, ctx, variant) => {
      const width = Number(String(variant).replace('th-', ''))
      await page.setViewportSize({ width, height: 800 })
      await state.run(page, ctx)
      if (String(variant).startsWith('th')) await switchInPlace(page, 'th')
    },
    check: async (page, state) => {
      expect(await pageOverflow(page), `${state.name} scrolls the page sideways`).toBeLessThanOrEqual(0)
      await inside(page, columnsButton(page), 'Columns button')
      await inside(page, paginationOf(page), 'pagination bar')
      await inside(page, page.getByRole('menu'), 'Columns menu')
    },
  })

  test('TC-E-2122: every table keeps its Columns button and pagination bar inside the viewport at every width in English and Thai', async ({ page }) => {
    const seed = await seedDt({ trades: 120 })
    for (const lng of ['en', 'th'] as const)
      for (const width of WIDTHS)
        for (const path of ['/stocks', `/portfolios/${seed.main.id}`, `/stocks/${seed.trader.id}`]) {
          await page.setViewportSize({ width, height: 800 })
          await openDt(page, seed.user, path)
          if (lng === 'th') await switchInPlace(page, 'th')
          await inside(page, columnsButton(page), `Columns ${path} ${width} ${lng}`)
          await inside(page, paginationOf(page), `pagination ${path} ${width} ${lng}`)
          expect(await pageOverflow(page)).toBeLessThanOrEqual(0)
        }
  })

  test('TC-E-2115: at 360 px the holdings are a table with Ticker pinned and Name scrolling, at 640 px Name is pinned too', async ({ page }) => {
    const seed = await seedDt({ stocks: 30, trades: 3 })
    const sticky = (name: RegExp) => headOf(holdingsBox(page), name).evaluate((el) => getComputedStyle(el).position === 'sticky')
    await page.setViewportSize({ width: 360, height: 800 })
    await openDt(page, seed.user, `/portfolios/${seed.main.id}`)
    expect(await page.locator('ul.sm\\:hidden li').count()).toBe(0)
    expect([await sticky(/Ticker/), await sticky(/Name/)]).toEqual([true, false])
    const first = await headOf(holdingsBox(page), /Ticker/).boundingBox()
    await holdingsBox(page).evaluate((el) => {
      el.scrollLeft = 150
      el.dispatchEvent(new Event('scroll'))
    })
    expect(Math.abs(((await headOf(holdingsBox(page), /Ticker/).boundingBox())?.x ?? NaN) - first!.x)).toBeLessThanOrEqual(1)
    await page.setViewportSize({ width: 640, height: 800 })
    await expect.poll(() => sticky(/Name/)).toBe(true)
  })

  test('TC-E-2123: in Thai the new texts are Thai, numbers keep Arabic digits and the header tone marks are not clipped', async ({ page }) => {
    const seed = await seedDt({ stocks: 120, trades: 3 })
    await openDt(page, seed.user, '/stocks')
    await switchInPlace(page, 'th')
    const bar = page.getByRole('navigation', { name: /^หน้าของ/ })
    await expect(bar.getByText('1–50 จาก 121')).toBeVisible()
    await expect(page.getByRole('combobox', { name: 'แถวต่อหน้า' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'คอลัมน์' }).first()).toBeVisible()
    expect(await englishLeaks(page, ['T0', 'Company', 'Inc', 'US', 'NYSE', 'NASDAQ', 'SET', 'mai', 'TRD', 'Trader', /^N+$/])).toEqual([])
    const clipped = await boxOf(page).locator('thead th').evaluateAll((ths) => ths.filter((th) => th.scrollHeight > th.clientHeight + 1).length)
    expect(clipped).toBe(0)
    await expect(bar.getByText('หน้า 1 จาก 3')).toBeVisible()
  })
})
