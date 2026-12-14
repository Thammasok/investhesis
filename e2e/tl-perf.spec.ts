import { expect, test } from '@playwright/test'
import { MAX_WAIT_MS, waitForQuietMachine } from './lib/quiet.ts'
import { openSignedIn } from './lib/sl.ts'
import { addViaUi, countText, entryCards, sectionCard, seedStockOnly, ZONE } from './lib/tl.ts'

// The thesis log's wall-clock case (NFR-002), in the final project so it measures without the other workers' load.
// Measure on a quiet machine: other processes on the performance cores doubled every figure (lib/quiet.ts).
test.beforeAll(async () => {
  test.setTimeout(MAX_WAIT_MS + 60_000)
  await waitForQuietMachine('tl-perf')
})

test.use({ timezoneId: ZONE })

test('TC-E-718: 200 entries of 2,000 characters render within 1.8 s of arriving; the stock cards come first; a 201st can be added', async ({ page }) => {
  test.setTimeout(180_000)
  const seed = await seedStockOnly()
  const note = 'n'.repeat(2000)
  for (let i = 0; i < 200; i++) {
    const date = new Date(Date.UTC(2026, 10, 20) - i * 86_400_000).toISOString().slice(0, 10)
    await seed.api.addThesis(seed.nvda.id, { type: 'review', date, note })
  }
  await page.addInitScript(() => {
    const w = window as unknown as { __tl200?: number }
    new MutationObserver(() => {
      if (w.__tl200 === undefined && document.querySelectorAll('article').length >= 200) w.__tl200 = performance.now()
    }).observe(document, { childList: true, subtree: true })
  })
  // Hold the entries for a moment so the stock cards can be seen first.
  await page.route(`**/api/stocks/${seed.nvda.id}/theses`, async (route) => {
    const response = await route.fetch()
    await new Promise((resolve) => setTimeout(resolve, 700))
    await route.fulfill({ response })
  })
  await openSignedIn(page, seed.user, `/stocks/${seed.nvda.id}`)

  await expect(page.getByRole('heading', { name: 'Classification' })).toBeVisible()
  await expect(sectionCard(page).locator('[aria-busy="true"]')).toBeVisible()
  await expect(entryCards(page)).toHaveCount(200, { timeout: 15_000 })
  const timings = await page.evaluate(() => ({
    done: (window as unknown as { __tl200?: number }).__tl200 ?? Infinity,
    arrived: (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((r) => r.name.includes('/theses')).map((r) => r.responseEnd).at(-1) ?? 0,
  }))
  console.log(`NFR-002 section: 200 entries on screen ${Math.round(timings.done - timings.arrived)} ms after the response arrived`)
  // Budget 1.8 s (was 1.5 s): owner decision 2026-12-14. On a quiet machine it measures 1.07-1.23 s (82 % of the old
  // budget), so a busy moment broke it; it moved here from tl-entries so the other workers no longer share the CPU.
  expect(timings.done - timings.arrived).toBeLessThan(1800)

  await page.unroute(`**/api/stocks/${seed.nvda.id}/theses`)
  await addViaUi(page, { note: 'The 201st' })
  await expect(countText(page, '201 entries')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})
