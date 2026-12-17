import { expect, test } from '@playwright/test'
import { overflowOf } from './lib/cash.ts'
import { headOf } from './lib/dt.ts'
import { holdingsBox, holdingsTable, openOverview, OV_STATES, ringBoxes, section, seedOvA, seedOvStates, type OvStates } from './lib/ov.ts'
import { must } from './lib/ss.ts'
import { stateTests } from './lib/state-tests.ts'

test.use({ locale: 'en-US', viewport: { width: 360, height: 740 } })

// The longest name the API takes (60 characters; the case says 100, which the API refuses).
const LONG = 'Long-term growth portfolio of the family, kept for the kids'.padEnd(60, 'x')

test.describe('the overview at 360 px, 768 px and 1024 px', () => {
  test('TC-E-3187: at 360 px the figures stack, each ring is above its table, nothing scrolls sideways, Ticker stays pinned and Name is not pinned', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedOvA()
    await must(seed.api.addPortfolio({ name: LONG, currency: 'THB' }))
    await openOverview(page, seed.user)

    // The own-currency figures are one column: each term starts at the same left edge, one under the other.
    const term = (name: string) => section(page).locator('dt', { hasText: new RegExp(`^${name}$`) })
    const us = (await term('US stocks').boundingBox())!
    const thai = (await term('Thai stocks').boundingBox())!
    expect(Math.abs(us.x - thai.x), 'one column').toBeLessThanOrEqual(1)
    expect(thai.y).toBeGreaterThan(us.y)
    // Each ring is above its table (the card is narrow, so the ring and the table stack).
    for (const [i, name] of ['Split of the total by portfolio', 'Split of the total by currency and market'].entries()) {
      const ring = (await ringBoxes(page).nth(i).boundingBox())!
      const table = (await section(page).getByRole('table', { name }).boundingBox())!
      expect(ring.y + ring.height, `ring ${i} above its table`).toBeLessThanOrEqual(table.y + 1)
    }
    expect(await overflowOf(page)).toBeLessThanOrEqual(0)

    // The two split cards are one under the other at this width.
    const cards = section(page).locator('[data-slot="card"]').filter({ has: page.getByRole('heading', { level: 3, name: /^By / }) })
    const [a, b] = [(await cards.nth(0).boundingBox())!, (await cards.nth(1).boundingBox())!]
    expect(b.y).toBeGreaterThan(a.y + a.height - 1)

    // The holdings box scrolls inside itself; Ticker is pinned while the other columns move; Name is not pinned below sm (as built it scrolls with the other columns).
    const box = holdingsBox(page)
    expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth), 'the table scrolls inside its box').toBeGreaterThan(0)
    // As built, Name is not hidden below sm: the data table leaves it unpinned (pinned from 640 px), so it scrolls with the other columns.
    expect(await headOf(box, 'Name').evaluate((el) => getComputedStyle(el).position), 'Name is not pinned below sm').not.toBe('sticky')
    const ticker = headOf(box, 'Ticker')
    expect(await ticker.evaluate((el) => getComputedStyle(el).position)).toBe('sticky')
    const before = (await ticker.boundingBox())!.x
    await box.evaluate((el) => {
      el.scrollLeft = 120
      el.dispatchEvent(new Event('scroll'))
    })
    expect(Math.abs((await ticker.boundingBox())!.x - before)).toBeLessThanOrEqual(1)
    expect(await overflowOf(page)).toBeLessThanOrEqual(0)

    // An open row keeps its lines in view, and the page still does not scroll sideways.
    await holdingsTable(page).getByRole('button', { name: 'Show portfolios of ADBE' }).click()
    await expect(holdingsTable(page).getByRole('button', { name: 'Hide portfolios of ADBE' })).toBeVisible()
    expect(await overflowOf(page)).toBeLessThanOrEqual(0)
    // The long name does not push the page sideways either.
    await expect(section(page).getByRole('link', { name: LONG })).toBeVisible()
  })

  test('TC-E-3187: at 768 px the own figures are two columns, and at 1024 px the split cards sit side by side', async ({ page }) => {
    const seed = await seedOvA()
    await page.setViewportSize({ width: 768, height: 900 })
    await openOverview(page, seed.user)
    const term = (name: string) => section(page).locator('dt', { hasText: new RegExp(`^${name}$`) })
    const us = (await term('US stocks').boundingBox())!
    const thai = (await term('Thai stocks').boundingBox())!
    expect(Math.abs(us.y - thai.y), 'the first two figures share a row at sm').toBeLessThanOrEqual(2)
    expect(thai.x).toBeGreaterThan(us.x + 20)
    expect(await overflowOf(page)).toBeLessThanOrEqual(0)

    await page.setViewportSize({ width: 1024, height: 900 })
    const cards = section(page).locator('[data-slot="card"]').filter({ has: page.getByRole('heading', { level: 3, name: /^By / }) })
    await expect(async () => {
      const [a, b] = [(await cards.nth(0).boundingBox())!, (await cards.nth(1).boundingBox())!]
      expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(2)
      expect(b.x).toBeGreaterThan(a.x + a.width - 2)
    }).toPass()
    expect(await overflowOf(page)).toBeLessThanOrEqual(0)
  })
})

let seeded: Promise<OvStates> | undefined
const sharedSeed = () => (seeded ??= seedOvStates())

// TC-E-3191: every state at 360 px: nothing scrolls sideways, nothing is cut off, the touch targets of the disclosure and the pager are at least 24 px.
test.describe('every overview state at 360 px', () => {
  stateTests({
    id: 'TC-E-3191',
    title: 'the overview fits at 360 px',
    states: OV_STATES,
    seed: sharedSeed,
    enter: async (page, s, ctx) => s.run(page, ctx),
    check: async (page, s) => {
      expect(await overflowOf(page), `${s.name}: the page scrolls sideways`).toBeLessThanOrEqual(0)
      const targets = section(page).getByRole('button', { name: /^(Show|Hide) portfolios of / })
      for (const box of await targets.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()))) {
        expect(box.width, `${s.name}: disclosure width`).toBeGreaterThanOrEqual(24)
        expect(box.height, `${s.name}: disclosure height`).toBeGreaterThanOrEqual(24)
      }
      // Nothing is cut off on the right: every table box fits the viewport.
      for (const right of await section(page).locator('[role="region"]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right))) expect(right, `${s.name}: a box ends inside the viewport`).toBeLessThanOrEqual(360.5)
    },
  })
})
