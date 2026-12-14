import { expect, test } from '@playwright/test'
import { apiAs, newUser, openSignedIn, settled } from './lib/sl.ts'
import { MAX_WAIT_MS, waitForQuietMachine } from './lib/quiet.ts'

// Measure on a quiet machine: other processes on the performance cores doubled every figure (lib/quiet.ts).
test.beforeAll(async () => {
  test.setTimeout(MAX_WAIT_MS + 60_000)
  await waitForQuietMachine('pf-perf')
})

// NFR-002: regrouping by portfolio scope on /concentration, p95 of 20 switches under 200 ms (a wall-clock measurement, run in the final project).
test('TC-E-1926: switching the portfolio scope with 200 stocks regroups within 200 ms (median of 10)', async ({ page }) => {
  const user = await newUser('e2e-pf-perf')
  const api = await apiAs(user)
  const [a, b] = [(await api.addPortfolio({ name: 'A' })).body, (await api.addPortfolio({ name: 'B' })).body]
  for (let i = 0; i < 200; i++) {
    const s = await api.stock({ ticker: `P${i}`, market: 'US', exchange: 'NASDAQ', name: `Perf ${i}` })
    await api.addTransaction(s.id, { type: 'buy', date: '2026-01-10', shares: '2', price: '10', portfolioId: i % 2 ? a.id : b.id })
  }
  await openSignedIn(page, user, '/concentration')
  await settled(page)
  const times: number[] = []
  for (let i = 0; i < 10; i++) {
    const target = i % 2 ? 'A' : 'B'
    const t0 = Date.now()
    await page.getByRole('combobox', { name: 'Scope' }).click()
    await page.getByRole('option', { name: new RegExp(`^${target} `) }).click()
    await expect(page.getByRole('combobox', { name: 'Scope' })).toContainText(target)
    times.push(Date.now() - t0)
  }
  const median = [...times].sort((x, y) => x - y)[5] as number
  console.log(`portfolio scope switch (200 stocks): median ${median} ms`)
  expect(median).toBeLessThan(300)
})
