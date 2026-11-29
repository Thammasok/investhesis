import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(import.meta.dirname, '../../..')
const GRAPH = join(SRC, 'features/chains/graph')
const walk = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((f) => {
        const p = join(dir, f)
        return statSync(p).isDirectory() ? walk(p) : [p]
      })
    : []
const sources = (dir: string) => walk(dir).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f))
const name = (f: string) => relative(SRC, f)
const text = (f: string) => readFileSync(f, 'utf8')

const ALLOWED = ['chain-graph.tsx', 'stage-group-node.tsx', 'stock-node.tsx'].map((f) => join(GRAPH, f))
// A value import: any import or export-from of the package that is not `import type { ... }`.
const VALUE_IMPORT = /(?:^|\n)\s*(?:import|export)\s+(?!type\b)[^;]*?from\s*['"]@xyflow\/(?:react|system)(?:\/[^'"]*)?['"]|(?:^|\n)\s*import\s*['"]@xyflow\/[^'"]+['"]|import\(\s*['"]@xyflow\//
const ANY_IMPORT = /['"]@xyflow\//

describe('React Flow import fence', () => {
  it('TC-U-1102 value imports of @xyflow are only in chain-graph, stage-group-node and stock-node', () => {
    const all = walk(SRC).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && !/[\\/]test[\\/]/.test(f))
    expect(all.length).toBeGreaterThan(50)
    const offenders = all.filter((f) => VALUE_IMPORT.test(text(f)) && !ALLOWED.includes(f)).map(name)
    expect(offenders).toEqual([])
    // the model, when it exists, mentions the package only through `import type`
    const model = join(GRAPH, 'chain-graph-model.ts')
    if (existsSync(model)) {
      expect(VALUE_IMPORT.test(text(model))).toBe(false)
      for (const line of text(model).split('\n').filter((l) => ANY_IMPORT.test(l))) expect(line).toMatch(/^\s*import type\b/)
    }
  })

  it('TC-U-1102 the detector tells a value import from a type import', () => {
    expect(VALUE_IMPORT.test(`import { ReactFlow } from '@xyflow/react'`)).toBe(true)
    expect(VALUE_IMPORT.test(`import type { Node } from '@xyflow/react'`)).toBe(false)
    expect(VALUE_IMPORT.test(`import '@xyflow/react/dist/base.css'`)).toBe(true)
    expect(VALUE_IMPORT.test(`const C = lazy(() => import('@xyflow/react'))`)).toBe(true)
    expect(VALUE_IMPORT.test(`export { Position } from '@xyflow/system'`)).toBe(true)
    expect(VALUE_IMPORT.test(`import { type Node } from '@xyflow/react'`)).toBe(true)
  })

  it('TC-U-1103 the graph folder makes no network call', () => {
    const banned = [/\bfetch\s*\(/, /XMLHttpRequest/, /\bapi\.(get|post|patch|delete|download)\s*\(/, /\bnavigator\.sendBeacon/]
    const hits = sources(GRAPH).flatMap((f) => banned.filter((re) => re.test(text(f))).map((re) => `${name(f)} ${re}`))
    expect(hits).toEqual([])
  })
})
