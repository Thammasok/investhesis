import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const WEB = join(import.meta.dirname, '../../..')
const SRC = join(WEB, 'src')
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]))
const text = (f: string) => readFileSync(f, 'utf8')

describe('data tables: the library and the old classes (NFR-002, NFR-005)', () => {
  it('TC-C-2147 @tanstack/react-table is pinned exactly and imported only by the table code', () => {
    const pkg = JSON.parse(text(join(WEB, 'package.json'))) as { dependencies: Record<string, string> }
    expect(pkg.dependencies['@tanstack/react-table']).toBe('9.3.1')
    const importers = walk(SRC)
      .filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'))
      .filter((f) => /from '@tanstack\/react-table'/.test(text(f)))
      .map((f) => f.slice(SRC.length + 1))
    for (const file of importers) expect(file, file).toMatch(/^components\/data-table\/|-columns\.tsx$|-cells\.tsx$|use-[\w-]*table\.ts$|-table-context\.ts$/)
  })

  it('TC-C-2147 the old tables carry no hard-coded sticky left-0 class', () => {
    const files = ['features/stocks/components/stock-table.tsx', 'features/portfolios/components/portfolio-holdings-table.tsx', 'features/transactions/components/transactions-table.tsx', 'features/lists/components/lists-table.tsx', 'features/imports/components/preview-table.tsx']
    for (const f of files) expect(text(join(SRC, f)), f).not.toMatch(/sticky left-0|sticky start-0 z-|left-0 z-/)
  })
})

describe('TC-C-2147 the production build', () => {
  let out = ''
  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), 'investhesis-dt-build-'))
    const run = spawnSync('pnpm', ['exec', 'vite', 'build', '--outDir', out, '--emptyOutDir', '--sourcemap', 'false', '--manifest'], { cwd: WEB, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } })
    if (run.status !== 0) throw new Error(`vite build failed:\n${run.stdout}\n${run.stderr}`)
  }, 180_000)
  afterAll(() => rmSync(out, { recursive: true, force: true }))

  it('TC-C-2147 the table library is in route chunks only, at most 15 KB gzip, and not in the entry', () => {
    const manifest = JSON.parse(text(join(out, '.vite/manifest.json'))) as Record<string, { file: string; isEntry?: boolean }>
    const entry = Object.values(manifest).find((v) => v.isEntry)?.file ?? ''
    const js = walk(out).filter((f) => f.endsWith('.js'))
    const withLibrary = js.filter((f) => text(f).includes('getIsPinned'))
    expect(withLibrary.length).toBeGreaterThan(0)
    expect(withLibrary.map((f) => f.slice(out.length + 1))).not.toContain(entry)
    const gz = withLibrary.reduce((sum, f) => sum + gzipSync(readFileSync(f)).length, 0)
    console.log(`TC-C-2147 table library chunks ${gz} B gzip`)
    expect(gz).toBeLessThanOrEqual(15 * 1024)
  })
})
