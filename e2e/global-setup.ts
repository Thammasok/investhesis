import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { chromium, type FullConfig } from '@playwright/test'
import { holdLock } from '../scripts/lib/e2e-lock.ts'
import { guardPower } from '../scripts/lib/power.ts'

const AUTH_HEALTH = 'http://127.0.0.1:54321/auth/v1/health'

async function up(url: string): Promise<boolean> {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(2000) })).status < 500
  } catch {
    return false
  }
}

/**
 * `pnpm test:e2e` starts the stack first; this waits until Auth and the API answer. It also holds the E2E run lock
 * (`scripts/lib/e2e-lock.ts`) for the whole run, so the unit suites and test:quick refuse to start beside it; the
 * returned function is Playwright's teardown, and the exit hook covers a run stopped by Ctrl+C. A killed run leaves a
 * lock whose PID is dead, which counts as stale. It also keeps the machine awake for the run (`scripts/lib/power.ts`).
 */
export default async function globalSetup(config: FullConfig) {
  // Playwright loads this file as CommonJS, so import.meta is not available: the repo root is next to the config's folder.
  const root = join(dirname(config.configFile ?? join(process.cwd(), 'e2e/playwright.config.ts')), '..')
  mkdirSync(join(root, 'e2e/.output'), { recursive: true })
  const release = holdLock(root)
  // AI-R7: no idle sleep while the run lasts, and a warning when it starts on battery (a closed lid still sleeps).
  guardPower('test:e2e')
  process.once('exit', release)
  for (const [name, url] of [
    ['local Supabase (run pnpm db:start)', AUTH_HEALTH],
    [`the API on :${process.env.E2E_API_PORT ?? '3000'}`, `http://localhost:${process.env.E2E_API_PORT ?? '3000'}/health`],
    ['the mock-mode API on :3100', 'http://localhost:3100/health'],
  ] as const) {
    let ok = false
    for (let i = 0; i < 60 && !ok; i++) {
      ok = await up(url)
      if (!ok) await new Promise((r) => setTimeout(r, 1000))
    }
    if (!ok) throw new Error(`${name} did not answer`)
  }
  await warmUpVite()
  return release
}

/**
 * Vite optimises a dependency the first time a lazy route imports it and then reloads the page, which
 * wipes a form a test has just filled. Visiting every route once through the mock-mode pair (no sign-in
 * needed) pays that cost before the first test.
 */
async function warmUpVite() {
  const origin = `http://localhost:${process.env.E2E_MOCK_WEB_PORT ?? '5273'}`
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    const unknown = '00000000-0000-7000-8000-000000000000'
    for (const path of ['/stocks', '/stocks/new', `/stocks/${unknown}`, `/stocks/${unknown}/edit`, '/lists', `/lists/${unknown}`, '/import-export', '/import-export/import', '/concentration', '/chains', '/settings/account', '/settings/preferences', '/settings/ai']) {
      await page.goto(`${origin}${path}`)
      await page.waitForLoadState('networkidle')
    }
    // The graph canvas is its own lazy chunk (React Flow), reached only with chain data on screen: import it directly so
    // Vite optimises @xyflow/react now and not under the first graph test.
    await page.goto(`${origin}/chains`)
    await page.waitForLoadState('networkidle')
    const canvasModule = '/src/features/chains/graph/chain-graph.tsx'
    await page.evaluate((url) => import(/* @vite-ignore */ url).then(() => undefined), canvasModule).catch(() => undefined)
    await page.waitForLoadState('networkidle')
    // The weights ring is a lazy chunk too (Recharts), reached only with holdings on screen: the same.
    await page.goto(`${origin}/portfolios`)
    await page.waitForLoadState('networkidle')
    const ringModule = '/src/features/portfolios/components/ring/portfolio-ring.tsx'
    await page.evaluate((url) => import(/* @vite-ignore */ url).then(() => undefined), ringModule).catch(() => undefined)
    await page.waitForLoadState('networkidle')
    await page.goto(`${origin}/stocks/new`)
    await page.locator('#stock-exchange').waitFor()
    await page.getByRole('radio', { name: 'US', exact: true }).click()
    await page.locator('#stock-exchange').click()
    await page.keyboard.press('Escape')
    await page.waitForLoadState('networkidle')
  } finally {
    await browser.close()
  }
}
