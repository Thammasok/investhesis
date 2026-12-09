import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(import.meta.dirname, '../../../..')
const walk = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((f) => {
        const p = join(dir, f)
        return statSync(p).isDirectory() ? walk(p) : [p]
      })
    : []
const sources = walk(SRC).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && !/[\\/]test[\\/]/.test(f))
const text = (f: string) => readFileSync(f, 'utf8')
const name = (f: string) => relative(join(SRC, '..'), f)

// A value import: not `import type`, of the package or of the shadcn chart (the alias or a relative path).
const MODULE = String.raw`(?:recharts|@\/components\/ui\/chart|(?:\.{1,2}\/)+(?:components\/)?ui\/chart|\.\/chart)`
const VALUE_IMPORT = new RegExp(String.raw`(?:^|\n)\s*(?:import|export)\s+(?!type\b)[^;'"]*?from\s*['"]${MODULE}['"]|(?:^|\n)\s*import\s*['"]${MODULE}['"]|import\(\s*['"]${MODULE}['"]`)
const ALLOWED = ['src/components/ui/chart.tsx', 'src/features/portfolios/components/ring/portfolio-ring.tsx']

describe('Recharts import fence (portfolios v1.2 ADR-004, NFR-002)', () => {
  it('TC-U-2222 only ring/portfolio-ring.tsx and components/ui/chart.tsx import Recharts or the shadcn chart', () => {
    expect(sources.length).toBeGreaterThan(100)
    const offenders = sources.filter((f) => VALUE_IMPORT.test(text(f))).map(name)
    expect(offenders.sort()).toEqual([...ALLOWED].sort())
  })

  it('TC-U-2222 load-ring.ts holds the only dynamic import of the ring', () => {
    const dynamic = sources.filter((f) => /import\(\s*['"][^'"]*portfolio-ring['"]/.test(text(f))).map(name)
    expect(dynamic).toEqual(['src/features/portfolios/components/ring/load-ring.ts'])
    // A type-only import of the ring's props is fine: it is erased.
    const staticImports = sources.filter((f) => /(?:^|\n)\s*(?:import|export)\s+(?!type\b)[^;'"]*?from\s*['"][^'"]*portfolio-ring['"]/.test(text(f))).map(name)
    expect(staticImports).toEqual([])
  })

  it('TC-U-2222 the detector tells a value import from a type import', () => {
    expect(VALUE_IMPORT.test(`import { Pie } from 'recharts'`)).toBe(true)
    expect(VALUE_IMPORT.test(`import type { PieProps } from 'recharts'`)).toBe(false)
    expect(VALUE_IMPORT.test(`import { ChartContainer } from '@/components/ui/chart'`)).toBe(true)
    expect(VALUE_IMPORT.test(`const C = lazy(() => import('recharts'))`)).toBe(true)
    expect(VALUE_IMPORT.test(`import { type PieProps } from 'recharts'`)).toBe(true)
  })

  it('recharts is pinned exactly', () => {
    const pkg = JSON.parse(readFileSync(join(SRC, '../package.json'), 'utf8')) as { dependencies: Record<string, string> }
    expect(pkg.dependencies['recharts']).toMatch(/^\d+\.\d+\.\d+$/)
  })

  it('the shadcn chart imports cn from the app alias', () => {
    expect(text(join(SRC, 'components/ui/chart.tsx'))).toContain('from "@/lib/utils"')
  })
})
