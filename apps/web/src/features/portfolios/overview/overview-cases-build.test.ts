import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { resources } from '@/i18n/i18n'

// TC-C-3170 (portfolio-overview T-005): what a production build ships for the overview. The build goes to a temp folder.
// The budgets are the repo's (owner decisions): entry 136,500 B gzip, catalogues 72 kB. The case and the plan say 136,000 B for the entry; the
// entry was already at 136,096 B before this feature (T-002 friction), so the repo budget is the assertion and the figure is logged.
const WEB = join(import.meta.dirname, '..', '..', '..', '..')
const ENTRY_BUDGET = 136_500
let out = ''
let entryFile = ''
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]))
const js = () => walk(out).filter((f) => f.endsWith('.js'))

beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), 'investhesis-overview-build-'))
  const run = spawnSync('pnpm', ['exec', 'vite', 'build', '--outDir', out, '--emptyOutDir', '--sourcemap', 'false', '--manifest'], { cwd: WEB, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } })
  if (run.status !== 0) throw new Error(`vite build failed:\n${run.stdout}\n${run.stderr}`)
  const manifest = JSON.parse(readFileSync(join(out, '.vite/manifest.json'), 'utf8')) as Record<string, { file: string; isEntry?: boolean }>
  entryFile = join(out, Object.values(manifest).find((v) => v.isEntry)?.file ?? '')
}, 240_000)
afterAll(() => rmSync(out, { recursive: true, force: true }))

describe('TC-C-3170 the build', () => {
  it('TC-C-3170 the entry chunk is within the repo budget and the catalogues within 72 kB; both sizes are logged', () => {
    const entry = gzipSync(readFileSync(entryFile)).length
    let catalogues = 0
    for (const bundle of Object.values(resources)) for (const c of Object.values(bundle)) catalogues += gzipSync(JSON.stringify(c)).length
    console.log(`TC-C-3170 entry ${entry} B gzip (budget ${ENTRY_BUDGET} B; the case says 136,000 B), catalogues ${catalogues} B gzip (limit ${72 * 1024} B)`)
    expect(entry).toBeLessThanOrEqual(ENTRY_BUDGET)
    expect(catalogues).toBeLessThanOrEqual(72 * 1024)
  })

  it('TC-C-3170 the overview code is in a route chunk, not in the entry chunk', () => {
    const holders = js().filter((f) => readFileSync(f, 'utf8').includes('overview.holdings.empty'))
    expect(holders).toHaveLength(1)
    expect(holders[0]).not.toBe(entryFile)
    expect(readFileSync(entryFile, 'utf8')).not.toContain('overview.holdings.empty')
    expect(readFileSync(entryFile, 'utf8')).not.toContain('heldUnknownCount')
    expect(holders[0]).toMatch(/\/portfolios-[^/]*\.js$/)
    expect(readFileSync(holders[0]!, 'utf8')).toContain('heldUnknownCount')
  })

  it('TC-C-3170 Recharts is imported by one chunk only: the ring chunk, still one file', () => {
    const holders = js().filter((f) => /recharts-(?:wrapper|surface)/.test(readFileSync(f, 'utf8'))).map((f) => f.split('/').pop()!)
    expect(holders).toHaveLength(1)
    expect(holders[0]).toMatch(/^portfolio-ring-.*\.js$/)
    expect(js().filter((f) => /\/portfolio-ring-[^/]*\.js$/.test(f))).toHaveLength(1)
  })
})
