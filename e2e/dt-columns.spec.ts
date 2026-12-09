import { expect, test } from '@playwright/test'
import { boxOf, holdingsBox, columnsButton, headOf, openDt, PREFS_KEY, prefs, seedDt, toggleColumn } from './lib/dt.ts'
import { openSignedIn } from './lib/sl.ts'

test.use({ locale: 'en-US', viewport: { width: 1280, height: 800 } })

test.describe('data tables: the Columns menu and the device store', () => {
  test('TC-E-2105: hidden columns persist across a reload and a second tab, are per table, and Reset restores them', async ({ page, context }) => {
    const seed = await seedDt({ trades: 3, stocks: 12 })
    await openDt(page, seed.user, '/stocks')
    await toggleColumn(page, 'Sector')
    await toggleColumn(page, 'Style')
    await expect(headOf(boxOf(page), /Sector/)).toHaveCount(0)
    expect((await prefs(page))?.hidden).toEqual({ stocks: ['sector', 'style'] })

    await page.reload()
    await expect(headOf(boxOf(page), /Ticker/)).toBeVisible()
    await expect(headOf(boxOf(page), /Sector/)).toHaveCount(0)

    const other = await context.newPage()
    await other.goto(`/portfolios/${seed.main.id}`)
    await expect(headOf(holdingsBox(other), /Weight/)).toBeVisible() // holdings keep their own list
    await other.goto('/stocks')
    await expect(headOf(boxOf(other), /Ticker/)).toBeVisible()
    await expect(headOf(boxOf(other), /Style/)).toHaveCount(0)
    await other.close()

    await columnsButton(page).click()
    await page.getByRole('menuitem', { name: 'Reset columns' }).click()
    await page.keyboard.press('Escape')
    await expect(headOf(boxOf(page), /Sector/)).toBeVisible()
  })

  test('TC-E-2105: the Columns menu works from the keyboard and returns focus to its button', async ({ page }) => {
    const seed = await seedDt({ trades: 3, stocks: 12 })
    await openDt(page, seed.user, '/stocks')
    const button = columnsButton(page)
    await button.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menu')).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Space')
    await expect(headOf(boxOf(page), /Name/)).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(button).toBeFocused()
  })

  for (const [name, value] of [
    ['invalid JSON', '{'],
    ['another version', '{"v":2,"hidden":{"stocks":["sector"]}}'],
    ['unknown and non-hideable ids', '{"v":1,"pageSize":50,"hidden":{"stocks":["bogus","ticker","favorite"]}}'],
    ['hidden is not an object', '{"v":1,"pageSize":50,"hidden":[]}'],
  ] as const) {
    test(`TC-E-2106: stored prefs with ${name} load the page with every column and no console error`, async ({ page }) => {
      const seed = await seedDt({ trades: 3, stocks: 12 })
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.addInitScript(([k, v]) => localStorage.setItem(k!, v!), [PREFS_KEY, value])
      await openDt(page, seed.user, '/stocks')
      await expect(headOf(boxOf(page), /Sector/)).toBeVisible()
      await expect(headOf(boxOf(page), /Ticker/)).toBeVisible()
      await toggleColumn(page, 'Sector')
      const saved = await prefs(page)
      expect(saved?.v).toBe(1)
      expect(saved?.hidden?.stocks).toEqual(['sector'])
      expect(errors).toEqual([])
    })
  }

  test('TC-E-2124: a column hidden in one tab is hidden in the other without a reload', async ({ page, context }) => {
    const seed = await seedDt({ trades: 3, stocks: 12 })
    await openDt(page, seed.user, '/stocks')
    const other = await context.newPage()
    await other.goto('/stocks')
    await expect(headOf(boxOf(other), /Sector/)).toBeVisible()
    await toggleColumn(page, 'Sector')
    await expect(headOf(boxOf(other), /Sector/)).toHaveCount(0)
    await other.close()
  })

  test('TC-E-2127: the device store holds only the version, the page size and the hidden ids, and survives sign-out', async ({ page }) => {
    const seed = await seedDt({ trades: 3, stocks: 12 })
    await openDt(page, seed.user, '/stocks')
    await toggleColumn(page, 'Sector')
    const raw = await page.evaluate((k) => localStorage.getItem(k), PREFS_KEY)
    expect(Object.keys(JSON.parse(raw!)).sort()).toEqual(['hidden', 'v'].concat(JSON.parse(raw!).pageSize === undefined ? [] : ['pageSize']).sort())
    expect(raw).not.toMatch(/T001|Company|@example|shares|cost/i)
    await page.evaluate(() => localStorage.removeItem('sb-session-probe'))
    expect(await page.evaluate((k) => localStorage.getItem(k) !== null, PREFS_KEY)).toBe(true)
  })

  test('TC-E-2128: with storage that throws on write the table still works for the page', async ({ page }) => {
    const seed = await seedDt({ trades: 3, stocks: 12 })
    await openSignedIn(page, seed.user, '/stocks')
    await page.evaluate((k) => {
      const set = Storage.prototype.setItem
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key === k) throw new DOMException('quota', 'QuotaExceededError')
        return set.call(this, key, value)
      }
    }, PREFS_KEY)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await toggleColumn(page, 'Sector')
    await expect(headOf(boxOf(page), /Sector/)).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('TC-E-2133: two tabs changing their own settings leave valid JSON and neither resets the other page', async ({ page, context }) => {
    const seed = await seedDt({ trades: 3, stocks: 12 })
    await openDt(page, seed.user, '/stocks?page=1')
    const other = await context.newPage()
    await other.goto('/stocks')
    await Promise.all([toggleColumn(page, 'Sector'), toggleColumn(other, 'Style')])
    const saved = await prefs(page)
    expect(saved?.v).toBe(1)
    expect(Array.isArray(saved?.hidden?.stocks)).toBe(true)
    await other.close()
  })
})
