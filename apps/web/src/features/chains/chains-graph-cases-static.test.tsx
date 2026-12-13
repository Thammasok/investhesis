import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const WEB = join(import.meta.dirname, '..', '..', '..')
const SRC = join(WEB, 'src')
const GRAPH = join(SRC, 'features/chains/graph')
const walk = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((f) => {
        const p = join(dir, f)
        return statSync(p).isDirectory() ? walk(p) : [p]
      })
    : []
const text = (f: string) => readFileSync(f, 'utf8')
const nonTest = (dir: string) => walk(dir).filter((f) => /\.(ts|tsx|css)$/.test(f) && !/\.test\.tsx?$/.test(f))
const guarded = () => [...nonTest(GRAPH), join(SRC, 'features/chains/graph/chain-list.tsx')]

describe('static scans of the graph sources', () => {
  it('TC-C-1139: @xyflow is imported by value only from the canvas and its two nodes, with the read-only props in place', () => {
    const value = /(?:^|\n)\s*(?:import|export)\s+(?!type\b)[^;]*?from\s*['"]@xyflow\/[^'"]+['"]|(?:^|\n)\s*import\s*['"]@xyflow\/[^'"]+['"]/
    const files = walk(SRC).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && !/[\\/]test[\\/]/.test(f))
    const importers = files.filter((f) => value.test(text(f))).map((f) => relative(GRAPH, f)).sort()
    expect(importers).toEqual(['chain-graph.tsx', 'stage-group-node.tsx', 'stock-node.tsx'])
    // stock-node.tsx imports only the hidden anchors of the relation arrows (Handle, Position) and the NodeProps type
    expect(text(join(GRAPH, 'stock-node.tsx'))).toMatch(/import \{ Handle, Position, type NodeProps \} from '@xyflow\/react'/)
    expect(text(join(GRAPH, 'chain-graph-model.ts'))).not.toMatch(/from '@xyflow\/react'.*\n(?!.*type)/)
    for (const f of files) expect(text(f), relative(SRC, f)).not.toMatch(/@xyflow\/react\/dist\/style\.css|@xyflow\/system/)
    expect(text(join(GRAPH, 'chain-graph.css'))).toMatch(/@xyflow\/react\/dist\/base\.css/)
    const canvas = text(join(GRAPH, 'chain-graph.tsx'))
    for (const prop of ['nodesDraggable={false}', 'nodesConnectable={false}', 'elementsSelectable={false}', 'nodesFocusable={false}', 'edgesFocusable={false}', 'deleteKeyCode={null}', 'selectionKeyCode={null}', 'minZoom={MIN_ZOOM}', 'maxZoom={MAX_ZOOM}'])
      expect(canvas).toContain(prop)
    expect(canvas).toContain('const MIN_ZOOM = 0.2')
    expect(canvas).toContain('const MAX_ZOOM = 1.5')
    expect(canvas).not.toMatch(/onlyRenderVisibleElements|proOptions|hideAttribution|animated/)
    const pkg = JSON.parse(text(join(WEB, 'package.json'))) as { dependencies: Record<string, string> }
    expect(pkg.dependencies['@xyflow/react']).toBe('12.12.1')
  })

  it('TC-C-1140: no network call, no raw HTML, no storage write and no foreign URL in the graph sources', () => {
    const banned = [/\bfetch\s*\(/, /XMLHttpRequest/, /sendBeacon/, /WebSocket/, /EventSource/, /new Image\b/, /import\(\s*['"]https?:/, /\bapi\.(get|post|patch|put|delete)\b/, /dangerouslySetInnerHTML/, /innerHTML/, /markdown/i, /(?:local|session)Storage/]
    const hits = guarded().flatMap((f) => banned.filter((re) => re.test(text(f))).map((re) => `${relative(SRC, f)} ${re}`))
    expect(hits).toEqual([])
    const urls = guarded().flatMap((f) => [...text(f).matchAll(/https?:\/\/[^\s'"`)]+/g)].map((m) => `${relative(SRC, f)} ${m[0]}`))
    expect(urls).toEqual([])
  })

  it('TC-C-1141: the graph CSS borrows the theme tokens and imports only the base sheet', () => {
    const css = text(join(GRAPH, 'chain-graph.css'))
    const block = /\.react-flow\.chain-graph\s*\{([^}]*)\}/.exec(css)![1]!
    const vars = [...block.matchAll(/--xy-[\w-]+:\s*([^;]+);/g)].map((m) => m[1]!.trim())
    expect(vars.length).toBeGreaterThan(5)
    const allowed = new Set(['--card', '--foreground', '--muted-foreground', '--border', '--accent', '--background', '--ring'])
    for (const v of vars) {
      if (v === 'transparent' || v === 'none' || /^\d+$/.test(v)) continue
      const m = /^var\((--[\w-]+)\)$/.exec(v)
      expect(m, v).not.toBeNull()
      expect(allowed.has(m![1]!), v).toBe(true)
    }
    const code = css.replace(/\/\*[\s\S]*?\*\//g, '')
    expect(code).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|oklch\(/i)
    expect(code).not.toMatch(/\.dark\b/)
    expect([...css.matchAll(/@import\s+'([^']+)'/g)].map((m) => m[1])).toEqual(['@xyflow/react/dist/base.css'])
    expect(css).toContain('--xy-edge-stroke-width: 2')
    expect(css).toContain('--xy-background-pattern-dots-color: var(--border)')
    expect(css).toMatch(/outline: 2px solid var\(--foreground\)/)
    const importers = walk(SRC).filter((f) => /\.(ts|tsx)$/.test(f) && /chain-graph\.css/.test(text(f)) && !/\.test\./.test(f)).map((f) => relative(GRAPH, f))
    expect(importers).toEqual(['chain-graph.tsx'])
    // the stock node uses the same foreground outline
    expect(text(join(GRAPH, 'stock-node.tsx'))).toMatch(/focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground/)
  })
})

// pre-T-001 build (commit 153307d, the parent of d8f3805), measured with the same command: gzipped bytes of the entry chunk
// Owner decision 2026-12-12: raised from 134,880 B for the financials catalogues (financials v1.0 T-006).
// Owner decision 2026-12-12: raised from 135,000 B for the stock notes editor wiring (stock-notes v1.0 T-005).
// Owner decision 2026-12-14: raised from 136,000 B for the Settings route and menu item (ai-providers v1.0 T-005).
const BASELINE_ENTRY_GZIP = 136_500

describe('TC-C-1142 the production build', () => {
  let out = ''
  const files = () => walk(out)
  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), 'investhesis-graph-build-'))
    const run = spawnSync('pnpm', ['exec', 'vite', 'build', '--outDir', out, '--emptyOutDir', '--sourcemap', 'false', '--manifest'], { cwd: WEB, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } })
    if (run.status !== 0) throw new Error(`vite build failed:\n${run.stdout}\n${run.stderr}`)
  }, 180_000)
  afterAll(() => rmSync(out, { recursive: true, force: true }))

  it('TC-C-1142: only the chain-graph chunk holds React Flow, and its CSS is a separate file', () => {
    const js = files().filter((f) => f.endsWith('.js'))
    const holders = js.filter((f) => /react-flow__pane|xyflow/.test(text(f))).map((f) => f.split('/').pop()!)
    expect(holders).toHaveLength(1)
    expect(holders[0]).toMatch(/^chain-graph-.*\.js$/)
    const css = files().filter((f) => f.endsWith('.css'))
    expect(css.filter((f) => /react-flow__pane|react-flow__renderer/.test(text(f))).map((f) => f.split('/').pop())).toEqual([expect.stringMatching(/^chain-graph-.*\.css$/)])
  })

  it('TC-C-1142: the entry chunk is not larger than before the slice', () => {
    const manifest = JSON.parse(text(join(out, '.vite/manifest.json'))) as Record<string, { file: string; isEntry?: boolean; imports?: string[] }>
    const entry = Object.values(manifest).find((v) => v.isEntry)!
    const size = gzipSync(readFileSync(join(out, entry.file))).length
    console.log(`TC-C-1142 entry ${size} B gzip, baseline ${BASELINE_ENTRY_GZIP} B`)
    expect(size).toBeLessThanOrEqual(BASELINE_ENTRY_GZIP)
  })

  it('TC-C-1544: the relation arrow styles ship with the graph chunk, the entry grows by at most 2 KB gzip, and one file imports them', () => {
    const js = files().filter((f) => f.endsWith('.js'))
    const holders = js.filter((f) => /rel-strong/.test(text(f))).map((f) => f.split('/').pop()!)
    expect(holders.some((h) => /^chain-graph-.*\.js$/.test(h))).toBe(true)
    const css = files().filter((f) => f.endsWith('.css') && /rel-strong/.test(text(f))).map((f) => f.split('/').pop())
    expect(css).toEqual([expect.stringMatching(/^chain-graph-.*\.css$/)])
    const manifest = JSON.parse(text(join(out, '.vite/manifest.json'))) as Record<string, { file: string; isEntry?: boolean }>
    const entry = Object.values(manifest).find((v) => v.isEntry)!
    const size = gzipSync(readFileSync(join(out, entry.file))).length
    console.log(`TC-C-1544 entry ${size} B gzip, bound ${BASELINE_ENTRY_GZIP + 2048} B`)
    expect(size).toBeLessThanOrEqual(BASELINE_ENTRY_GZIP + 2048)
    const importers = walk(SRC).filter((f) => /\.(ts|tsx)$/.test(f) && /relation-edge\.css/.test(text(f)) && !/\.test\./.test(f)).map((f) => relative(GRAPH, f))
    expect(importers).toEqual(['chain-graph.tsx'])
  })
})
