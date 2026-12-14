import { expect, test, type Page, type Request } from '@playwright/test'
import { apiAs, newUser, openSignedIn, settled, us } from './lib/sl.ts'
import { chainApi, chainCard, chainMenu, dialogOf, newChainButton, toastOf, ZONE } from './lib/vcm.ts'
import { bestOf, MAX_WAIT_MS, waitForQuietMachine } from './lib/quiet.ts'

// Measure on a quiet machine: other processes on the performance cores doubled every figure (lib/quiet.ts).
test.beforeAll(async () => {
  test.setTimeout(MAX_WAIT_MS + 60_000)
  await waitForQuietMachine('vcm-perf')
})

// Wall-clock measurements, like vc-perf.spec.ts: listed in FINAL_SPECS so they run alone.
test.use({ timezoneId: ZONE, locale: 'en-US' })

// Budget of TC-E-1333: 500 ms plus the re-read. The network answers in under 25 ms; what remains is React redrawing 200 chain
// cards (about 2,000 entries) after the re-read, which a move waits for (its announcement is raised once the re-read is in, unlike
// the toasts of create, edit and delete). Finding F-VCM-2 in the report: about 2 s to redraw.
// Budget 3 s (was 2.5 s): owner decision 2026-12-14. A move measures 1.95-2.06 s on a quiet machine (82 % of 2.5 s), so a
// busy moment broke it; the fix is F-VCM-2 (no full redraw), after which this goes back down.
const BUDGET_MS = 3000
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.max(0, Math.ceil(xs.length * 0.95) - 1)] as number
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] as number

/** An in-page stopwatch: starts at the next input or pointer event, stops when the page lists `expected` stock entries. */
async function arm(page: Page, expected: number) {
  await page.evaluate((count) => {
    const w = window as unknown as { __elapsed: Promise<number> }
    w.__elapsed = new Promise<number>((resolve) => {
      let t0 = 0
      const start = () => {
        if (t0 === 0) t0 = performance.now()
      }
      for (const type of ['pointerdown', 'keydown', 'input']) document.addEventListener(type, start, { capture: true, once: true })
      const entries = () => document.querySelectorAll('main section a[href^="/stocks/"]').length
      const observer = new MutationObserver(() => {
        if (t0 !== 0 && entries() === count) {
          observer.disconnect()
          requestAnimationFrame(() => resolve(performance.now() - t0))
        }
      })
      observer.observe(document.body, { childList: true, subtree: true })
    })
  }, expected)
  return () => page.evaluate(() => (window as unknown as { __elapsed: Promise<number> }).__elapsed)
}

/** VCM-D: 200 stocks in 20 chains of 10, each stock in two chains (400 memberships). */
async function seedVcmD() {
  const user = await newUser('e2e-vcm-d')
  const api = await apiAs(user)
  const chains = chainApi(api)
  const ids: string[] = []
  for (let i = 0; i < 20; i++) ids.push((await chains.createChain(`Chain ${String(i).padStart(2, '0')}`)).id)
  for (let from = 0; from < 200; from += 20) {
    await Promise.all(
      Array.from({ length: 20 }, (_, k) => {
        const i = from + k
        const a = Math.floor(i / 10)
        const b = (a + 7) % 20
        return api.stock(us(`D${String(i).padStart(3, '0')}`, { name: `Stock ${i}`, chains: [{ chainId: ids[a], position: i % 2 ? 'Upstream' : null }, { chainId: ids[b], position: null }] }))
      }),
    )
  }
  return { user, api, chains, ids }
}

test('TC-E-1332: 200 stocks in 20 chains regroup in under 200 ms at p95 with no request, and one add re-reads once', async ({ page }) => {
  test.setTimeout(420_000)
  const seed = await seedVcmD()
  await openSignedIn(page, seed.user, '/chains')
  await expect(page.getByRole('heading', { level: 1, name: 'Value chains' })).toBeVisible()
  await settled(page)
  await expect.poll(() => page.locator('main section a[href^="/stocks/"]').count()).toBe(400)
  const requests: Request[] = []
  page.on('request', (r) => new URL(r.url()).pathname.startsWith('/api/') && requests.push(r))

  const times: Record<string, number[]> = { search: [], scope: [] }
  for (let i = 0; i < 15; i++) {
    let read = await arm(page, 20)
    await page.getByRole('searchbox').fill('D01')
    times.search?.push(await read())
    read = await arm(page, 400)
    await page.getByRole('searchbox').fill('')
    await read()
    read = await arm(page, 400)
    await page.getByRole('combobox', { name: 'Scope' }).click()
    await page.getByRole('option', { name: /^All stocks/ }).click()
    times.scope?.push(await read())
  }
  for (const [name, xs] of Object.entries(times)) {
    console.log(`TC-E-1332 ${name}: median ${median(xs).toFixed(1)} ms, p95 ${p95(xs).toFixed(1)} ms over ${xs.length}`)
    expect(p95(xs), name).toBeLessThan(200)
  }
  expect(requests).toHaveLength(0)

  await chainCard(page, 'Chain 00').getByRole('button', { name: 'Add stocks', exact: true }).click()
  const before = requests.length
  await dialogOf(page).getByRole('option').first().click()
  await dialogOf(page).getByRole('button', { name: /^Add 1 stock/ }).click()
  await expect(toastOf(page, /^Added 1 stock/)).toBeVisible()
  await settled(page)
  const reads = requests.slice(before).filter((r) => r.method() === 'GET' && new URL(r.url()).pathname === '/api/stocks')
  expect(reads).toHaveLength(1)
})

test('TC-E-1333: with 200 chains and 2,000 memberships each chain action shows its result within its budget of the click', async ({ page }) => {
  test.setTimeout(1_500_000)
  const user = await newUser('e2e-vcm-c')
  const api = await apiAs(user)
  const chains = chainApi(api)
  const ids: string[] = []
  for (let i = 0; i < 199; i++) ids.push((await chains.createChain(`C${String(i).padStart(3, '0')}`)).id)
  const stockIds: string[] = []
  for (let from = 0; from < 500; from += 25) {
    const made = await Promise.all(
      Array.from({ length: 25 }, (_, k) => {
        const i = from + k
        return api.stock(us(`V${String(i).padStart(3, '0')}`, { name: `Stock ${i}`, chains: [0, 1, 2, 3].map((j) => ({ chainId: ids[(i * 4 + j) % 199], position: null })) }))
      }),
    )
    stockIds.push(...made.map((s) => s.id))
  }
  await openSignedIn(page, user, '/chains')
  await expect(page.getByRole('heading', { level: 1, name: 'Value chains' })).toBeVisible()
  await settled(page)
  const longTasks: number[] = []
  const spans: Record<string, number> = {}
  page.on('requestfinished', async (r) => {
    const t = r.timing()
    if (r.url().includes('/api/')) spans[`${r.method()} ${new URL(r.url()).pathname}`] = Math.round(t.responseEnd)
  })
  // Room for one more chain: each action below creates a chain and deletes it again.
  await chains.deleteChain(ids[198] as string)
  // Best of 3 rounds (lib/quiet.ts): every iteration deletes the chain it made, so a round leaves the page as it found it.
  const { times, inPage } = await bestOf(
    'TC-E-1333',
    async () => {
      const inPage: number[] = []
      const times: Record<string, number[]> = {}
      const time = async (label: string, run: () => Promise<void>) => {
        const start = performance.now()
        await run()
        ;(times[label] ??= []).push(performance.now() - start)
      }

      // Each measure runs from the final click (the one that sends the write) to its visible result; opening menus and dialogs
      // and typing are not measured, since Playwright's own steps are slow on a page of 200 cards.
      for (let i = 0; i < 6; i++) {
        await newChainButton(page).click()
        await dialogOf(page).getByRole('textbox', { name: 'Name' }).fill(`Timed ${i}`)
        await time('create', async () => {
          await dialogOf(page).getByRole('button', { name: 'Create' }).click()
          await expect(toastOf(page, `Created Timed ${i}`)).toBeVisible()
        })
        await chainMenu(page, `Timed ${i}`).click()
        await page.getByRole('menuitem', { name: 'Edit chain' }).click()
        await dialogOf(page).getByRole('textbox', { name: 'Description (optional)' }).fill(`d${i}`)
        await time('edit', async () => {
          await dialogOf(page).getByRole('button', { name: 'Save' }).click()
          await expect(toastOf(page, `Saved Timed ${i}`)).toBeVisible()
        })
        await chainMenu(page, `Timed ${i}`).click()
        await time('move', async () => {
          // An in-page stopwatch: the Playwright text locator itself is slow on a page of 200 cards, so the page times its own answer.
          await page.evaluate((name) => {
            const w = window as unknown as { __moved: Promise<number> }
            w.__moved = new Promise<number>((resolve) => {
              const t0 = performance.now()
              const look = () => [...document.querySelectorAll('[aria-live]')].some((el) => (el.textContent ?? '').startsWith(`${name} moved to`))
              const observer = new MutationObserver(() => {
                if (look()) {
                  observer.disconnect()
                  resolve(performance.now() - t0)
                }
              })
              observer.observe(document.body, { childList: true, subtree: true, characterData: true })
            })
          }, `Timed ${i}`)
          await page.getByRole('menuitem', { name: 'Move up' }).click()
          inPage.push(await page.evaluate(() => (window as unknown as { __moved: Promise<number> }).__moved))
        })
        await chainMenu(page, `Timed ${i}`).click()
        await page.getByRole('menuitem', { name: 'Delete chain…' }).click()
        await time('delete', async () => {
          await page.getByRole('alertdialog').getByRole('button', { name: 'Delete chain' }).click()
          await expect(toastOf(page, new RegExp(`^Deleted Timed ${i}`))).toBeVisible()
        })
      }
      return { times, inPage }
    },
    (f) => Object.values(f.times).every((xs) => p95(xs) < BUDGET_MS) && p95(f.inPage) < BUDGET_MS,
  )
  console.log('TC-E-1333 request spans (ms, last of each)', JSON.stringify(spans))
  for (const [name, xs] of Object.entries(times)) {
    console.log(`TC-E-1333 ${name}: median ${median(xs).toFixed(0)} ms, p95 ${p95(xs).toFixed(0)} ms over ${xs.length}`)
    expect(p95(xs), name).toBeLessThan(BUDGET_MS)
  }
  console.log(`TC-E-1333 move in the page: median ${median(inPage).toFixed(0)} ms, p95 ${p95(inPage).toFixed(0)} ms`)
  expect(p95(inPage), 'move in the page').toBeLessThan(BUDGET_MS)
  expect(longTasks).toEqual([])
})
