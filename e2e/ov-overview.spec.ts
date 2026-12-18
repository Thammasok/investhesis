import { expect, test } from '@playwright/test'
import { overflowOf } from './lib/cash.ts'
import { switchInPlace } from './lib/i18n.ts'
import {
  blockRing,
  byCurrency,
  byPortfolio,
  holdingsTable,
  noticeOf,
  openOverview,
  ownFigure,
  RING_CHUNK,
  ringSvgs,
  rowsOf,
  section,
  seedOvA,
  seedOvB1,
  seedOvC1,
  seedOvC5,
  seedOvD,
  seedOvE2,
  seedOvE3,
  showOverview,
  showPortfolios,
  tabOfPortfolios,
  tickersOf,
  totalOf,
} from './lib/ov.ts'
import { cardOf, menuOf, newDialog, openEdit, pickCurrency } from './lib/pc.ts'
import { apiAs, newUser, openSignedIn, settled, STORAGE_KEY, us } from './lib/sl.ts'
import { applyTheme } from './lib/vcg.ts'

test.use({ locale: 'en-US' })

const dialog = (page: import('@playwright/test').Page) => page.getByRole('dialog')
const cardOfSplit = (page: import('@playwright/test').Page, title: string) =>
  section(page).locator('[data-slot="card"]').filter({ has: page.getByRole('heading', { level: 3, name: title, exact: true }) })

test.describe('the overview of /portfolios', () => {
  test('TC-E-3175: the overview of OV-A shows the figures of the plan on the real stack', async ({ page }) => {
    const seed = await seedOvA()
    await openOverview(page, seed.user)

    // The tab already says Overview, so the section's own heading is for screen readers only (it names the region).
    await expect(section(page).getByRole('heading', { level: 2, name: 'Overview', exact: true })).toHaveClass(/sr-only/)
    await expect(totalOf(page)).toHaveText('฿333,150.00')
    await expect(section(page).getByText('Invested at cost ฿314,150.00 · Cash ฿19,000.00')).toBeVisible()
    // Deviation: the rate is shown as the rate setting shows it (formatRate), `35.00`, not `35.0000`.
    await expect(section(page).getByText('at ฿35.00 per USD')).toBeVisible()
    await expect(ownFigure(page, 'US stocks')).toHaveText('$7,990.00')
    await expect(ownFigure(page, 'Thai stocks')).toHaveText('฿34,500.00')
    await expect(ownFigure(page, 'USD cash')).toHaveText('$100.00')
    await expect(ownFigure(page, 'THB cash')).toHaveText('฿15,500.00')
    await expect(section(page).getByText('3 portfolios · 3 held stocks · 8 trades')).toBeVisible()
    await expect(noticeOf(page)).toHaveText('1 held stock without amounts is not counted.')
    await expect(section(page).getByRole('alert')).toHaveCount(0)

    // The API lists the portfolios in name order, and By portfolio keeps that order (as the cards do).
    expect(await rowsOf(byPortfolio(page))).toEqual([
      ['Dime', '฿175,000.00', '฿3,500.00', '฿178,500.00', '53.6 %'],
      ['Dime THB', '฿34,500.00', '฿5,500.00', '฿40,000.00', '12.0 %'],
      ['Main', '฿104,650.00', '฿10,000.00', '฿114,650.00', '34.4 %'],
    ])
    expect((await rowsOf(byCurrency(page))).map((r) => [r[0], r[3]])).toEqual([
      ['US stocks', '83.9 %'],
      ['Thai stocks', '10.4 %'],
      ['USD cash', '1.1 %'],
      ['THB cash', '4.7 %'],
    ])

    const holdings = holdingsTable(page)
    await expect(holdings).toBeVisible()
    expect(await tickersOf(holdings)).toEqual(['ADBE', 'PTT', 'AAPL'])
    const rows = await rowsOf(holdings)
    expect(rows[0]!.slice(3)).toEqual(['15', '$506.0000', '$7,590.00', '฿265,650.00', '84.6'])
    expect(rows.map((r) => r[7])).toEqual(['84.6', '11.0', '4.5'])
    await expect(holdings.getByText('KO')).toHaveCount(0)
    // The cards are on the other tab: hidden here, shown after the switch.
    await expect(cardOf(page, 'Dime')).toHaveCount(0)
    await showPortfolios(page)
    await expect(cardOf(page, 'Dime')).toBeVisible()
    await expect(cardOf(page, 'Main')).toBeVisible()
    await expect(page.getByText(/across 3 portfolios/)).toHaveCount(0)
  })

  test('TC-E-3176: each card agrees with its row, and a change elsewhere shows after a return, not before', async ({ page }) => {
    const seed = await seedOvA()
    await openOverview(page, seed.user)
    const rows = await rowsOf(byPortfolio(page))
    // Card text carries the invested figure (converted for a USD portfolio) and the Cash line; the table row carries the same.
    const cards: [string, string, string][] = [
      ['Dime', '฿175,000.00', '฿0.00 · $100.00'],
      ['Dime THB', '฿34,500.00', '฿5,500.00 · $0.00'],
      ['Main', '฿104,650.00', '฿10,000.00 · $0.00'],
    ]
    await showPortfolios(page)
    for (const [name, invested, cash] of cards) {
      const card = cardOf(page, name)
      await expect(card).toContainText(invested)
      await expect(card).toContainText(cash)
      expect(rows.find((r) => r[0] === name)![1], `${name} invested`).toBe(invested)
    }

    await showOverview(page)
    // Change the data elsewhere (the API): THB 1,000 cash, USD 200 cash and a buy of AAPL 1 @ 200 in Main.
    const { api, portfolios, stocks } = seed
    await api.fund(portfolios.Main.id, 'THB', '1000', '2026-11-10')
    await api.fund(portfolios.Main.id, 'USD', '200', '2026-11-10')
    await api.call('POST', `/stocks/${stocks.AAPL.id}/transactions`, { type: 'buy', portfolioId: portfolios.Main.id, date: '2026-11-11', shares: '1', price: '200' })
    // The page reads once per visit: still the old figures.
    await expect(totalOf(page)).toHaveText('฿333,150.00')

    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Stocks' }).click()
    await expect(page).toHaveURL(/\/stocks/)
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Portfolios' }).click()
    // Total + 1,000 + 200 x 35; invested + 200 x 35; cash + 1,000 (the buy moves 7,000 from cash to invested).
    await expect(totalOf(page)).toHaveText('฿341,150.00')
    await expect(section(page).getByText('Invested at cost ฿321,150.00 · Cash ฿20,000.00')).toBeVisible()
    await expect(section(page).getByText('3 portfolios · 3 held stocks · 9 trades')).toBeVisible()
    const aapl = (await rowsOf(holdingsTable(page))).find((r) => r[0]!.startsWith('AAPL'))!
    expect(aapl.slice(3, 6)).toEqual(['3', '$200.0000', '$600.00'])
    // The totals of the portfolios still add up to the Total.
    const totals = (await rowsOf(byPortfolio(page))).map((r) => Number(r[3]!.replace(/[^\d.]/g, '')))
    expect(totals.reduce((a, b) => a + b, 0)).toBe(341150)

    await page.reload()
    await expect(totalOf(page)).toHaveText('฿341,150.00')
  })

  test('TC-E-3177: with no rate USD is left out with an alert; setting the rate on the Concentration page brings it back', async ({ page }) => {
    const seed = await seedOvD()
    await openOverview(page, seed.user)
    const alert = section(page).getByRole('alert')
    await expect(alert).toContainText('USD amounts are left out (no USD→THB rate).')
    await expect(totalOf(page)).toHaveText('฿50,000.00')
    await expect(section(page).getByText(/ per USD/)).toHaveCount(0)
    await expect(ownFigure(page, 'US stocks')).toHaveText('$7,990.00 (not counted)')
    await expect(ownFigure(page, 'USD cash')).toHaveText('$100.00 (not counted)')
    // Deviation: a not-counted split row shows "not counted" in the THB cell and "—" for the share.
    expect((await rowsOf(byCurrency(page))).map((r) => r.slice(1))).toEqual([
      ['$7,990.00', 'not counted', '—'],
      ['฿34,500.00', '฿34,500.00', '69.0 %'],
      ['$100.00', 'not counted', '—'],
      ['฿15,500.00', '฿15,500.00', '31.0 %'],
    ])

    // Deviation (R-8): "Set the rate" is a plain link to /concentration; the rate is saved there in the settings dialog.
    const link = alert.getByRole('link', { name: 'Set the rate' })
    await expect(link).toHaveAttribute('href', '/concentration')
    await link.click()
    await expect(page).toHaveURL(/\/concentration/)
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await dialog(page).getByLabel('Exchange rate, THB per 1 USD').fill('35')
    await dialog(page).getByRole('button', { name: 'Save' }).click()
    await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'Settings saved' })).toBeVisible()

    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Portfolios' }).click()
    await expect(totalOf(page)).toHaveText('฿333,150.00')
    await expect(section(page).getByText('at ฿35.00 per USD')).toBeVisible()
    await expect(section(page).getByRole('alert')).toHaveCount(0)
  })

  test('TC-E-3182: the states of the page: no portfolio, the first one, cash only, held without amounts, and one left', async ({ page }) => {
    test.setTimeout(120_000)
    const user = await newUser('e2e-ov-states')
    const api = await apiAs(user)

    // S0: no portfolio is the unchanged empty state.
    await openSignedIn(page, user, '/portfolios')
    await settled(page)
    await expect(page.getByText('No portfolios yet')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Overview' })).toHaveCount(0)

    // S1/S3: the first portfolio, created in the page, brings the Overview with ฿0.00.
    await page.getByRole('button', { name: 'New portfolio' }).first().click()
    await expect(newDialog(page)).toBeVisible()
    await newDialog(page).getByLabel('Name').fill('First')
    await pickCurrency(newDialog(page), 'THB')
    await newDialog(page).getByRole('button', { name: 'Create' }).click()
    await expect(totalOf(page)).toHaveText('฿0.00')
    await expect(section(page).getByText('Nothing to split yet')).toHaveCount(2)
    await expect(holdingsTable(page)).toHaveCount(0)

    // S2: cash only (and a second, empty portfolio).
    const first = (await api.portfolios()).find((p) => p.name === 'First')!
    const second = (await api.addPortfolio({ name: 'Second', currency: 'THB' })).body
    await api.fund(first.id, 'THB', '100')
    await page.reload()
    await expect(totalOf(page)).toHaveText('฿100.00')
    expect((await rowsOf(byPortfolio(page))).map((r) => [r[0], r[4]])).toEqual([['First', '100.0 %'], ['Second', '0.0 %']])
    expect((await rowsOf(byCurrency(page))).map((r) => r[3])).toEqual(['0.0 %', '0.0 %', '0.0 %', '100.0 %'])
    await expect(ringSvgs(page)).toHaveCount(2)
    await expect(section(page).getByText('No stocks held yet.')).toBeVisible()
    await expect(section(page).getByRole('navigation')).toHaveCount(0)

    // S4: a stock held without amounts is noted and counted nowhere.
    await api.stock(us('KO', { name: 'Coca-Cola Company', holding: {} }))
    await page.reload()
    await expect(noticeOf(page)).toHaveText('1 held stock without amounts is not counted.')
    await expect(totalOf(page)).toHaveText('฿100.00')
    await expect(section(page).getByText('No stocks held yet.')).toBeVisible()

    // Deviation: the API refuses to delete the last portfolio (409 last_portfolio), so the empty state cannot come back by deleting.
    // Deleting the second leaves the overview of one portfolio, and the first cannot be deleted.
    await api.clearCash(second.id)
    expect((await api.deletePortfolio(second.id)).status).toBeLessThan(300)
    await api.clearCash(first.id)
    expect((await api.deletePortfolio(first.id)).status).toBe(409)
    await page.reload()
    await expect(section(page).getByText('1 portfolio · 0 held stocks · 0 trades')).toBeVisible()
  })

  test('TC-E-3183: a ring chunk that cannot load keeps both tables, and Try again draws the rings', async ({ page }) => {
    const seed = await seedOvA()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await blockRing(page)
    await openOverview(page, seed.user, { rings: false })
    await expect(section(page).getByText('The chart could not load.')).toHaveCount(2)
    await expect(section(page).getByRole('button', { name: 'Try again' })).toHaveCount(2)
    const before = { portfolio: await rowsOf(byPortfolio(page)), currency: await rowsOf(byCurrency(page)) }
    await expect(totalOf(page)).toHaveText('฿333,150.00')

    await page.unroute(RING_CHUNK)
    // Each box has its own Try again; one press per box.
    for (let i = 0; i < 2; i++) await section(page).getByRole('button', { name: 'Try again' }).first().click()
    await expect(ringSvgs(page)).toHaveCount(2)
    await expect(section(page).getByText('The chart could not load.')).toHaveCount(0)
    expect({ portfolio: await rowsOf(byPortfolio(page)), currency: await rowsOf(byCurrency(page)) }).toEqual(before)
    expect(errors).toEqual([])
  })

  test('TC-E-3184: nine portfolios fold one into Other, fifty fold 42; the table keeps every row and the page does not scroll sideways', async ({ page }) => {
    test.setTimeout(120_000)
    const nine = await seedOvE2()
    await openOverview(page, nine.user)
    expect((await rowsOf(byPortfolio(page))).map((r) => r[4])).toEqual(['20.0 %', '17.8 %', '15.6 %', '13.3 %', '11.1 %', '8.9 %', '6.7 %', '4.4 %', '2.2 %'])
    const card9 = cardOfSplit(page, 'By portfolio')
    const other9 = card9.getByRole('button', { name: /^Other/ })
    await expect(other9).toContainText('Other (1 portfolio)')
    await expect(other9).toContainText('2.2 %')
    await expect(other9).toHaveAttribute('aria-expanded', 'false')
    await other9.click()
    await expect(other9).toHaveAttribute('aria-expanded', 'true')
    await expect(card9.locator('ul li')).toHaveCount(1)
    await expect(card9.locator('ul li').first()).toContainText('E9')
    expect(await overflowOf(page)).toBeLessThanOrEqual(0)

    const fifty = await seedOvE3()
    await openOverview(page, fifty.user)
    expect(await byPortfolio(page).locator('tbody > tr').count()).toBe(50)
    const card50 = cardOfSplit(page, 'By portfolio')
    const other50 = card50.getByRole('button', { name: /^Other/ })
    await expect(other50).toContainText('Other (42 portfolios)')
    await expect(other50).toContainText('70.8 %')
    await other50.click()
    await expect(card50.locator('ul li')).toHaveCount(42)
    expect(await overflowOf(page)).toBeLessThanOrEqual(0)
    await expect(totalOf(page)).toHaveText('฿1,275.00')
  })

  test('TC-E-3192: rounding on the real stack: 12.25 and 87.75 round half up, the average cost has 4 places, and THB 34,528.105 shows ฿34,528.11', async ({ page }) => {
    const b1 = await seedOvB1()
    await openOverview(page, b1.user)
    await expect(totalOf(page)).toHaveText('฿10,000.00')
    expect((await rowsOf(byPortfolio(page))).map((r) => [r[0], r[4]])).toEqual([['A', '12.3 %'], ['B', '87.8 %']])
    // The ticker cell also names the portfolio under the ticker, so the tickers are read from the links.
    expect(await tickersOf(holdingsTable(page))).toEqual(['YBB', 'XAA'])
    expect((await rowsOf(holdingsTable(page))).map((r) => r[7])).toEqual(['87.8', '12.3'])

    const c1 = await seedOvC1()
    await openOverview(page, c1.user)
    const z = (await rowsOf(holdingsTable(page)))[0]!
    expect(z.slice(3, 6)).toEqual(['2', '฿1.0002', '฿2.00'])

    const c5 = await seedOvC5()
    await openOverview(page, c5.user)
    await expect(totalOf(page)).toHaveText('฿34,528.11')
    const w = (await rowsOf(holdingsTable(page)))[0]!
    expect(w.slice(3)).toEqual(['1,000', '$1.0000', '$1,000.00', '฿34,528.11', '100.0'])
  })

  test('TC-E-3196: visiting, sorting, expanding and switching language and theme raises no error, warning or failed request', async ({ page }) => {
    const seed = await seedOvA()
    const problems: string[] = []
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') problems.push(`console ${m.type()}: ${m.text()}`)
    })
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
    page.on('response', (r) => {
      if (r.status() >= 400 && new URL(r.url()).pathname.startsWith('/api/')) problems.push(`${r.status()} ${r.url()}`)
    })
    page.on('requestfailed', (r) => problems.push(`failed ${r.url()}`))
    await openOverview(page, seed.user)
    await holdingsTable(page).getByRole('button', { name: 'Sort by Ticker' }).click()
    await expect(page).toHaveURL(/sort=ticker/)
    await holdingsTable(page).getByRole('button', { name: 'Show portfolios of ADBE' }).click()
    await expect(holdingsTable(page).getByRole('button', { name: 'Hide portfolios of ADBE' })).toBeVisible()
    await switchInPlace(page, 'th')
    await applyTheme(page, 'dark')
    await switchInPlace(page, 'en')
    await applyTheme(page, 'light')
    await expect(totalOf(page)).toHaveText('฿333,150.00')
    expect(problems).toEqual([])
  })

  test('TC-E-3197: /stocks does not load the overview or the ring; /portfolios loads the route once and the ring after it; a second visit loads nothing', async ({ page }) => {
    const seed = await seedOvA()
    const urls: string[] = []
    page.on('request', (r) => urls.push(new URL(r.url()).pathname))
    await openSignedIn(page, seed.user, '/stocks')
    await settled(page)
    expect(urls.filter((u) => /portfolios\/overview\/|portfolio-ring/.test(u))).toEqual([])

    const nav = page.getByRole('navigation', { name: 'Main' })
    const mark = urls.length
    await nav.getByRole('link', { name: 'Portfolios' }).click()
    await expect(section(page)).toBeVisible()
    await expect(ringSvgs(page)).toHaveCount(2)
    await settled(page)
    const first = urls.slice(mark)
    const overviewAt = first.findIndex((u) => /portfolios\/overview\/overview-section/.test(u))
    const ringAt = first.findIndex((u) => /components\/ring\/portfolio-ring/.test(u))
    expect(overviewAt, 'the overview code loads with the route').toBeGreaterThanOrEqual(0)
    expect(ringAt, 'the ring loads after the overview code').toBeGreaterThan(overviewAt)
    expect(first.filter((u) => /portfolios\/overview\/overview-section/.test(u))).toHaveLength(1)
    expect(first.filter((u) => /components\/ring\/portfolio-ring/.test(u))).toHaveLength(1)

    await nav.getByRole('link', { name: 'Stocks' }).click()
    await expect(page).toHaveURL(/\/stocks/)
    const again = urls.length
    await nav.getByRole('link', { name: 'Portfolios' }).click()
    await expect(ringSvgs(page)).toHaveCount(2)
    await settled(page)
    expect(urls.slice(again).filter((u) => /\.(tsx?|css)$/.test(u))).toEqual([])
  })

  test('TC-E-3198: the cards still create, rename and delete, and the overview follows after the next read', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedOvA()
    await openOverview(page, seed.user)
    await expect(section(page).getByText('3 portfolios · 3 held stocks · 8 trades')).toBeVisible()

    await showPortfolios(page)
    await page.getByRole('button', { name: 'New portfolio' }).first().click()
    await newDialog(page).getByLabel('Name').fill('Nova')
    await pickCurrency(newDialog(page), 'USD')
    await newDialog(page).getByRole('button', { name: 'Create' }).click()
    await expect(cardOf(page, 'Nova')).toBeVisible()
    await page.reload()
    await showOverview(page)
    await expect(section(page).getByText('4 portfolios · 3 held stocks · 8 trades')).toBeVisible()
    await expect(byPortfolio(page).getByRole('link', { name: 'Nova', exact: true })).toBeVisible()

    await showPortfolios(page)
    const edit = await openEdit(page, 'Nova')
    await edit.getByLabel('Name').fill('Nova Two')
    await edit.getByRole('button', { name: 'Save' }).click()
    await expect(cardOf(page, 'Nova Two')).toBeVisible()
    await page.reload()
    await showOverview(page)
    await expect(byPortfolio(page).getByRole('link', { name: 'Nova Two' })).toBeVisible()

    await showPortfolios(page)
    await menuOf(page, 'Nova Two').click()
    await page.getByRole('menuitem', { name: /Delete…/ }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    // The open dialog hides the page from the accessibility tree, so wait for it to go before counting cards.
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'Deleted Nova Two' })).toBeVisible()
    await expect(cardOf(page, 'Nova Two')).toHaveCount(0)
    await page.reload()
    await showOverview(page)
    await expect(section(page).getByText('3 portfolios · 3 held stocks · 8 trades')).toBeVisible()

    // The detail page and its Weights ring (on the shared fold) still work.
    await showPortfolios(page)
    await cardOf(page, 'Dime').getByRole('link', { name: /View/ }).click()
    await page.getByRole('tab', { name: 'Weights' }).click()
    await expect(page.getByRole('figure').locator('svg.recharts-surface')).toBeVisible()
  })

  test('TC-E-3317: the page has an Overview tab and a Portfolios tab; Overview is the default, the choice is in the address and a reload keeps it', async ({ page }) => {
    const seed = await seedOvA()
    await openOverview(page, seed.user)
    await expect(page.getByRole('tablist', { name: 'Portfolio sections' }).getByRole('tab')).toHaveText(['Overview', 'Portfolios'])
    await expect(tabOfPortfolios(page, 'Overview')).toHaveAttribute('aria-selected', 'true')
    // Overview shows the figures and no card; the section's own heading is for screen readers only.
    await expect(section(page).getByRole('heading', { level: 2, name: 'Overview', exact: true })).toHaveClass(/sr-only/)
    await expect(cardOf(page, 'Dime')).toHaveCount(0)
    await expect(page).not.toHaveURL(/tab=/)

    await showPortfolios(page)
    await expect(page).toHaveURL(/\/portfolios\?tab=portfolios$/)
    await expect(cardOf(page, 'Dime')).toBeVisible()
    await expect(section(page)).toHaveCount(0)
    await page.reload()
    await expect(tabOfPortfolios(page, 'Portfolios')).toHaveAttribute('aria-selected', 'true')
    await expect(cardOf(page, 'Main')).toBeVisible()

    // Back to Overview drops tab from the address.
    await showOverview(page)
    await expect(page).toHaveURL(/\/portfolios$/)
    await expect(totalOf(page)).toHaveText('฿333,150.00')
  })

  test('TC-E-3199: without a session the page is the sign-in page, never a partial overview', async ({ page }) => {
    const seed = await seedOvA()
    await openOverview(page, seed.user)
    await page.evaluate((key) => localStorage.removeItem(key), STORAGE_KEY)
    await page.reload()
    await expect(page).toHaveURL(/\/auth\/sign-in/)
    await expect(page.getByRole('heading', { name: 'Overview' })).toHaveCount(0)
    await expect(page.getByText('฿333,150.00')).toHaveCount(0)
  })
})
