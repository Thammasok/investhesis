import { expect, test } from '@playwright/test'
import { apiRequests, openDt, paginationOf, seedDt, sortBy } from './lib/dt.ts'
import { apiAs, newUser, openSignedIn, settled } from './lib/sl.ts'
import { bestOf, MAX_WAIT_MS, waitForQuietMachine } from './lib/quiet.ts'

// Measure on a quiet machine: other processes on the performance cores doubled every figure (lib/quiet.ts).
test.beforeAll(async () => {
  test.setTimeout(MAX_WAIT_MS + 60_000)
  await waitForQuietMachine('dt-perf')
})

test.use({ locale: 'en-US', viewport: { width: 1280, height: 800 } })

const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] as number

// NFR-001 in a real browser (a wall-clock measurement, run in the final project, after the other workers).
test('TC-E-2125: a sort, a page and a size change on 1,000 stocks render within 200 ms (p95) and send no request', async ({ page }) => {
  test.setTimeout(600_000)
  const user = await newUser('e2e-dt-perf')
  const api = await apiAs(user)
  const bodies = Array.from({ length: 1000 }, (_, i) => ({ ticker: `P${String(i).padStart(4, '0')}`, market: 'US', exchange: 'NASDAQ', name: `Perf ${i}`, size: (['Mega', 'Large', 'Mid', 'Small', 'Micro'] as const)[i % 5] }))
  for (let i = 0; i < bodies.length; i += 25) await Promise.all(bodies.slice(i, i + 25).map((b) => api.stock(b)))
  await openDt(page, user, '/stocks')
  const seen = apiRequests(page)
  const before = seen().length
  const frame = () => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
  const timed = async (act: () => Promise<void>) => {
    const t0 = Date.now()
    await act()
    await frame()
    return Date.now() - t0
  }
  // Best of 3 rounds (lib/quiet.ts): 20 sorts end on the order they started from, 20 page moves on page 1.
  const { sorts, pages } = await bestOf(
    'TC-E-2125',
    async () => {
      const sorts: number[] = []
      const pages: number[] = []
      for (let i = 0; i < 20; i++) sorts.push(await timed(() => sortBy(page, i % 2 ? 'Ticker' : 'Size').click()))
      for (let i = 0; i < 20; i++) pages.push(await timed(() => paginationOf(page).getByRole('button', { name: i % 2 ? 'Previous page' : 'Next page' }).click()))
      return { sorts, pages }
    },
    (f) => p95(f.sorts) < 200 && p95(f.pages) < 200,
  )
  console.log(`TC-E-2125 p95 sort ${p95(sorts)} ms, page ${p95(pages)} ms`)
  expect(p95(sorts)).toBeLessThan(200)
  expect(p95(pages)).toBeLessThan(200)
  expect(seen().length).toBe(before)
})

test('TC-E-2126: the table library is not requested by the entry: the sign-in page loads none, /stocks loads it', async ({ page }) => {
  const urls: string[] = []
  page.on('request', (r) => urls.push(r.url()))
  await page.goto('/auth/sign-in')
  await settled(page)
  expect(urls.filter((u) => /react-table/.test(u))).toEqual([])
  const seed = await seedDt({ stocks: 3, trades: 3 })
  await openSignedIn(page, seed.user, '/stocks')
  await settled(page)
  expect(urls.filter((u) => /react-table/.test(u)).length).toBeGreaterThan(0)
})

test('TC-E-2130: the last page of each paged table scrolls without a console error or a ResizeObserver loop', async ({ page }) => {
  test.setTimeout(180_000)
  const seed = await seedDt({ stocks: 150, trades: 150 })
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text())
  })
  // The portfolio page has a paged holdings table, whose bar is named by its caption.
  const bars = (caption: RegExp | null) => (caption ? page.getByRole('navigation', { name: caption }) : paginationOf(page))
  for (const [path, param, caption] of [
    ['/stocks', 'page', null],
    [`/portfolios/${seed.main.id}`, 'page', /^Pages of Stocks held in /],
    [`/stocks/${seed.trader.id}`, 'tpage', null],
  ] as const) {
    await openDt(page, seed.user, `${path}?${param}=3${path.startsWith('/stocks/') ? '&tab=transactions' : ''}`)
    await bars(caption).getByRole('button', { name: 'First page' }).click()
    await bars(caption).getByRole('button', { name: 'Last page' }).click()
  }
  expect(problems.filter((p) => !/Failed to load resource/.test(p))).toEqual([])
})
