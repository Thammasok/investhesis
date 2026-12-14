import { expect, test } from '@playwright/test'
import { accountButton, apiCalls, percentile, recordRequests } from './lib/i18n.ts'
import { apiAs, newUser, openSignedIn, settled, th, us } from './lib/sl.ts'
import { MAX_WAIT_MS, waitForQuietMachine } from './lib/quiet.ts'

// Measure on a quiet machine: other processes on the performance cores doubled every figure (lib/quiet.ts).
test.beforeAll(async () => {
  test.setTimeout(MAX_WAIT_MS + 60_000)
  await waitForQuietMachine('ut-perf')
})

// ui-theme v1.0 T-005 (TC-E-1864). Like i18n-perf.spec.ts this is a wall-clock measurement: it is in the `final` project
// (FINAL_SPECS in lib/projects.ts), which runs on one worker after every other test, so no busy neighbour shares the interval.
// A wrong locator should fail in seconds, not wait out the test timeout.
test.use({ locale: 'en-US', colorScheme: 'dark', actionTimeout: 15_000 })

test('TC-E-1864: 30 switches on 50 stocks repaint in a p95 of 100 ms and send 30 saves and no other request', async ({ page }) => {
  test.setTimeout(420_000)
  const user = await newUser('e2e-ut-perf')
  const api = await apiAs(user)
  const sectors = ['Energy', 'Financials', 'Utilities', 'Materials', 'Industrials']
  for (let i = 0; i < 25; i++) await api.stock(us(`U${String(i).padStart(2, '0')}`, { gicsSector: sectors[i % 5], style: 'Growth', size: 'Large' }))
  for (let i = 0; i < 25; i++) await api.stock(th(`T${String(i).padStart(2, '0')}`, { gicsSector: sectors[i % 5], setIndustryGroup: 'Resources' }))
  await openSignedIn(page, user, '/stocks')
  await settled(page)
  await expect(page.locator('tbody tr')).toHaveCount(50)
  const requests = recordRequests(page)
  const before = requests.length
  await accountButton(page).click()

  // Light, Dark, Light, System (the OS is dark, so System is dark): every pick differs from the one before, so each is saved.
  const cycle = ['Light', 'Dark', 'Light', 'System'] as const
  const wants = { Light: false, Dark: true, System: true } as const
  const timings: number[] = []
  for (let i = 0; i < 30; i++) {
    const choice = cycle[i % cycle.length]!
    const item = page.getByRole('menuitemradio', { name: choice, exact: true })
    await expect(item).toBeVisible()
    // The stopwatch starts at the pointer event of the click and stops at the first frame after <html> and the table show the new scheme.
    await page.evaluate((dark) => {
      const w = window as unknown as { __t: Promise<number> }
      w.__t = new Promise<number>((resolve) => {
        let t0 = 0
        document.addEventListener('pointerdown', () => void (t0 = t0 || performance.now()), { capture: true, once: true })
        const done = () => {
          const root = document.documentElement
          if (t0 && root.classList.contains('dark') === dark && root.style.colorScheme === (dark ? 'dark' : 'light') && !root.classList.contains('theme-switching')) {
            observer.disconnect()
            requestAnimationFrame(() => resolve(performance.now() - t0))
          }
        }
        const observer = new MutationObserver(done)
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] })
        // The first choice may already match the scheme on screen (System with a dark OS after Dark): resolve on the click itself then.
        document.addEventListener('click', () => requestAnimationFrame(() => requestAnimationFrame(done)), { capture: true, once: true })
      })
    }, wants[choice])
    await item.click()
    timings.push(await page.evaluate(() => (window as unknown as { __t: Promise<number> }).__t))
    await expect(item).toBeChecked()
  }
  await expect.poll(() => apiCalls(requests.slice(before)).filter((c) => c === 'PATCH /settings').length).toBe(30)
  await settled(page)

  const p95 = percentile(timings, 0.95)
  console.log(`TC-E-1864 switch timing over ${timings.length} switches: median ${percentile(timings, 0.5).toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, max ${Math.max(...timings).toFixed(1)} ms`)
  expect(timings).toHaveLength(30)
  expect(p95).toBeLessThanOrEqual(100)
  expect(apiCalls(requests.slice(before))).toEqual(Array(30).fill('PATCH /settings'))
})
