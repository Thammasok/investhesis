import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import enChains from '@/i18n/locales/en/chains'
import thChains from '@/i18n/locales/th/chains'
import enFilters from '@/i18n/locales/en/filters'
import thFilters from '@/i18n/locales/th/filters'
import enImports from '@/i18n/locales/en/imports'
import thImports from '@/i18n/locales/th/imports'
import enStocks from '@/i18n/locales/en/stocks'
import thStocks from '@/i18n/locales/th/stocks'
import { LITERAL_ALLOWLIST } from '@/i18n/literal-allowlist'

const WEB = join(import.meta.dirname, '..', '..', '..')
const REPO = join(WEB, '..', '..')
const SRC = join(WEB, 'src')
const walk = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((f) => {
        const p = join(dir, f)
        return statSync(p).isDirectory() ? walk(p) : [p]
      })
    : []
const text = (f: string) => readFileSync(f, 'utf8')
const sources = (...folders: string[]) => folders.flatMap((d) => walk(join(SRC, d))).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && !/(helpers|fixtures)/.test(f))

type Tree = { readonly [key: string]: string | Tree }
const flat = (tree: Tree, prefix = ''): Record<string, string> =>
  Object.entries(tree).reduce<Record<string, string>>((out, [key, value]) => {
    if (typeof value === 'string') out[`${prefix}${key}`] = value
    else Object.assign(out, flat(value, `${prefix}${key}.`))
    return out
  }, {})
const holes = (s: string) => [...s.matchAll(/\{\{\s*(\w+)/g)].map((m) => m[1]).sort()
const base = (key: string) => key.replace(/_(one|other)$/, '')

describe('TC-C-1339 the catalogues', () => {
  it.each([
    ['chains', enChains, thChains],
    ['filters', enFilters, thFilters],
    ['imports', enImports, thImports],
    ['stocks', enStocks, thStocks],
  ])('TC-C-1339 %s: every key is in both languages with the same interpolation names, plurals _one/_other in English and _other in Thai', (_ns, en, th) => {
    const e = flat(en as unknown as Tree)
    const t = flat(th as unknown as Tree)

    expect([...new Set(Object.keys(e).map(base))].sort()).toEqual([...new Set(Object.keys(t).map(base))].sort())
    for (const [key, value] of Object.entries(t)) {
      const english = e[key] ?? e[`${base(key)}_other`] ?? e[base(key)]
      expect(holes(value), key).toEqual(holes(english ?? ''))
    }
    for (const key of Object.keys(t)) expect(key.endsWith('_one'), key).toBe(false)
  })

  it('TC-C-1339 the Rename dialog is gone, and the allowlist stays under its ceiling', () => {
    const keys = Object.keys(flat(enChains as unknown as Tree))
    expect(keys.filter((k) => /^rename\./i.test(k) || /renameDialog/i.test(k))).toEqual([])
    expect(LITERAL_ALLOWLIST.length).toBeLessThanOrEqual(30)
  })
})

// Added by later slices than this one: stock-shares (shadcn's Date Picker in the trade dialog, c1bb408) and
// data-tables (the shared data table, @tanstack/react-table, data-tables v1.0 T-001).
// '@fontsource-variable/public-sans': the owner's theme of 2026-12-10 (8c28c3e), body text font.
// '@tiptap/*': the note editor (stock-notes v1.0 T-004).
const LATER_SLICE_DEPENDENCIES = ['date-fns', 'react-day-picker', '@tanstack/react-table', 'recharts', '@fontsource-variable/public-sans', '@tiptap/react', '@tiptap/pm', '@tiptap/starter-kit', '@tiptap/extensions']

describe('TC-C-1340 sources and dependencies', () => {
  const chainCode = sources('features/chains', 'features/stocks/components', 'features/imports', 'features/stock-filters')

  it('TC-C-1340 no raw HTML, no markdown, no storage or console write of chain text, and no xyflow import outside the canvas files', () => {
    const banned = [/dangerouslySetInnerHTML/, /\.innerHTML\b/, /from 'marked'|from 'markdown|react-markdown|remark/, /localStorage\.setItem|sessionStorage\.setItem/, /console\.(log|info|warn|error|debug)/]
    const hits = chainCode.flatMap((f) => banned.filter((re) => re.test(text(f))).map((re) => `${relative(SRC, f)} ${re}`))
    expect(hits).toEqual([])
    const value = /(?:^|\n)\s*(?:import|export)\s+(?!type\b)[^;]*?from\s*['"]@xyflow\/[^'"]+['"]/
    const importers = sources('features', 'components', 'views').filter((f) => value.test(text(f))).map((f) => relative(join(SRC, 'features/chains/graph'), f))
    expect(importers).toEqual(['chain-graph.tsx', 'stage-group-node.tsx', 'stock-node.tsx'])
    const view = text(join(SRC, 'views/chains.tsx')) + chainCode.filter((f) => !f.includes('/graph/')).map(text).join('\n')
    expect(view).not.toMatch(/from '@xyflow/)
  })

  it('TC-C-1340 the slice added no dependency to any package.json', () => {
    const at = (rev: string, file: string): { dependencies?: Record<string, string>; devDependencies?: Record<string, string> } => JSON.parse(execFileSync('git', ['show', `${rev}:${file}`], { cwd: REPO, encoding: 'utf8' }))
    // The parent of the slice's first code commit ("add managed chain schemas, cell format and decideEdit").
    const before = execFileSync('git', ['rev-parse', 'c770b3a^'], { cwd: REPO, encoding: 'utf8' }).trim()
    for (const file of ['apps/web/package.json', 'apps/api/package.json', 'packages/domain/package.json']) {
      const then = at(before, file)
      const now = JSON.parse(text(join(REPO, file))) as typeof then
      const added = (a: Record<string, string> = {}, b: Record<string, string> = {}) => Object.keys(b).filter((k) => !(k in a))
      const fromLaterSlices = file === 'apps/web/package.json' ? LATER_SLICE_DEPENDENCIES : []
      expect(added(then.dependencies, now.dependencies).filter((k) => !fromLaterSlices.includes(k)), `${file} dependencies`).toEqual([])
    }
  })
})

// Entry chunk of the build at the start of the slice was 134,880 B gzip (v1.1 TC-C-1142). Measured at T-012: 132,929 B,
// with a budget of 134,500 B for later text. Later slices' catalogue text (both languages load with the entry) used that
// margin: data-tables v1.0 T-001 measured 134,502 B. Owner decision 2026-12-09: the budget is the pre-slice size it guards.
// Owner decision 2026-12-12: raised from 134,880 B for the financials catalogues (financials v1.0 T-006).
// Owner decision 2026-12-12: raised from 135,000 B for the stock notes editor wiring (stock-notes v1.0 T-005).
// Owner decision 2026-12-14: raised from 136,000 B for the Settings route and menu item (ai-providers v1.0 T-005).
const ENTRY_BUDGET = 136_500

describe('TC-C-1341 the production build', () => {
  let out = ''
  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), 'investhesis-vcm-build-'))
    const run = spawnSync('pnpm', ['exec', 'vite', 'build', '--outDir', out, '--emptyOutDir', '--sourcemap', 'false', '--manifest'], { cwd: WEB, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } })
    if (run.status !== 0) throw new Error(`vite build failed:\n${run.stdout}\n${run.stderr}`)
  }, 180_000)
  afterAll(() => rmSync(out, { recursive: true, force: true }))

  it('TC-C-1341 React Flow only in the chain-graph chunk, the entry within the budget, both catalogues in the entry, no outside URL', () => {
    const manifest = JSON.parse(text(join(out, '.vite/manifest.json'))) as Record<string, { file: string; isEntry?: boolean; imports?: string[] }>
    const entry = Object.values(manifest).find((v) => v.isEntry)
    const entryFile = join(out, entry?.file ?? '')
    const size = gzipSync(readFileSync(entryFile)).length
    console.log(`TC-C-1341 entry ${size} B gzip, budget ${ENTRY_BUDGET} B`)
    expect(size).toBeLessThanOrEqual(ENTRY_BUDGET)
    const js = walk(out).filter((f) => f.endsWith('.js'))
    expect(js.filter((f) => /react-flow__pane|xyflow/.test(text(f))).map((f) => f.split('/').pop())).toEqual([expect.stringMatching(/^chain-graph-/)])
    // Both catalogues load with the entry (statically imported chunks), so a language switch makes no request.
    const loadedWithEntry = [entry?.file, ...(entry?.imports ?? []).map((key) => manifest[key]?.file)].map((f) => text(join(out, f ?? ''))).join('\n')
    expect(loadedWithEntry).toContain('No value chains yet')
    expect(loadedWithEntry).toContain('ยังไม่มีห่วงโซ่คุณค่า')
    // The AI providers' key-page links (ai-providers v1.0, lazy settings chunk) are hrefs the investor opens in a new tab, never requested.
    // Redux (inside Recharts, in the lazy ring chunk) carries error-message URLs as text; they are never requested.
    const urls = js.flatMap((f) => [...text(f).matchAll(/https?:\/\/[^\s'"`)\\]+/g)].map((m) => m[0])).filter((u) => !/w3\.org|reactjs\.org|react\.dev|reactflow\.dev|github\.com|radix-ui|supabase|mozilla\.org|fb\.me|lucide|jsdelivr|json-schema|zod|localhost|example\.|flow\.dev|i18next\.com|reactrouter\.com|127\.0\.0\.1|probe\.invalid|redux\.js\.org|redux-toolkit\.js\.org|bit\.ly|prosemirror\.net|platform\.claude\.com|platform\.openai\.com|aistudio\.google\.com|\[?\$\{/i.test(u))
    expect(urls).toEqual([])
  })
})
