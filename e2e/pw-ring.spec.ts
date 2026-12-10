import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { apiAs, newUser } from './lib/sl.ts'
import { centreOf, legendOf, openPw, ringCard, seedPwA } from './lib/pw.ts'

test.use({ locale: 'en-US' })

const TOP = ['NVDA', 'PTT', 'AAPL', 'CPALL', 'MSFT', 'AOT', 'AMD', 'SCB']

test.describe('portfolio weights ring', () => {
  test('TC-E-2200: the ring and legend show the exact figures of PW-A', async ({ page }) => {
    const { user, portfolios } = await seedPwA()
    await openPw(page, user, `/portfolios/${portfolios.Dime.id}?tab=weights`)
    await expect(centreOf(page)).toContainText('฿4,940.50')
    await expect(centreOf(page)).toContainText('11 stocks')
    const links = legendOf(page).getByRole('link')
    await expect(links).toHaveCount(8)
    const names = await links.evaluateAll((els) => els.map((e) => e.textContent ?? ''))
    expect(names.map((t) => t.split(' ')[0])).toEqual(TOP)
    expect(names[0]).toContain('28.3 %') // 1,400 / 4,940.50 (each THB stock's cost includes its 1.50 fee)
    const other = ringCard(page).getByRole('button', { name: /^Other/ })
    await expect(other).toContainText('Other (3 stocks)')
    await expect(other).toContainText('3.8 %') // 184.50 / 4,940.50 is 3.7, but Other is 100.0 minus the eight shown (FR-003)
    await other.click()
    await expect(ringCard(page).getByRole('list', { name: 'Stocks in Other' }).getByRole('link')).toHaveCount(3)
    // The shown tenths add up to exactly 100.0.
    const tenths = [...names, (await other.textContent()) ?? ''].map((t) => Math.round(Number(/(\d+\.\d) %/.exec(t)?.[1]) * 10))
    expect(tenths.reduce((a, b) => a + b, 0)).toBe(1000)
    await expect(ringCard(page).getByRole('note')).toHaveCount(0)
  })

  test('TC-E-2200: the weights match the holdings table', async ({ page }) => {
    const { user, portfolios } = await seedPwA()
    await openPw(page, user, `/portfolios/${portfolios.Dime.id}`)
    const table = page.getByRole('table', { name: 'Stocks held in Dime' })
    const nvdaRow = table.getByRole('row').filter({ hasText: 'NVDA' })
    await expect(nvdaRow).toContainText('28.3')
    await page.getByRole('tab', { name: 'Weights' }).click()
    await expect(legendOf(page).getByRole('link').first()).toContainText('28.3 %')
  })

  test('TC-E-2201: legend focus and hover drive the active slice and the centre, and the chart has no tab stop', async ({ page }) => {
    const { user, portfolios } = await seedPwA()
    await openPw(page, user, `/portfolios/${portfolios.Dime.id}?tab=weights`)
    const first = legendOf(page).getByRole('link').first()
    const total = await centreOf(page).innerText()
    await first.focus()
    await expect(centreOf(page)).toContainText('NVDA')
    await expect(centreOf(page)).toContainText('28.3 %')
    await expect(page.getByTestId('ring-live')).toContainText('NVDA')
    await first.blur()
    await expect.poll(() => centreOf(page).innerText()).toBe(total)
    await legendOf(page).getByRole('link').nth(1).hover()
    await expect(centreOf(page)).toContainText('PTT')
    expect(await ringCard(page).getByRole('figure').locator('svg [tabindex="0"], svg[tabindex="0"]').count()).toBe(0)
  })

  test('TC-E-2202: search, filters and the holdings sort leave the ring alone and send no request', async ({ page }) => {
    const { user, portfolios } = await seedPwA()
    await openPw(page, user, `/portfolios/${portfolios.Dime.id}`)
    await page.getByRole('tab', { name: 'Weights' }).click()
    const ring = await legendOf(page).innerText()
    await page.getByRole('tab', { name: 'Stocks' }).click()
    const requests: string[] = []
    page.on('request', (r) => r.url().includes('/api/') && requests.push(r.url()))
    await page.getByRole('searchbox').fill('nvda')
    await expect(page.getByRole('table', { name: 'Stocks held in Dime' }).getByRole('row')).toHaveCount(2)
    await page.getByRole('table', { name: 'Stocks held in Dime' }).getByRole('button', { name: /Sort by Weight/ }).click()
    expect(requests).toEqual([])
    await page.getByRole('tab', { name: 'Weights' }).click()
    expect(await legendOf(page).innerText()).toBe(ring)
  })

  test('TC-E-2205: no rate, sold-out and empty portfolios', async ({ page }) => {
    const seed = await seedPwA({ rate: false })
    const { user, portfolios } = seed
    await openPw(page, user, `/portfolios/${portfolios.Dime.id}?tab=weights`)
    await expect(ringCard(page).getByRole('note')).toContainText('NVDA')
    await expect(ringCard(page).getByRole('note')).toContainText('AMD')
    await expect(legendOf(page).getByRole('link')).toHaveCount(7)
    await openPw(page, user, `/portfolios/${portfolios.Greenbacks.id}?tab=weights`)
    await expect(ringCard(page).getByRole('note')).toContainText('GRN')
    await expect(ringCard(page).getByRole('figure')).toHaveCount(0)
    await openPw(page, user, `/portfolios/${portfolios.Sold.id}`)
    await expect(page.getByText('Nothing held in Sold')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Weights' })).toHaveCount(0)
    await openPw(page, user, `/portfolios/${portfolios.Empty.id}`)
    await expect(page.getByText('Nothing held in Empty')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Weights' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Trades' })).toHaveCount(0)
  })

  test('TC-E-2206: a failed ring chunk keeps the legend and Try again draws the ring', async ({ page }) => {
    const { user, portfolios } = await seedPwA()
    const blockChunk = (route: import('@playwright/test').Route) => route.abort()
    await page.route(/components\/ring\/portfolio-ring\.tsx/, blockChunk)
    await openPw(page, user, `/portfolios/${portfolios.Dime.id}?tab=weights`)
    await expect(ringCard(page).getByText('The chart could not load.')).toBeVisible()
    await expect(legendOf(page).getByRole('link')).toHaveCount(8)
    await page.unroute(/components\/ring\/portfolio-ring\.tsx/, blockChunk)
    await ringCard(page).getByRole('button', { name: 'Try again' }).click()
    await expect(ringCard(page).getByRole('figure').locator('svg.recharts-surface')).toBeVisible()
  })

  test("TC-E-2213: the page reads no trade list, the endpoint logs no trade text and another user's portfolio is not found", async ({ page }) => {
    const { user, portfolios } = await seedPwA()
    const requests: string[] = []
    page.on('request', (r) => requests.push(r.url()))
    await openPw(page, user, `/portfolios/${portfolios.Dime.id}?tab=weights`)
    expect(requests.filter((u) => /\/portfolios\/[^/]+\/transactions/.test(u))).toEqual([])
    expect((await (await apiAs(user)).call('GET', `/portfolios/${portfolios.Dime.id}/transactions`)).status).toBe(200)
    const other = await apiAs(await newUser('e2e-pw-other'))
    expect((await other.call('GET', `/portfolios/${portfolios.Dime.id}/transactions`)).status).toBe(404)
    await page.waitForTimeout(500)
    const log = readFileSync(join(__dirname, '.output/dev-server.log'), 'utf8')
    expect(log).not.toContain('PW-SENTINEL-NOTE-2213')
  })
})
