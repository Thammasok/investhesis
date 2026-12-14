import { expect, test, type Page, type Request } from '@playwright/test'
import { closeSheet, openSheet, pick, searchBox } from './lib/sfe.ts'
import { newUser, openSignedIn, settled } from './lib/sl.ts'
import { chainIdOf, pickScope, seedBigChains, ZONE } from './lib/vc.ts'
import { box, gpick, gview, openGraph, seedVcgE, viewMode, waitFit } from './lib/vcg.ts'
import { MAX_WAIT_MS, waitForQuietMachine } from './lib/quiet.ts'

// Measure on a quiet machine: other processes on the performance cores doubled every figure (lib/quiet.ts).
test.beforeAll(async () => {
  test.setTimeout(MAX_WAIT_MS + 60_000)
  await waitForQuietMachine('vcg-perf')
})

test.use({ timezoneId: ZONE })
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] as number

/**
 * Arms an in-page stopwatch: it starts at the next pointer or key event and stops, after a frame, when the page
 * shows `title` drawn with `stocks` stock nodes. Returns a function that reads the elapsed milliseconds.
 */
async function arm(page: Page, title: string, stocks: number) {
  await page.evaluate(
    ([name, count]) => {
      const w = window as unknown as { __elapsed: Promise<number> }
      w.__elapsed = new Promise<number>((resolve) => {
        let t0 = 0
        const start = () => {
          if (t0 === 0) t0 = performance.now()
        }
        for (const type of ['pointerdown', 'keydown', 'input']) document.addEventListener(type, start, { capture: true, once: true })
        const ready = () => document.querySelector('section[aria-label^="Graph of"]')?.getAttribute('aria-label') === `Graph of ${name}` && document.querySelectorAll('.react-flow__node-stock').length === count
        const done = () => {
          if (t0 !== 0 && ready()) {
            observer.disconnect()
            requestAnimationFrame(() => resolve(performance.now() - t0))
          }
        }
        const observer = new MutationObserver(done)
        observer.observe(document.body, { childList: true, subtree: true, attributes: true })
      })
    },
    [title, stocks] as [string, number],
  )
  return () => page.evaluate(() => (window as unknown as { __elapsed: Promise<number> }).__elapsed)
}

test('TC-E-1117: redraws of a 200-stock portfolio stay under 300 ms with no request, and a big stage pans without long tasks', async ({ page }) => {
  test.setTimeout(480_000)
  const user = await newUser('e2e-vcg-perf')
  await seedBigChains(user)
  const big = await seedVcgE(user)
  const all = await big.api.stocks()
  const inChain = (name: string) => all.filter((s) => s.valueChain === name)
  const chain01 = inChain('Chain 01').length
  expect(chain01).toBe(10)
  // v2.0: the chains are in the investor's own order (Chain 01 first), so the cold and warm presses ask for Big Chain by id.
  await openSignedIn(page, user, `/chains?chain=${await chainIdOf(big.api, 'Big Chain')}`)
  await settled(page)

  // (a) the first press loads the chunk (cold), the second is warm
  const cold: number[] = []
  const warm: number[] = []
  const requests: Request[] = []
  for (const round of [0, 1]) {
    const read = await arm(page, 'Big Chain', 61)
    await viewMode(page, 'Graph').click()
    ;(round === 0 ? cold : warm).push(await read())
    await expect(gview(page)).toBeVisible()
    await waitFit(page)
    if (round === 0) {
      await viewMode(page, 'Lanes').click()
      await expect(gview(page)).toHaveCount(0)
    }
  }
  page.on('request', (r) => new URL(r.url()).pathname.startsWith('/api/') && requests.push(r))

  // (b) to (e) on the 200-stock chains
  const times: Record<string, number[]> = { pick: [], scope: [], filter: [], search: [] }
  for (let i = 0; i < 5; i++) {
    let read = await arm(page, 'Chain 01', chain01)
    await gpick(page, 'Chain 01').click()
    await read()
    read = await arm(page, 'Chain 02', 10)
    await gpick(page, 'Chain 02').click()
    times.pick!.push(await read())
    const held = inChain('Chain 02').filter((s) => s.holding).length
    read = await arm(page, 'Chain 02', held)
    await pickScope(page, /^Held stocks/, { settle: false })
    times.scope!.push(await read())
    read = await arm(page, 'Chain 02', 10)
    await pickScope(page, /^All stocks/, { settle: false })
    await read()
    const upstream = inChain('Chain 02').filter((s) => s.chainPosition === 'Upstream').length
    await openSheet(page)
    read = await arm(page, 'Chain 02', upstream)
    await pick(page, 'Value chain position', /^Chain 02 › Upstream, /)
    times.filter!.push(await read())
    read = await arm(page, 'Chain 02', 10)
    await page.getByRole('checkbox', { name: /^Chain 02 › Upstream, / }).click()
    await read()
    await closeSheet(page)
    const searched = inChain('Chain 02').filter((s) => `${s.ticker} ${s.name}`.toLowerCase().includes('1')).length
    read = await arm(page, 'Chain 02', searched)
    await searchBox(page).focus()
    await page.keyboard.type('1')
    times.search!.push(await read())
    read = await arm(page, 'Chain 02', 10)
    await page.keyboard.press('Backspace')
    await read()
  }
  console.log(
    `TC-E-1117 Graph redraws (browser, 200 stocks): first press cold ${cold[0]!.toFixed(0)} ms, warm ${warm[0]!.toFixed(0)} ms; ` +
      Object.entries(times).map(([k, v]) => `${k} median ${median(v).toFixed(1)} ms (max ${Math.max(...v).toFixed(1)})`).join(', '),
  )
  expect(warm[0], 'warm first press').toBeLessThan(300)
  for (const [name, samples] of Object.entries(times)) expect(median(samples), name).toBeLessThan(300)
  expect(requests.map((r) => r.url())).toEqual([])

  // (f) three seconds of wheel zoom and pan drags on the 61-stock chain: long tasks
  await gpick(page, 'Big Chain').click()
  await expect(gview(page)).toHaveAccessibleName('Graph of Big Chain')
  await waitFit(page)
  await page.evaluate(() => {
    const w = window as unknown as { __long: number[] }
    w.__long = []
    new PerformanceObserver((list) => list.getEntries().forEach((e) => w.__long.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: false })
  })
  const pane = await box(page.locator('.react-flow__pane'))
  const cx = pane.x + pane.width / 2
  const cy = pane.y + pane.height / 2
  const end = Date.now() + 3000
  let i = 0
  while (Date.now() < end) {
    await page.mouse.move(cx, cy)
    await page.mouse.wheel(0, i % 2 === 0 ? -200 : 200)
    await page.mouse.down()
    await page.mouse.move(cx + 80, cy + 40, { steps: 6 })
    await page.mouse.up()
    i++
  }
  const long = await page.evaluate(() => (window as unknown as { __long: number[] }).__long)
  console.log(`TC-E-1117 long tasks while panning and zooming 61 stocks: ${long.length} over 50 ms ${JSON.stringify(long)}`)
  expect(Math.max(0, ...long), 'longest task').toBeLessThan(100)
})
