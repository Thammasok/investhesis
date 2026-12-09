import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = path.resolve(import.meta.dirname, '..')

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

// shadcn's own components (components/ui) are generated; the rule covers what we write.
const sources = walk(SRC).filter(
  (f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.includes(`${path.sep}components${path.sep}ui${path.sep}`),
)

/** Every quoted string of a file with its line, to look at one class list at a time. */
function classLists(file: string): { line: number; text: string }[] {
  const text = readFileSync(file, 'utf8')
  const found: { line: number; text: string }[] = []
  for (const match of text.matchAll(/"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g)) {
    const line = text.slice(0, match.index).split('\n').length
    found.push({ line, text: match[1] ?? match[2] ?? match[3] ?? '' })
  }
  return found
}

describe('contrast rule (ux-design.md §Shared patterns)', () => {
  it('TC-C-180: text-muted-foreground is never on bg-muted', () => {
    const offenders = sources.flatMap((file) =>
      classLists(file)
        .filter(({ text }) => /(?<![\w:/-])text-muted-foreground\b/.test(text) && /(?<![\w:/-])bg-muted(?![\w/-])/.test(text))
        .map(({ line }) => `${path.relative(SRC, file)}:${line}`),
    )
    expect(offenders).toEqual([])
  })

  it('TC-C-180: table headers of the stock table sit on bg-background', () => {
    // The headers are drawn by the shared data table since data-tables v1.0; the stock table only chooses columns.
    const shared = readFileSync(path.join(SRC, 'components/data-table/data-table.tsx'), 'utf8')
    const heads = [...shared.matchAll(/<TableHead\b[\s\S]*?>/g)].map((m) => m[0])
    expect(heads.length).toBeGreaterThan(0)
    for (const head of heads) expect(head).toContain('bg-background')
    // Pinned header cells and the sticky header (import preview) are opaque too.
    const pinning = readFileSync(path.join(SRC, 'components/data-table/pinning.ts'), 'utf8')
    for (const name of ['PINNED_HEAD', 'PINNED_STICKY_HEAD', 'STICKY_HEAD']) expect(pinning).toMatch(new RegExp(`${name} = '[^']*bg-background`))
    for (const file of ['features/stocks/components/stock-table.tsx', 'features/stocks/components/stock-columns.tsx', 'features/stocks/components/stock-cells.tsx']) {
      expect(readFileSync(path.join(SRC, file), 'utf8')).not.toMatch(/bg-muted(?![\w/-])/)
    }
  })
})
