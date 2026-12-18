import { expect, test, type Page } from '@playwright/test'
import { pointerUsed, trackPointer } from './lib/hc.ts'
import { byPortfolio, holdingsBox, holdingsTable, openOverview, seedOvA, seedOvF, section } from './lib/ov.ts'
import { openSignedIn, settled } from './lib/sl.ts'

test.use({ locale: 'en-US', viewport: { width: 1280, height: 900 } })

/** What the focused element is, for a log of Tab stops: its accessible label, else its text. */
const focusedName = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null
    return (el?.getAttribute('aria-label') ?? el?.textContent ?? '').trim().replace(/\s+/g, ' ')
  })

async function tabTo(page: Page, name: string, max = 60): Promise<string[]> {
  const seen: string[] = []
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    seen.push(await focusedName(page))
    if (seen.at(-1) === name) return seen
  }
  throw new Error(`Tab never reached "${name}": ${seen.join(' > ')}`)
}

test.describe('the overview by keyboard only', () => {
  test('TC-E-3188: Tab goes through the page in order, Enter sorts, Space opens a row, Enter follows a link, and focus is never lost', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedOvA()
    await trackPointer(page)
    await openOverview(page, seed.user)
    await page.getByRole('heading', { level: 1, name: 'Portfolios' }).evaluate((h) => (h as HTMLElement).focus())

    // In order: New portfolio, the two tabs, the By portfolio links, Columns, the sort headers, the disclosure and the ticker (the cards are on the other tab, which Tab skips).
    const seen = await tabTo(page, 'ADBE')
    const where = ['New portfolio', 'Overview', 'Dime', 'Dime THB', 'Main', 'Columns', 'Sort by Ticker', 'Sort by Cost ฿', 'Show portfolios of ADBE', 'ADBE'].map((n) => seen.indexOf(n))
    expect(where.every((i) => i >= 0), seen.join(' > ')).toBe(true)
    expect([...where].sort((a, b) => a - b), seen.join(' > ')).toEqual(where)
    expect(seen.every((s) => s !== ''), 'every stop has a name').toBe(true)

    // Enter on a sort header sorts, and the focus stays on it.
    const sort = holdingsTable(page).getByRole('button', { name: 'Sort by Ticker' })
    await sort.focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/portfolios\?sort=ticker$/)
    await expect(sort).toBeFocused()
    // Space opens a row, Enter closes it, the focus stays on the disclosure both times.
    const show = holdingsTable(page).getByRole('button', { name: 'Show portfolios of ADBE' })
    await show.focus()
    await page.keyboard.press('Space')
    const hide = holdingsTable(page).getByRole('button', { name: 'Hide portfolios of ADBE' })
    await expect(hide).toHaveAttribute('aria-expanded', 'true')
    await expect(hide).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(holdingsTable(page).getByRole('button', { name: 'Show portfolios of ADBE' })).toBeFocused()
    // Enter on a ticker link opens the stock.
    await holdingsTable(page).getByRole('link', { name: 'ADBE', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(`/stocks/${seed.stocks.ADBE.id}`))
    // And a portfolio link of the By portfolio table.
    await page.goBack()
    await expect(section(page)).toBeVisible()
    await byPortfolio(page).getByRole('link', { name: 'Main', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(`/portfolios/${seed.portfolios.Main.id}`))
    expect(await pointerUsed(page), 'no pointer was used').toBe(false)
  })

  test('TC-E-3188: the pager works by keyboard: Enter on Next shows the second page and the focus goes to the table box', async ({ page }) => {
    test.setTimeout(120_000)
    const { user } = await seedOvF(51)
    await openOverview(page, user, { rings: false })
    const next = page.getByRole('navigation', { name: /Pages of/ }).getByRole('button', { name: 'Next page' })
    await next.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('navigation', { name: /Pages of/ }).getByText('51–51 of 51')).toBeVisible()
    await expect(holdingsBox(page)).toBeFocused()
    await openSignedIn(page, user, '/portfolios?page=2')
    await settled(page)
    await expect(page.getByRole('navigation', { name: /Pages of/ }).getByText('51–51 of 51')).toBeVisible()
  })
})

test.describe('reduced motion', () => {
  test('TC-E-3193: with reduced motion the chevrons and the ring run no transition; with motion allowed the class that stops them is there', async ({ page }) => {
    const seed = await seedOvA()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openOverview(page, seed.user)
    const chevron = holdingsTable(page).locator('tbody button[aria-expanded]').first().locator('svg')
    await expect(chevron).toHaveClass(/motion-reduce:transition-none/)
    // `motion-reduce:transition-none` turns the property off (the duration is left as is).
    const property = (l: typeof chevron) => l.evaluate((el) => getComputedStyle(el).transitionProperty)
    expect(await property(chevron)).toBe('none')
    await holdingsTable(page).getByRole('button', { name: 'Show portfolios of ADBE' }).click()
    // At once: the chevron has turned in the same frame it opened, with no transition.
    const opened = chevron
    await expect(opened).toHaveAttribute('data-state', 'open')
    expect(await property(opened)).toBe('none')
    // Hovering a legend row runs nothing: the ring's slices do not move.
    const sectors = () => section(page).locator('figure .recharts-sector').evaluateAll((els) => els.map((e) => e.getAttribute('d')))
    await byPortfolio(page).getByRole('link', { name: 'Main', exact: true }).hover()
    const first = await sectors()
    await page.waitForTimeout(400)
    expect(await sectors()).toEqual(first)

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    expect(await property(chevron)).not.toBe('none')
    await expect(chevron).toHaveClass(/motion-reduce:transition-none/)
  })
})
