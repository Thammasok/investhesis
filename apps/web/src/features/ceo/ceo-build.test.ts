import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// CEO Style T-007, TC-C-2492: the CEO code is route code, the entry chunk grows by at most 2 KB gzip, no new dependency.
const WEB = join(import.meta.dirname, '..', '..', '..')
const ROOT = join(WEB, '..', '..')
const walk = (dir: string): string[] =>
  existsSync(dir) ? readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)])) : []
const text = (f: string) => readFileSync(f, 'utf8')

// Gzipped bytes of the entry chunk of the build before the slice (commit 0c8f06b), measured with the same command.
const BASELINE_ENTRY_GZIP = 134_660
// The commit before the first CEO Style code commit and the last one of the slice's code.
const SLICE_FROM = '0c8f06b'
const SLICE_TO = '5b43956'

describe('TC-C-2492 the production build', () => {
  let out = ''
  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), 'investhesis-ceo-build-'))
    const run = spawnSync('pnpm', ['exec', 'vite', 'build', '--outDir', out, '--emptyOutDir', '--sourcemap', 'false', '--manifest'], { cwd: WEB, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } })
    if (run.status !== 0) throw new Error(`vite build failed:\n${run.stdout}\n${run.stderr}`)
  }, 180_000)
  afterAll(() => rmSync(out, { recursive: true, force: true }))

  it('TC-C-2492: the CEO routes and dialogs are not in the entry chunk', () => {
    const manifest = JSON.parse(text(join(out, '.vite/manifest.json'))) as Record<string, { file: string; isEntry?: boolean }>
    const entry = Object.values(manifest).find((v) => v.isEntry)!
    const js = walk(join(out, 'assets')).filter((f) => f.endsWith('.js'))
    const holders = js.filter((f) => /\/ceo-years/.test(text(f)) || /data-ceo-edit/.test(text(f)))
    expect(holders.length).toBeGreaterThan(0)
    expect(holders.map((f) => f.split('/').pop())).not.toContain(entry.file.split('/').pop())
  })

  it('TC-C-2492: the entry chunk grows by at most 2 KB gzip over the build before the slice', () => {
    const manifest = JSON.parse(text(join(out, '.vite/manifest.json'))) as Record<string, { file: string; isEntry?: boolean }>
    const entry = Object.values(manifest).find((v) => v.isEntry)!
    const size = gzipSync(readFileSync(join(out, entry.file))).length
    console.log(`TC-C-2492 entry ${size} B gzip, baseline ${BASELINE_ENTRY_GZIP} B, growth ${size - BASELINE_ENTRY_GZIP} B`)
    expect(size).toBeLessThanOrEqual(BASELINE_ENTRY_GZIP + 2048)
  })

  it('TC-C-2492: the slice added no dependency to any package.json', () => {
    const run = spawnSync('git', ['diff', '--name-only', SLICE_FROM, SLICE_TO, '--', 'package.json', 'apps/*/package.json', 'packages/*/package.json', 'pnpm-lock.yaml'], { cwd: ROOT, encoding: 'utf8' })
    expect(run.status, run.stderr).toBe(0)
    expect(run.stdout.trim()).toBe('')
  })
})
