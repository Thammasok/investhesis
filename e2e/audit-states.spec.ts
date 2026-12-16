import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, type Page } from '@playwright/test'
import { backupDiff } from './lib/backup-diff.ts'
import { CASH_STATES, seedCashA } from './lib/cash.ts'
import { seedFilterDataset } from './lib/sfe.ts'
import { API_ORIGIN, apiAs, newUser, openSignedIn, type Api, type TestUser } from './lib/sl.ts'
import {
  enter,
  enterHc,
  enterTl,
  enterVc,
  HC_STATES,
  SFE_STATES,
  seedForChains,
  seedForGraph,
  seedForHoldings,
  seedForScreens,
  seedForTheses,
  STATES,
  TL_STATES,
  VC_STATES,
  VCG_STATES,
} from './lib/states.ts'

/**
 * Coupling audit of the screen states (test-speed T-001, design.md §Coupling audit, ADR-003). Run by hand only:
 * `E2E_AUDIT=1 pnpm test:e2e audit-states`. For each state it snapshots `GET /exports/backup.json` of every user the
 * state list seeds, enters the state as the loops do, snapshots again, and prints one `WRITES` line per state whose
 * backup changed or that sent a successful write to the API (from the page or from node, such as a state that saves a
 * setting or adds and deletes an entry to reach its screen). Results also go to `.output/audit-states.json`.
 */
test.skip(process.env.E2E_AUDIT !== '1', 'coupling audit: run with E2E_AUDIT=1')

type Finding = { group: string; state: string; diff: Record<string, string[]>; writes: string[] }
const findings: Finding[] = []
let checked = 0

test.afterAll(() => {
  if (process.env.E2E_AUDIT !== '1') return
  writeFileSync(join(__dirname, '.output/audit-states.json'), JSON.stringify({ checked, writing: findings }, null, 2))
})

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
/** POSTs that read only: the import preview analyses a file and stores nothing. */
const READS = new Set(['/imports/preview'])
const isWrite = (method: string, path: string) => MUTATING.has(method) && !READS.has(path)

/** Writes the API answered with 2xx while `fn` ran: the page's own (through the `/api` proxy) and node's (the seeding client). */
async function recordWrites(page: Page, fn: () => Promise<void>): Promise<string[]> {
  const writes: string[] = []
  const onResponse = (res: import('@playwright/test').Response) => {
    const req = res.request()
    const url = new URL(req.url())
    if (url.pathname.startsWith('/api/') && isWrite(req.method(), url.pathname.slice(4)) && res.status() < 300) writes.push(`page ${req.method()} ${url.pathname.slice(4)} ${res.status()}`)
  }
  page.on('response', onResponse)
  const original = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const res = await original(input, init)
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    if (url.origin === API_ORIGIN && isWrite(method, url.pathname) && res.status < 300) writes.push(`node ${method} ${url.pathname} ${res.status}`)
    return res
  }
  try {
    // The enter helpers settle the page themselves, except for a state that holds a request open on purpose.
    await fn()
  } finally {
    globalThis.fetch = original
    page.off('response', onResponse)
  }
  return writes
}

async function audit<S extends { name: string }>(page: Page, group: string, users: Record<string, TestUser>, states: S[], run: (state: S) => Promise<void>) {
  const clients: Record<string, Api> = {}
  for (const [who, user] of Object.entries(users)) clients[who] = await apiAs(user)
  const snapshot = async () => Object.fromEntries(await Promise.all(Object.entries(clients).map(async ([who, api]) => [who, await api.backupJson()] as const)))
  for (const state of states) {
    const before = await snapshot()
    const writes = await recordWrites(page, () => run(state))
    const after = await snapshot()
    const diff: Record<string, string[]> = {}
    for (const who of Object.keys(clients)) {
      const changes = backupDiff(before[who], after[who])
      if (changes.length > 0) diff[who] = changes
    }
    checked++
    if (Object.keys(diff).length === 0 && writes.length === 0) continue
    findings.push({ group, state: state.name, diff, writes })
    const changed = Object.entries(diff).map(([who, paths]) => `${who}: ${paths.join(', ')}`).join('; ') || 'none (net)'
    console.log(`WRITES ${group} ${state.name} | backup changed: ${changed} | writes: ${writes.join(', ') || 'none'}`)
  }
}

test.describe('coupling audit: which screen states write data', () => {
  // One worker for the whole block: the afterAll writes what every test of it measured (the project is fullyParallel).
  test.describe.configure({ mode: 'default' })
  test.setTimeout(900_000)

  test('stock lists (STATES)', async ({ page }) => {
    const ctx = { ...(await seedForScreens()), empty: await newUser('e2e-audit-empty') }
    await audit(page, 'sl', { user: ctx.user, empty: ctx.empty }, STATES, (state) => enter(page, state, ctx))
  })

  test('holdings and concentration (HC_STATES)', async ({ page }) => {
    const ctx = await seedForHoldings()
    await audit(page, 'hc', { user: ctx.user, empty: ctx.empty, noHeld: ctx.noHeld }, HC_STATES, (state) => enterHc(page, state, ctx))
  })

  test('thesis log (TL_STATES)', async ({ page }) => {
    const ctx = await seedForTheses()
    await audit(page, 'tl', { user: ctx.user }, TL_STATES, (state) => enterTl(page, state, ctx))
  })

  test('value chains (VC_STATES)', async ({ page }) => {
    const ctx = await seedForChains()
    await audit(page, 'vc', { user: ctx.user, noRate: ctx.noRate.user, plain: ctx.plain, empty: ctx.empty }, VC_STATES, (state) => enterVc(page, state, ctx))
  })

  test('value chains graph (VCG_STATES)', async ({ page }) => {
    const ctx = await seedForGraph()
    await audit(page, 'vcg', { user: ctx.user, noRate: ctx.noRate.user, plain: ctx.plain, empty: ctx.empty }, VCG_STATES, (state) => enterVc(page, state, ctx))
  })

  test('portfolio cash (CASH_STATES)', async ({ page }) => {
    const ctx = await seedCashA()
    await audit(page, 'cash', { user: ctx.user }, CASH_STATES, async (state) => {
      // The states share this page here: drop the aborted read of cash-error before the next one.
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      await state.run(page, ctx)
    })
  })

  test('search, filter and export (SFE_STATES)', async ({ page }) => {
    const seed = await seedFilterDataset()
    const csv = (await seed.api.backup('csv')).text
    await openSignedIn(page, seed.user, '/stocks')
    await audit(page, 'sfe', { user: seed.user }, SFE_STATES, async (state) => {
      await page.unroute('**/api/exports/backup.csv').catch(() => {})
      await page.setViewportSize({ width: 1280, height: 900 })
      await state.run(page, seed, csv)
      await page.keyboard.press('Escape')
    })
  })
})
