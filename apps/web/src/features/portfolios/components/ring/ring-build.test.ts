import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const WEB = join(import.meta.dirname, '../../../../..')
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })

// The entry chunk's gzipped size at the parent of portfolios v1.2 T-003 (commit d29eab7), same command.
const BASELINE_ENTRY_GZIP = 134_648
// The portfolio-detail route chunk's gzipped size at the same parent (commit 1518c6a, measured with gzipSync).
const BASELINE_ROUTE_GZIP = 2_806
const RECHARTS = /recharts-(?:wrapper|surface)/

describe('TC-U-2223 the production build keeps Recharts in the lazy ring chunk', () => {
  let out = ''
  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), 'investhesis-ring-build-'))
    const run = spawnSync('pnpm', ['exec', 'vite', 'build', '--outDir', out, '--emptyOutDir', '--sourcemap', 'false', '--manifest'], { cwd: WEB, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } })
    if (run.status !== 0) throw new Error(`vite build failed:\n${run.stdout}\n${run.stderr}`)
  }, 180_000)
  afterAll(() => rmSync(out, { recursive: true, force: true }))

  const js = () => walk(out).filter((f) => f.endsWith('.js'))

  it('TC-U-2223 only a portfolio-ring chunk holds Recharts', () => {
    const holders = js().filter((f) => RECHARTS.test(readFileSync(f, 'utf8'))).map((f) => f.split('/').pop()!)
    // The portfolio page (T-006) reaches load-ring.ts, so the ring chunk exists, and nothing else holds Recharts.
    expect(holders).toHaveLength(1)
    expect(holders[0]).toMatch(/^portfolio-ring-.*\.js$/)
  })

  it('TC-U-2223 the entry chunk grows by at most 2 KB gzip', () => {
    const manifest = JSON.parse(readFileSync(join(out, '.vite/manifest.json'), 'utf8')) as Record<string, { file: string; isEntry?: boolean }>
    const entry = Object.values(manifest).find((v) => v.isEntry)!
    const size = gzipSync(readFileSync(join(out, entry.file))).length
    console.log(`TC-U-2223 entry ${size} B gzip, bound ${BASELINE_ENTRY_GZIP + 2048} B`)
    expect(size).toBeLessThanOrEqual(BASELINE_ENTRY_GZIP + 2048)
    expect(RECHARTS.test(readFileSync(join(out, entry.file), 'utf8'))).toBe(false)
  })

  it('TC-C-2209 the portfolio-detail route chunk grows by at most 5 KB gzip', () => {
    const route = js().find((f) => /\/portfolio-detail-[^/]*\.js$/.test(f))!
    const size = gzipSync(readFileSync(route)).length
    console.log(`TC-C-2209 portfolio-detail ${size} B gzip, bound ${BASELINE_ROUTE_GZIP + 5120} B`)
    expect(size).toBeLessThanOrEqual(BASELINE_ROUTE_GZIP + 5120)
  })
})
