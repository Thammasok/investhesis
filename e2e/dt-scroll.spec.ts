import { expect, test } from '@playwright/test'
import { bodyRowsOf, boxOf, headOf, holdingsBox, lefts, openDt, pageOverflow, scrollBoxTo, seedDt, LONG_NAME } from './lib/dt.ts'
import { apiAs, newUser, openSignedIn, pickFile, settled } from './lib/sl.ts'
import { applyTheme } from './lib/vcg.ts'

// 800 px: the sidebar is open and the stock table's columns are wider than its box.
test.use({ locale: 'en-US', viewport: { width: 800, height: 800 } })

test.describe('data tables: scrolling and pinning in a real browser', () => {
  test('TC-E-2100: the pinned columns keep their place while the box scrolls, the page does not, and the divider shows', async ({ page }) => {
    const seed = await seedDt({ trades: 3 })
    await openDt(page, seed.user, '/stocks')
    const box = boxOf(page)
    const pinned = () => lefts([headOf(box, /Favorite/), headOf(box, 'Ticker'), headOf(box, /Name/)])
    const sector = headOf(box, /Sector/)
    const before = await pinned()
    const sectorBefore = (await sector.boundingBox())!.x
    expect(await box.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)

    await scrollBoxTo(box, 400)
    const after = await pinned()
    for (let i = 0; i < 3; i++) expect(Math.abs(after[i]! - before[i]!)).toBeLessThanOrEqual(1)
    expect((await sector.boundingBox())!.x).toBeLessThan(sectorBefore - 100)
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0)
    await expect(box).toHaveAttribute('data-scrolled', 'true')
    await scrollBoxTo(box, 0)
    await expect(box).toHaveAttribute('data-scrolled', 'false')
  })

  test('TC-E-2102: pinned columns follow the width rule at 639 and 640 px and re-pin across the breakpoint', async ({ page }) => {
    const seed = await seedDt({ trades: 3 })
    await page.setViewportSize({ width: 640, height: 800 })
    await openDt(page, seed.user, '/stocks')
    const box = boxOf(page)
    const isSticky = (name: string | RegExp) => headOf(box, name).evaluate((el) => getComputedStyle(el).position === 'sticky')
    expect([await isSticky(/Favorite/), await isSticky('Ticker'), await isSticky(/Name/), await isSticky('Market')]).toEqual([true, true, true, false])
    await page.setViewportSize({ width: 639, height: 800 })
    await expect.poll(() => isSticky(/Name/)).toBe(false)
    expect([await isSticky(/Favorite/), await isSticky('Ticker')]).toEqual([true, true])
    await page.setViewportSize({ width: 640, height: 800 })
    await expect.poll(() => isSticky(/Name/)).toBe(true)

    await page.goto(`/portfolios/${seed.main.id}`)
    await settled(page)
    // The portfolio page has the Trades card's table first: the holdings are the box named by their caption.
    const holdingsSticky = (name: string | RegExp) => headOf(holdingsBox(page), name).evaluate((el) => getComputedStyle(el).position === 'sticky')
    expect([await holdingsSticky('Ticker'), await holdingsSticky(/Name/)]).toEqual([true, true])
    await page.setViewportSize({ width: 639, height: 800 })
    await expect.poll(() => holdingsSticky(/Name/)).toBe(false)
    expect(await holdingsSticky('Ticker')).toBe(true)
  })

  for (const scheme of ['light', 'dark'] as const) {
    test(`TC-E-2103: a pinned body cell is opaque and follows the row's hover state in ${scheme}`, async ({ page }) => {
      const seed = await seedDt({ trades: 3, stocks: 10 })
      await openDt(page, seed.user, '/stocks')
      await applyTheme(page, scheme)
      const box = boxOf(page)
      const cell = bodyRowsOf(box).first().locator('td').nth(1)
      const alpha = (c: string) => {
        const m = /rgba?\(([^)]+)\)|color\(srgb ([^)]+)\)/.exec(c)
        const parts = (m?.[1] ?? m?.[2] ?? '').split(/[ ,/]+/).filter(Boolean)
        return parts.length >= 4 ? Number(parts[3]) : 1
      }
      const bg = (l: typeof cell) => l.evaluate((el) => getComputedStyle(el).backgroundColor)
      expect(alpha(await bg(cell))).toBe(1)
      await bodyRowsOf(box).first().hover()
      expect(alpha(await bg(cell))).toBe(1)
      await scrollBoxTo(box, 300)
      // What the pinned cell shows over a scrolled neighbour is its own colour, not the neighbour's text.
      const hit = await cell.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return el.contains(top)
      })
      expect(hit).toBe(true)
    })
  }

  // FR-005: the pinned area is at most half of the box. The sidebar is open from 768 px, which leaves a box of about 464 px
  // at 768 and no room for three pinned columns (finding F-DT-2, listed in test-report.md); 640 px (no sidebar) and 1024 px hold.
  const pinnedShare = async (page: import('@playwright/test').Page, userId: Parameters<typeof openDt>[1], width: number) => {
    await page.setViewportSize({ width, height: 800 })
    await openDt(page, userId, '/stocks')
    const box = boxOf(page)
    const named = box.getByTitle(LONG_NAME)
    await expect(named).toBeVisible()
    expect(await named.evaluate((el) => el.scrollWidth > el.clientWidth || getComputedStyle(el).textOverflow === 'ellipsis')).toBe(true)
    const bw = (await box.boundingBox())!.width
    const [last, first] = [(await headOf(box, /Name/).boundingBox())!, (await headOf(box, /Favorite/).boundingBox())!]
    return { pinned: last.x + last.width - first.x, half: bw / 2 + 1 }
  }

  for (const width of [640, 1024]) {
    test(`TC-E-2104: at ${width} px a long name is truncated with its full text in title and the pinned area is at most half the box`, async ({ page }) => {
      const seed = await seedDt({ trades: 3, stocks: 12 })
      const { pinned, half } = await pinnedShare(page, seed.user, width)
      expect(pinned).toBeLessThanOrEqual(half)
    })
  }

  test('TC-E-2104 [F-DT-2]: at 768 px, with the sidebar open, the pinned area is more than half the box', async ({ page }) => {
    test.fail(true, 'F-DT-2: FR-003 pins Name from 640 px and FR-005 caps the pinned area at half the box, but the open sidebar leaves 464 px at 768 px')
    const seed = await seedDt({ trades: 3, stocks: 12 })
    const { pinned, half } = await pinnedShare(page, seed.user, 768)
    expect(pinned).toBeLessThanOrEqual(half)
  })

  test('TC-E-2118: an expanded concentration group stays in view while the table is scrolled', async ({ page }) => {
    const user = await newUser('e2e-dt-conc')
    const api = await apiAs(user)
    for (const t of ['AAA', 'BBB', 'CCC']) await api.stock({ ticker: t, market: 'US', exchange: 'NASDAQ', name: `${t} Inc.`, gicsSector: 'Energy' })
    for (const width of [360, 1024]) {
      await page.setViewportSize({ width, height: 800 })
      await openSignedIn(page, user, '/concentration?lens=gicsSector')
      await settled(page)
      await page.getByRole('button', { name: 'Show stocks in Energy' }).click()
      const box = boxOf(page)
      await scrollBoxTo(box, 200)
      const link = box.getByRole('link', { name: 'AAA' })
      await expect(link).toBeVisible()
      const [l, b] = [(await link.boundingBox())!, (await box.boundingBox())!]
      expect(l.x).toBeGreaterThanOrEqual(b.x - 1)
      expect(l.x + l.width).toBeLessThanOrEqual(b.x + b.width + 1)
    }
  })

  test('TC-E-2119: the import preview keeps its corner cells above the header and the body while scrolled', async ({ page }) => {
    const user = await newUser('e2e-dt-imp')
    await page.setViewportSize({ width: 640, height: 700 })
    await openSignedIn(page, user, '/import-export/import')
    await settled(page)
    const rows = ['ticker,market,name,exchange']
    for (let i = 0; i < 60; i++) rows.push(i === 1 ? `,US,No ticker,NASDAQ` : `P${i},US,Preview ${i},NASDAQ`)
    await pickFile(page, 'dt.csv', rows.join('\n'), 'text/csv')
    const box = boxOf(page)
    await expect(box).toBeVisible({ timeout: 15_000 })
    await box.evaluate((el) => {
      el.scrollTop = 300
      el.scrollLeft = 20
    })
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    const top = async (name: string) => {
      const h = headOf(box, name)
      return h.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const hit = document.elementFromPoint(r.x + 4, r.y + r.height / 2)
        return el === hit || el.contains(hit)
      })
    }
    expect([await top('Row'), await top('Ticker')]).toEqual([true, true])
    const z = (name: string) => headOf(box, name).evaluate((el) => Number(getComputedStyle(el).zIndex))
    expect(await z('Ticker')).toBeGreaterThan(await z('Status'))
  })

  test('TC-E-2129: rotating across the breakpoint keeps the focused row control and the scroll position', async ({ page }) => {
    const seed = await seedDt({ trades: 3, stocks: 12 })
    await page.setViewportSize({ width: 800, height: 800 })
    await openDt(page, seed.user, '/stocks')
    const box = boxOf(page)
    await page.getByRole('button', { name: 'Favorite T003' }).focus()
    await scrollBoxTo(box, 120)
    await page.setViewportSize({ width: 639, height: 800 })
    await expect(page.getByRole('button', { name: 'Favorite T003' })).toBeFocused()
    console.log('overflow', await box.evaluate((el) => [el.scrollLeft, el.scrollWidth, el.clientWidth]))
    expect(await box.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0)
  })
})
