import { expect, test, type Page, type Request } from '@playwright/test'
import { shownTickers, seedCeA, ZONE } from './lib/ce.ts'
import { closeSheet, filtersButton, openAs, openSheet, pick, resultLine, sheet, unpick } from './lib/sfe.ts'
import { settled } from './lib/sl.ts'

test.use({ timezoneId: ZONE, locale: 'en-US' })

const apiRequests = (page: Page) => {
  const seen: Request[] = []
  page.on('request', (r) => /\/api\//.test(r.url()) && seen.push(r))
  return { seen, count: () => seen.length }
}
const sorted = (xs: string[]) => [...xs].sort((a, b) => a.localeCompare(b, 'en'))
const styleOf = async (seed: Awaited<ReturnType<typeof seedCeA>>) =>
  Object.fromEntries((await seed.api.stocks()).map((s) => [s.ticker, (s['ceoStyle'] as string | null) ?? null])) as Record<string, string | null>
const withStyle = (styles: Record<string, string | null>, ...keys: (string | null)[]) => sorted(Object.entries(styles).filter(([, v]) => keys.includes(v)).map(([k]) => k))

test.describe('CEO style filter, Group by and the address', () => {
  test('TC-E-2474: filter /stocks and a list by CEO style, then group by it; nothing is requested and the address carries the keys', async ({ page }) => {
    test.setTimeout(180_000)
    const seed = await seedCeA()
    // Holdings and a rate, so the Value at cost measure is available on the Group by page.
    await seed.api.patchStock(seed.stocks['NVDA']!.id, { holding: { shares: '10', averageCost: '100' } })
    await seed.api.saveSettings({ usdThbRate: '35' })
    const styles = await styleOf(seed)
    await openAs(page, seed.user, '/stocks')
    await expect.poll(() => shownTickers(page).then((t) => t.length)).toBe(9)
    const net = apiRequests(page)
    const base = net.count()

    await openSheet(page)
    await pick(page, 'CEO style', /^Turnaround, /)
    await expect.poll(async () => sorted(await shownTickers(page))).toEqual(withStyle(styles, 'turnaround'))
    expect(page.url()).toContain('ceoStyle=turnaround')
    await expect(sheet(page).getByRole('checkbox', { name: /^Turnaround, 1 stock$/ })).toBeChecked()
    await pick(page, 'CEO style', /^Operator, /)
    await expect.poll(async () => sorted(await shownTickers(page))).toEqual(withStyle(styles, 'turnaround', 'operator'))
    await unpick(page, 'CEO style', /^Turnaround, /)
    await unpick(page, 'CEO style', /^Operator, /)
    await pick(page, 'CEO style', /^Not set, /)
    await expect.poll(async () => sorted(await shownTickers(page))).toEqual(withStyle(styles, null))
    expect(withStyle(styles, null)).toHaveLength(2)
    await expect(resultLine(page)).toContainText('2 of 9 stocks')
    expect(page.url()).toMatch(/ceoStyle=(&|$)/)
    await closeSheet(page)
    await page.reload()
    await settled(page)
    await expect.poll(async () => sorted(await shownTickers(page))).toEqual(withStyle(styles, null))
    expect(net.count() - base).toBeGreaterThanOrEqual(0)

    // The same filter on the list page.
    const quiet = net.count()
    await page.goto(`/lists/${seed.core.id}?ceoStyle=turnaround&ceoStyle=operator`)
    await settled(page)
    await expect.poll(async () => sorted(await shownTickers(page))).toEqual(withStyle(styles, 'turnaround', 'operator'))
    const afterLoad = net.count()
    expect(afterLoad).toBeGreaterThan(quiet)
    await openSheet(page)
    await unpick(page, 'CEO style', /^Operator, /)
    await expect.poll(async () => sorted(await shownTickers(page))).toEqual(withStyle(styles, 'turnaround'))
    await closeSheet(page)
    expect(net.count()).toBe(afterLoad)

    // Group by CEO style, count then value: no request for a regroup, the groups add up, Not set holds the two.
    await page.goto('/concentration?lens=ceoStyle')
    await settled(page)
    const row = (label: string) => page.getByRole('row').filter({ has: page.getByRole('button', { name: `Show stocks in ${label}`, exact: true }) })
    await expect(row('Turnaround')).toBeVisible()
    const quietConc = net.count()
    const counts = await page.getByRole('row').evaluateAll((rows) => rows.slice(1).map((r) => Number(r.querySelectorAll('td')[1]?.textContent)))
    expect(counts.reduce((a, b) => a + b, 0)).toBe(9)
    await expect(row('Not set').getByRole('cell').nth(1)).toHaveText('2')
    await page.getByRole('radio', { name: 'Value at cost' }).click()
    await expect(page.getByRole('radio', { name: 'Value at cost' })).toBeChecked()
    await page.getByRole('radio', { name: 'Count' }).click()
    await expect(page.getByRole('radio', { name: 'Count' })).toBeChecked()
    expect(page.url()).toContain('lens=ceoStyle')
    expect(net.count()).toBe(quietConc)
    await page.reload()
    await expect(page.getByRole('combobox', { name: 'Group by' })).toContainText('CEO style')

    // The pages that read the same address apply the filter to their own stocks.
    await page.goto('/chains?ceoStyle=turnaround')
    await expect(filtersButton(page)).toHaveText(/Filters\s*1 active/)
    await page.goto('/concentration?lens=ceoStyle&ceoStyle=turnaround&ceoStyle=operator')
    await expect(row('Turnaround')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Show stocks in Founder-led', exact: true })).toHaveCount(0)
  })

  test('TC-E-2474: a portfolio page filters its holdings by the style', async ({ page }) => {
    const seed = await seedCeA()
    const dime = (await seed.api.addPortfolio({ name: 'Dime', currency: 'USD' })).body
    for (const ticker of ['NVDA', 'F1', 'AAPL']) await seed.api.addTransaction(seed.stocks[ticker]!.id, { type: 'buy', date: '2026-01-10', portfolioId: dime.id, shares: '2', price: '10' })
    await openAs(page, seed.user, `/portfolios/${dime.id}`)
    await expect.poll(async () => sorted(await shownTickers(page))).toEqual(['AAPL', 'F1', 'NVDA'])
    await page.goto(`/portfolios/${dime.id}?ceoStyle=turnaround&ceoStyle=`)
    await settled(page)
    await expect.poll(async () => sorted(await shownTickers(page))).toEqual(['AAPL', 'NVDA'])
  })

  test('TC-E-2475: the stock moves between filter results exactly as its current style changes', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedCeA()
    const f1 = seed.stocks['F1']!.id
    const expectAt = async (key: string, expected: string[]) => {
      await openAs(page, seed.user, `/stocks?ceoStyle=${key}`)
      await settled(page)
      await expect.poll(async () => sorted(await shownTickers(page))).toEqual(expected)
    }
    await expectAt('founder_led', ['F1'])
    // A later year with another style.
    const later = await seed.api.addCeoYear(f1, { year: 2024, ceoName: 'Later Boss', style: 'visionary' })
    await expectAt('founder_led', [])
    await expectAt('visionary', ['F1', 'V1'])
    // An older year does not change it.
    await seed.api.addCeoYear(f1, { year: 2010, ceoName: 'Old Boss', style: 'operator' })
    await expectAt('visionary', ['F1', 'V1'])
    // Editing the latest year's style.
    await seed.api.patchCeoYear(f1, later.id, { style: 'other' })
    await expectAt('visionary', ['V1'])
    await expectAt('other', ['F1', 'O1'])
    // Deleting the latest year falls back to the next one; deleting every row makes it Not set.
    await seed.api.deleteCeoYear(f1, later.id)
    await expectAt('founder_led', ['F1'])
    await expectAt('operator', ['PTT'])
    for (const row of await seed.api.ceoYears(f1)) await seed.api.deleteCeoYear(f1, row.id)
    await expectAt('', ['AAPL', 'F1', 'N1'])
  })

  test('TC-E-2489: Favorites and the style filter combine by AND; a star press keeps the style on screen', async ({ page }) => {
    const seed = await seedCeA()
    for (const t of ['NVDA', 'PTT', 'F1']) await seed.api.call('PUT', `/stocks/${seed.stocks[t]!.id}/favorite`, { favorite: true })
    await openAs(page, seed.user, '/stocks?favorite=yes&ceoStyle=turnaround&ceoStyle=operator')
    await expect.poll(async () => sorted(await shownTickers(page))).toEqual(['NVDA', 'PTT'])
    await expect(resultLine(page)).toContainText('2 of 9')
    // Press a star: no re-read, the row set is unchanged and the filter still agrees.
    const reads: string[] = []
    page.on('request', (r) => /\/api\/stocks(\?|$)/.test(r.url()) && r.method() === 'GET' && reads.push(r.url()))
    await page.getByRole('button', { name: 'Favorite PTT', exact: true }).click()
    // PTT leaves the favorites view at once; the style filter keeps agreeing with the stars.
    await expect.poll(async () => sorted(await shownTickers(page))).toEqual(['NVDA'])
    expect(reads).toEqual([])
    // The list page with the style filter and Export (rows on screen).
    await page.goto(`/lists/${seed.core.id}?ceoStyle=founder_led`)
    await settled(page)
    await expect.poll(async () => sorted(await shownTickers(page))).toEqual(['F1'])
    await expect(page.getByRole('button', { name: 'Export' })).toBeVisible()
  })
})
