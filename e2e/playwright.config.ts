import { defineConfig, devices } from '@playwright/test'
import { FINAL_SPEC_PATTERN, SERIAL_TAG, workersFrom } from './lib/projects.ts'

/**
 * Auth end-to-end suite. `pnpm test:e2e` from the repo root runs it. The two web servers (supabase
 * mode on :5173, mock mode on :5273) are started by `scripts/e2e-servers.mjs` against the local
 * Supabase stack; `global-setup.ts` starts that stack when it is not running.
 */
const WEB_PORT = process.env.E2E_WEB_PORT ?? '5173'
const MOCK_WEB_PORT = process.env.E2E_MOCK_WEB_PORT ?? '5273'
const SERIAL = new RegExp(SERIAL_TAG)
const chrome = { ...devices['Desktop Chrome'] }

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.ts',
  outputDir: './.output/results',
  // Every test signs in its own fresh user, and the sign-in rate limit is not reached at this pace (test-speed
  // ADR-006), so tests spread over E2E_WORKERS workers (default 4; 1 runs everything in order, as before). Three things
  // are shared and fenced off by project instead (test-speed design.md ADR-001, ADR-002):
  // - 'parallel': every other test, spread per test (fullyParallel).
  // - 'serial': tests tagged @serial, one at a time, because the mock-mode pair (:5273/:3100) serves one fixed user
  //   whose rows and settings they write; lib/serial-scan.test.ts fails when such a test is not tagged.
  // - 'final': FINAL_SPECS, on one worker after both: the wall-clock timing specs, which would measure the other
  //   workers' load, and the whole-log scan, which must see every other test's API output.
  // An invalid E2E_WORKERS throws here, before any server starts.
  // Running one final spec by name also runs its dependencies; add --no-deps to run it alone (`pnpm test:e2e vc-perf --no-deps`).
  workers: workersFrom(process.env),
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['json', { outputFile: './.output/report.json' }], ['html', { outputFolder: './.output/html', open: 'never' }]],
  globalSetup: './global-setup.ts',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'en-US',
  },
  projects: [
    // 'serial' is listed first so its one worker starts beside the parallel ones instead of after them.
    { name: 'serial', use: chrome, workers: 1, testIgnore: FINAL_SPEC_PATTERN, grep: SERIAL },
    { name: 'parallel', use: chrome, fullyParallel: true, testIgnore: FINAL_SPEC_PATTERN, grepInvert: SERIAL },
    { name: 'final', use: chrome, workers: 1, testMatch: FINAL_SPEC_PATTERN, dependencies: ['parallel', 'serial'] },
  ],
  webServer: [
    {
      command: 'node ../scripts/e2e-servers.mjs',
      url: `http://localhost:${WEB_PORT}/auth/sign-in`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
    },
    {
      command: 'node ../scripts/e2e-servers.mjs mock',
      url: `http://localhost:${MOCK_WEB_PORT}/auth/sign-in`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
    },
  ],
})
