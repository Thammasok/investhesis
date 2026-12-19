import { expect, test } from '@playwright/test'
import { cardOf, seedAiA } from './lib/ai.ts'
import { accountMenu, openSignedIn } from './lib/kit.ts'
import { p95 } from './lib/nt.ts'
import { MAX_WAIT_MS, waitForQuietMachine } from './lib/quiet.ts'

// Measure on a quiet machine: other processes on the performance cores doubled every figure (lib/quiet.ts).
test.beforeAll(async () => {
  test.setTimeout(MAX_WAIT_MS + 60_000)
  await waitForQuietMachine('ai-perf')
})

test.use({ locale: 'en-US', viewport: { width: 1280, height: 800 } })

// NFR-004 in a real browser (wall-clock, so it runs in the final project after the other workers).
test('TC-E-2940: the first card is visible within 1 s of opening AI providers from the Settings menu (p95 of 20)', async ({ page }) => {
  test.setTimeout(240_000)
  const { user } = await seedAiA()
  await openSignedIn(page, user, '/stocks')
  await expect(accountMenu(page)).toBeVisible()
  const times: number[] = []
  for (let i = 0; i < 20; i++) {
    // The account menu's Settings item opens Preferences; the timed step is the Settings menu's AI providers link.
    await accountMenu(page).click()
    await page.getByRole('menuitem', { name: 'Settings' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Preferences' })).toBeVisible()
    const item = page.getByRole('navigation', { name: 'Settings' }).getByRole('link', { name: 'AI providers' })
    const start = Date.now()
    await item.click()
    await expect(cardOf(page, 'anthropic')).toBeVisible({ timeout: 10_000 })
    times.push(Date.now() - start)
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Stocks' }).click()
    await expect(page).toHaveURL(/\/stocks/)
  }
  console.log(`TC-E-2940 settings page first card: ${times.join(', ')} ms, p95 ${p95(times)} ms`)
  expect(p95(times)).toBeLessThan(1000)
})
