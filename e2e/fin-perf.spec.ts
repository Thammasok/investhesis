import { expect, test } from '@playwright/test'
import { adbeFiles, apiRequests, finPanel, finTab, freqBtn, openFin, seedFinB, seedFinC, statementBtn } from './lib/fin.ts'
import { tabOf } from './lib/st.ts'
import { apiAs } from './lib/sl.ts'
import { bestOf, MAX_WAIT_MS, waitForQuietMachine } from './lib/quiet.ts'

// Measure on a quiet machine: other processes on the performance cores doubled every figure (lib/quiet.ts).
test.beforeAll(async () => {
  test.setTimeout(MAX_WAIT_MS + 60_000)
  await waitForQuietMachine('fin-perf')
})

test.use({ locale: 'en-US', viewport: { width: 1280, height: 800 } })

const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] as number
const frame = (page: import('@playwright/test').Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))

// NFR-001 in a real browser (wall-clock, so it runs in the final project after the other workers).
test('TC-E-2673: opening the tab and switching statement, frequency or Expand all redraw within 200 ms (p95) with no request', async ({ page }) => {
  test.setTimeout(600_000)
  const { user, adbe } = await seedFinC()
  await openFin(page, user, adbe.id, '')
  const timed = async (act: () => Promise<void>) => {
    const t0 = Date.now()
    await act()
    await frame(page)
    return Date.now() - t0
  }
  const seen = apiRequests(page)
  const before = seen().length
  // Expand all 250 ms, the rest 200 ms: owner decision 2026-12-14. Expand all redraws every row of the tree and measures
  // 168 ms on a quiet machine (84 % of 200 ms), so a busy moment broke it.
  const budget = { opens: 200, statements: 200, frequencies: 200, expands: 250 }
  const names = ['Balance sheet', 'Cash flow', 'Income statement'] as const
  // Best of 3 rounds (lib/quiet.ts): each round ends on Annual with the tree collapsed, as it started.
  const { opens, statements, frequencies, expands } = await bestOf(
    'TC-E-2673',
    async () => {
      const opens: number[] = []
      const statements: number[] = []
      const frequencies: number[] = []
      const expands: number[] = []
      for (let i = 0; i < 20; i++) {
        await tabOf(page, 'Overview').click()
        opens.push(await timed(() => finTab(page).click()))
      }
      await expect(finPanel(page).getByRole('button', { name: 'Expand all' })).toBeVisible()
      for (let i = 0; i < 20; i++) statements.push(await timed(() => statementBtn(page, names[i % 3]!).click()))
      for (let i = 0; i < 20; i++) frequencies.push(await timed(() => freqBtn(page, i % 2 ? 'Annual' : 'Quarterly').click()))
      for (let i = 0; i < 20; i++) expands.push(await timed(() => finPanel(page).getByRole('button', { name: i % 2 ? 'Collapse all' : 'Expand all' }).click()))
      return { opens, statements, frequencies, expands }
    },
    (f) => Object.entries(f).every(([name, xs]) => p95(xs) < budget[name as keyof typeof budget]),
  )
  console.log(`TC-E-2673 p95 open ${p95(opens)} ms, statement ${p95(statements)} ms, frequency ${p95(frequencies)} ms, expand ${p95(expands)} ms`)
  for (const [name, xs] of Object.entries({ opens, statements, frequencies, expands })) expect(p95(xs), name).toBeLessThan(budget[name as keyof typeof budget])
  expect(seen().length).toBe(before)
})

test('TC-E-2673 the API read of the performance set is under 300 ms (p95) from the browser, and the three-file preview round trip under 1 s', async () => {
  test.setTimeout(300_000)
  const { user, adbe } = await seedFinC()
  const api = await apiAs(user)
  const reads: number[] = []
  for (let i = 0; i < 20; i++) {
    const t0 = Date.now()
    await api.financials(adbe.id)
    reads.push(Date.now() - t0)
  }
  console.log(`TC-E-2673 read p95 ${p95(reads)} ms`)
  expect(p95(reads)).toBeLessThan(300)
  const other = await seedFinB()
  const t0 = Date.now()
  const res = await other.api.importFinancials(other.adbe.id, adbeFiles(), {}, true)
  const ms = Date.now() - t0
  console.log(`TC-E-2673 three-file preview ${ms} ms`)
  expect(res.status).toBe(200)
  expect(ms).toBeLessThan(1000)
})
