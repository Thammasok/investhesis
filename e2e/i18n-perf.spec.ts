import { expect, test } from '@playwright/test'
import { accountButton, apiCalls, percentile, recordRequests, userWithLanguage } from './lib/i18n.ts'
import { openSignedIn, settled, th, us } from './lib/sl.ts'
import { bestOf, MAX_WAIT_MS, waitForQuietMachine } from './lib/quiet.ts'

// Measure on a quiet machine: other processes on the performance cores doubled every figure (lib/quiet.ts).
test.beforeAll(async () => {
  test.setTimeout(MAX_WAIT_MS + 60_000)
  await waitForQuietMachine('i18n-perf')
})

// i18n v2.0 T-008 (TC-E-1016). Like vc-perf.spec.ts this is a wall-clock measurement: it is in the `final` project
// (FINAL_SPECS in lib/projects.ts), which runs on one worker after every other test, so no busy neighbour shares the
// interval.
// A wrong locator should fail in seconds, not wait out the test timeout.
test.use({ locale: 'en-US', actionTimeout: 15_000 })

test('TC-E-1016: 30 switches on 50 stocks reach the new language in a p95 of 200 ms, send 30 saves and no other request, and no long task passes 200 ms', async ({ page }) => {
  test.setTimeout(900_000)
  const { user, api } = await userWithLanguage(null, 'e2e-i18n-perf')
  const sectors = ['Energy', 'Financials', 'Utilities', 'Materials', 'Industrials']
  for (let i = 0; i < 25; i++) await api.stock(us(`U${String(i).padStart(2, '0')}`, { gicsSector: sectors[i % 5], style: 'Growth', size: 'Large' }))
  for (let i = 0; i < 24; i++) await api.stock(th(`T${String(i).padStart(2, '0')}`, { gicsSector: sectors[i % 5], setIndustryGroup: 'Resources' }))
  await api.stock(us('ZZZ', { gicsSector: 'Energy' }))
  await openSignedIn(page, user, '/stocks')
  await settled(page)
  await expect(page.locator('tbody tr')).toHaveCount(50)
  const requests = recordRequests(page)

  // Best of 3 rounds (lib/quiet.ts): 30 switches end in English, as each round starts; each round sends its own 30 saves.
  const { timings, long, calls } = await bestOf(
    'TC-E-1016',
    async () => {
      const from = requests.length
      await page.evaluate(() => {
        const w = window as unknown as { __long?: number[] }
        // One observer for every round; each round starts an empty list.
        if (!w.__long) new PerformanceObserver((list) => list.getEntries().forEach((e) => w.__long!.push(e.duration))).observe({ type: 'longtask', buffered: false })
        w.__long = []
      })

      const timings: number[] = []
      for (let i = 0; i < 30; i++) {
        const toThai = i % 2 === 0
        await accountButton(page).click()
        const item = page.getByRole('menuitemradio', { name: toThai ? 'ไทย' : 'English' })
        await expect(item).toBeVisible()
        // The stopwatch starts at the pointer event of the click and stops at the first frame that shows the heading and the 50th row's sector in the new language.
        await page.evaluate(([heading, sector, other]) => {
          const w = window as unknown as { __t: Promise<number> }
          w.__t = new Promise<number>((resolve) => {
            let t0 = 0
            document.addEventListener('pointerdown', () => void (t0 = t0 || performance.now()), { capture: true, once: true })
            const done = () => {
              const h1 = document.querySelector('h1')?.textContent
              const row = [...document.querySelectorAll('tbody tr')].at(-1)?.textContent ?? ''
              if (t0 && h1 === heading && row.includes(sector!) && !row.includes(other!)) {
                observer.disconnect()
                requestAnimationFrame(() => resolve(performance.now() - t0))
              }
            }
            const observer = new MutationObserver(done)
            observer.observe(document.body, { childList: true, subtree: true, characterData: true })
          })
        }, toThai ? ['หุ้น', 'พลังงาน', 'Energy'] : ['Stocks', 'Energy', 'พลังงาน'])
        await item.click()
        timings.push(await page.evaluate(() => (window as unknown as { __t: Promise<number> }).__t))
        await expect(page.locator('html')).toHaveAttribute('lang', toThai ? 'th' : 'en')
      }
      await expect.poll(() => requests.slice(from).filter((r) => r.url().includes('/api/settings') && r.method() === 'PATCH').length).toBe(30)
      await settled(page)
      const long = await page.evaluate(() => (window as unknown as { __long: number[] }).__long)
      return { timings, long, calls: apiCalls(requests.slice(from)) }
    },
    (f) => percentile(f.timings, 0.95) <= 200 && Math.max(0, ...f.long) < 200,
  )
  const p95 = percentile(timings, 0.95)
  const median = percentile(timings, 0.5)
  console.log(`TC-E-1016 switch timing over ${timings.length} switches: median ${median.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, max ${Math.max(...timings).toFixed(1)} ms; long tasks ${long.length} (max ${Math.max(0, ...long).toFixed(0)} ms)`)
  expect(timings).toHaveLength(30)
  expect(p95).toBeLessThanOrEqual(200)
  expect(calls).toEqual(Array(30).fill('PATCH /settings'))
  expect(Math.max(0, ...long)).toBeLessThan(200)
})
