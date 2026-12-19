import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { resources } from '@/i18n/i18n'

// TC-C-3251 (portfolio-cash T-008): what a production build ships for the cash slice. The build goes to a temp folder.
// Budgets are the repo's own (owner decisions in chains-v2-cases-static.test.tsx and bundles.test.ts): entry 136,500 B, catalogues 72 kB.
// test-cases.md says an entry at or under 136,000 B. F-CASH-8 (136,096 B) closed on 2026-12-19 at 135,297 B: the Settings area's
// Preferences page shares `LanguageSwitch`, so Rollup moved it out of the entry into a preloaded `language-switch-*.js` chunk.
const WEB = join(import.meta.dirname, '..', '..', '..')
const ENTRY_BUDGET = 136_500
let out = ''
let entrySize = 0

beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), 'investhesis-cash-build-'))
  const run = spawnSync('pnpm', ['exec', 'vite', 'build', '--outDir', out, '--emptyOutDir', '--sourcemap', 'false', '--manifest'], { cwd: WEB, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } })
  if (run.status !== 0) throw new Error(`vite build failed:\n${run.stdout}\n${run.stderr}`)
  const manifest = JSON.parse(readFileSync(join(out, '.vite/manifest.json'), 'utf8')) as Record<string, { file: string; isEntry?: boolean }>
  const entry = Object.values(manifest).find((v) => v.isEntry)
  entrySize = gzipSync(readFileSync(join(out, entry?.file ?? ''))).length
}, 240_000)
afterAll(() => rmSync(out, { recursive: true, force: true }))

describe('TC-C-3251 sizes', () => {
  it('TC-C-3251 the entry chunk is within the repo budget and the catalogues within 72 kB; both sizes are logged', () => {
    let catalogues = 0
    for (const bundle of Object.values(resources)) for (const c of Object.values(bundle)) catalogues += gzipSync(JSON.stringify(c)).length
    console.log(`TC-C-3251 entry ${entrySize} B gzip (budget ${ENTRY_BUDGET} B), catalogues ${catalogues} B gzip (limit ${72 * 1024} B)`)
    expect(entrySize).toBeLessThanOrEqual(ENTRY_BUDGET)
    expect(catalogues).toBeLessThanOrEqual(72 * 1024)
  })

  it('TC-C-3251 the entry chunk is at or under 136,000 B as the case says', () => {
    expect(entrySize).toBeLessThanOrEqual(136_000)
  })
})
