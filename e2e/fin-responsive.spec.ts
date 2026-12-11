import { expect, test, type Page } from '@playwright/test'
import { apiRequests, cellsOf, FIN_STATES, finPanel, finTable, openFin, pageOverflow, periodHeaders, rowOf, seedFinC, seedFinStates } from './lib/fin.ts'
import { psql } from './lib/sl.ts'

test.use({ locale: 'en-US' })

const headWidth = async (page: Page) => Math.round((await finPanel(page).getByRole('columnheader').first().boundingBox())!.width)

test.describe('financials responsive', () => {
  test('TC-E-2676: at 360 px no state overflows, the table scrolls in its own box, the tree column is 144 px and Expand all keeps its name', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    const ctx = await seedFinStates()
    for (const state of FIN_STATES) {
      await state.run(page, ctx)
      expect(await pageOverflow(page), `${state.name} overflow`).toBeLessThanOrEqual(0)
      if (state.modal) {
        const box = await page.locator('[role="dialog"], [role="alertdialog"]').first().boundingBox()
        expect(box!.x, `${state.name} dialog left`).toBeGreaterThanOrEqual(0)
        expect(box!.x + box!.width, `${state.name} dialog right`).toBeLessThanOrEqual(360 + 1)
      }
    }
    await openFin(page, ctx.user, ctx.adbe.id)
    expect(await headWidth(page)).toBe(144)
    const scrolls = await finTable(page).evaluate((el) => el.scrollWidth > el.clientWidth)
    expect(scrolls).toBe(true)
    await expect(finPanel(page).getByRole('button', { name: 'Expand all' })).toBeVisible()
    await expect(finPanel(page).getByRole('button', { name: 'Income statement', exact: true })).toBeVisible()
  })

  test('TC-E-2676 the indent is 0.75 rem per level', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    const ctx = await seedFinStates()
    await openFin(page, ctx.user, ctx.adbe.id)
    await finPanel(page).getByRole('button', { name: 'Expand all' }).click()
    const pad = (label: string) => rowOf(page, label).getByRole('cell').first().evaluate((td) => {
      const inner = td.firstElementChild as HTMLElement
      return parseFloat(getComputedStyle(inner).paddingInlineStart || getComputedStyle(td).paddingInlineStart)
    })
    const root = await pad('Total Revenue')
    const child = await pad('Business Revenue')
    expect(child - root).toBeCloseTo(12, 0)
  })

  for (const [width, height] of [[1280, 900], [768, 900]] as const) {
    test(`TC-E-2677: at ${width} px the table fits its box rules and the page does not overflow`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      const ctx = await seedFinStates()
      await openFin(page, ctx.user, ctx.adbe.id)
      expect(await pageOverflow(page)).toBeLessThanOrEqual(0)
      const box = (await finTable(page).boundingBox())!
      const head = await headWidth(page)
      if (width === 1280) {
        expect(head).toBe(288)
        const visible = (await periodHeaders(page)).length - 1
        expect(visible).toBeGreaterThanOrEqual(5)
        const last = (await finPanel(page).getByRole('columnheader').last().boundingBox())!
        expect(last.x + last.width).toBeLessThanOrEqual(box.x + box.width + 1)
      } else {
        expect(await finTable(page).evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
      }
    })
  }

  // F-FIN-13: with the sidebar open at 768 px the box is about 464 px and the pinned tree column is 288 px, more than half (the same cause as F-DT-2).
  test.fail('TC-E-2677 [F-FIN-13] at 768 px the pinned area stays under half of the box', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 900 })
    const ctx = await seedFinStates()
    await openFin(page, ctx.user, ctx.adbe.id)
    const box = (await finTable(page).boundingBox())!
    expect(await headWidth(page)).toBeLessThanOrEqual(box.width / 2)
  })

  test('TC-E-2684: 400 items and 120 periods render, scroll in their own box, labels are cut, zero and negative show and Expand all sends no request', async ({ page }) => {
    test.setTimeout(240_000)
    const { user, adbe } = await seedFinC({ items: 400, annual: 120, quarterly: 0 })
    const long = 'L'.repeat(200)
    const r = psql(`update app.financial_line_items set label = '${long}' where stock_id = '${adbe.id}' and statement = 'income' and key = 'item1';
      update app.financial_values v set value = 0 from app.financial_line_items i where v.line_item_id = i.id and i.stock_id = '${adbe.id}' and i.statement = 'income' and i.key = 'item11';
      update app.financial_values v set value = -5000 from app.financial_line_items i where v.line_item_id = i.id and i.stock_id = '${adbe.id}' and i.statement = 'income' and i.key = 'item21';`)
    expect(r.status).toBe(0)
    await page.setViewportSize({ width: 1280, height: 900 })
    await openFin(page, user, adbe.id)
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0)
    expect(await finTable(page).evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
    const label = finPanel(page).locator(`[title="${long}"]`)
    await expect(label).toHaveCount(1)
    expect(await label.evaluate((el) => [el, ...el.querySelectorAll('*')].some((n) => getComputedStyle(n).textOverflow === 'ellipsis'))).toBe(true)
    expect((await cellsOf(rowOf(page, 'Item 11')))[1]).toBe('0')
    expect((await cellsOf(rowOf(page, 'Item 21')))[1]).toMatch(/^-/)
    const seen = apiRequests(page)
    await finPanel(page).getByRole('button', { name: 'Expand all' }).click()
    await expect(finPanel(page).getByRole('button', { name: 'Collapse all' })).toBeVisible()
    expect(seen()).toEqual([])
  })

  // F-FIN-14: TC-E-2684 expects Expand all under the NFR-001 bound (200 ms) on the extended set; 400 items x 120 periods
  // (about 48,000 cells) take about 2 s to draw.
  test.fail('TC-E-2684 [F-FIN-14] Expand all on 400 items and 120 periods redraws within 200 ms', async ({ page }) => {
    test.setTimeout(240_000)
    const { user, adbe } = await seedFinC({ items: 400, annual: 120, quarterly: 0 })
    await page.setViewportSize({ width: 1280, height: 900 })
    await openFin(page, user, adbe.id)
    const t0 = Date.now()
    await finPanel(page).getByRole('button', { name: 'Expand all' }).click()
    await expect(finPanel(page).getByRole('button', { name: 'Collapse all' })).toBeVisible()
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
    const ms = Date.now() - t0
    console.log(`TC-E-2684 Expand all with 400 items and 120 periods ${ms} ms`)
    expect(ms).toBeLessThan(200)
  })
})
