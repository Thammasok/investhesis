import { expect, test, type Request } from '@playwright/test'
import { apiAs, newUser, openSignedIn, settled, us } from './lib/sl.ts'
import { graphRegion, relApi, relSwitch, ZONE } from './lib/sr.ts'
import { MAX_WAIT_MS, waitForQuietMachine } from './lib/quiet.ts'

// Measure on a quiet machine: other processes on the performance cores doubled every figure (lib/quiet.ts).
test.beforeAll(async () => {
  test.setTimeout(MAX_WAIT_MS + 60_000)
  await waitForQuietMachine('sr-perf')
})

test.use({ timezoneId: ZONE, locale: 'en-US' })
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] as number
const EDGES = 300

test('TC-E-1514: drawing 300 relations among 60 stocks takes under 300 ms and the switch sends no request', async ({ page }) => {
  test.setTimeout(300_000)
  const user = await newUser('e2e-sr-perf')
  const api = await apiAs(user)
  const rel = relApi(api)
  const stocks: Awaited<ReturnType<typeof api.stock>>[] = []
  for (let i = 0; i < 60; i++) stocks.push(await api.stock(us(`P${String(i).padStart(2, '0')}`, { name: `Perf ${i}`, valueChain: 'Big chain', chainPosition: (['Upstream', 'Midstream', 'Downstream'] as const)[i % 3] })))
  const pairs: [number, number][] = []
  for (let from = 0; pairs.length < EDGES; from++) for (const step of [1, 2, 3, 4, 5]) if (pairs.length < EDGES) pairs.push([from % 60, (from + step) % 60])
  for (let i = 0; i < pairs.length; i += 10)
    await Promise.all(pairs.slice(i, i + 10).map(([a, b]) => rel.add('supplies', { stockId: stocks[a]!.id }, { stockId: stocks[b]!.id })))
  expect((await rel.all()).relations).toHaveLength(EDGES)

  await openSignedIn(page, user, '/chains?view=graph')
  await expect(graphRegion(page)).toBeVisible()
  await settled(page)
  const requests: Request[] = []
  page.on('request', (r) => /\/api\//.test(r.url()) && requests.push(r))

  const samples: number[] = []
  for (let i = 0; i < 5; i++) {
    await page.evaluate((count) => {
      const w = window as unknown as { __elapsed: Promise<number> }
      w.__elapsed = new Promise<number>((resolve) => {
        let t0 = 0
        document.addEventListener('pointerdown', () => { if (t0 === 0) t0 = performance.now() }, { capture: true, once: true })
        const tick = () => {
          if (t0 !== 0 && document.querySelectorAll('.react-flow__edge.rel-supplies').length >= count) requestAnimationFrame(() => resolve(performance.now() - t0))
          else requestAnimationFrame(tick)
        }
        tick()
      })
    }, EDGES)
    await relSwitch(page).click()
    samples.push(await page.evaluate(() => (window as unknown as { __elapsed: Promise<number> }).__elapsed))
    await relSwitch(page).click()
    await expect(page.locator('.react-flow__edge.rel-supplies')).toHaveCount(0)
  }
  console.log(`TC-E-1514 draw ${EDGES} relations: ${samples.map((s) => s.toFixed(0)).join(', ')} ms, median ${median(samples).toFixed(0)} ms`)
  expect(median(samples)).toBeLessThan(300)
  expect(requests.map((r) => `${r.method()} ${new URL(r.url()).pathname}`)).toEqual([])
})
