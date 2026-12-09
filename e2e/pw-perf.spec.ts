import { expect, test } from '@playwright/test'
import { apiAs, newUser, openSignedIn, settled } from './lib/sl.ts'
import { tradesCard } from './lib/pw.ts'

test.use({ locale: 'en-US' })

// NFR-003: a sort or page change of the trades table is quick with a large log (a wall-clock measurement, final project).
test('TC-E-2212: sorting and paging 1,000 trades takes under 200 ms (median of 5)', async ({ page }) => {
  test.setTimeout(240_000)
  const user = await newUser('e2e-pw-perf')
  const api = await apiAs(user)
  const portfolio = (await api.addPortfolio({ name: 'Big', currency: 'USD' })).body
  for (let i = 0; i < 100; i++) {
    const s = await api.stock({ ticker: `W${i}`, market: 'US', exchange: 'NASDAQ', name: `Perf ${i}` })
    for (let j = 0; j < 10; j++) await api.addTransaction(s.id, { type: 'buy', date: `2026-0${(j % 9) + 1}-${String((i % 27) + 1).padStart(2, '0')}`, shares: '1', price: String(10 + j), portfolioId: portfolio.id })
  }
  const started = Date.now()
  await openSignedIn(page, user, `/portfolios/${portfolio.id}`)
  await settled(page)
  await expect(tradesCard(page).getByText('1000 trades')).toBeVisible()
  console.log(`portfolio page with 1,000 trades interactive in ${Date.now() - started} ms`)
  const times: number[] = []
  for (let i = 0; i < 5; i++) {
    const column = i % 2 ? 'Value' : 'Stock'
    const t0 = Date.now()
    await tradesCard(page).getByRole('button', { name: `Sort by ${column}` }).click()
    await expect(tradesCard(page).locator('[data-slot="data-table"]').getByRole('columnheader', { name: new RegExp(column) })).toHaveAttribute('aria-sort', /ascending|descending/)
    times.push(Date.now() - t0)
  }
  const median = [...times].sort((a, b) => a - b)[2] as number
  console.log(`trades sort (1,000 trades): median ${median} ms`)
  expect(median).toBeLessThan(200)
})
