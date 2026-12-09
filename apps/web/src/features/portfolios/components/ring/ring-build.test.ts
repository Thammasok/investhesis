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
    // Zero until the ring card (T-004) imports load-ring.ts; from then on exactly one, and TC-U-2224 requires it.
    expect(holders.length).toBeLessThanOrEqual(1)
    for (const h of holders) expect(h).toMatch(/^portfolio-ring-.*\.js$/)
  })

  it('TC-U-2223 the entry chunk grows by at most 2 KB gzip', () => {
    const manifest = JSON.parse(readFileSync(join(out, '.vite/manifest.json'), 'utf8')) as Record<string, { file: string; isEntry?: boolean }>
    const entry = Object.values(manifest).find((v) => v.isEntry)!
    const size = gzipSync(readFileSync(join(out, entry.file))).length
    console.log(`TC-U-2223 entry ${size} B gzip, bound ${BASELINE_ENTRY_GZIP + 2048} B`)
    expect(size).toBeLessThanOrEqual(BASELINE_ENTRY_GZIP + 2048)
    expect(RECHARTS.test(readFileSync(join(out, entry.file), 'utf8'))).toBe(false)
  })
})
