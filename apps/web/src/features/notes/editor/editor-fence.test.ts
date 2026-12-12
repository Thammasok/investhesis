import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(import.meta.dirname, '../../..')
const walk = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((f) => {
        const p = join(dir, f)
        return statSync(p).isDirectory() ? walk(p) : [p]
      })
    : []
const sources = walk(SRC).filter((f) => /\.(ts|tsx)$/.test(f))
const text = (f: string) => readFileSync(f, 'utf8')
const rel = (f: string) => relative(SRC, f).split('\\').join('/')

const TIPTAP = /(?:from\s*|import\s*\(?\s*|require\(\s*)['"](?:@tiptap\/|prosemirror-)[^'"]*['"]/
const NOTE_EDITOR_IMPORT = /(?:^|\n)\s*(?:import|export)\s+(?!type\b)[^;'"]*?from\s*['"][^'"]*\/note-editor['"]/

describe('Tiptap import fence (stock-notes v1.0 T-004)', () => {
  it('TC-U-2818 @tiptap/* is imported only under features/notes/editor/', () => {
    expect(sources.length).toBeGreaterThan(100)
    const offenders = sources.filter((f) => TIPTAP.test(text(f))).map(rel)
    expect(offenders.length).toBeGreaterThan(0)
    expect(offenders.filter((f) => !f.startsWith('features/notes/editor/'))).toEqual([])
  })

  it('TC-U-2818 load-editor.ts holds the only dynamic import of the editor and nothing outside the folder imports it by value', () => {
    const dynamic = sources.filter((f) => !/\.test\.tsx?$/.test(f) && /import\(\s*['"][^'"]*\/note-editor['"]/.test(text(f))).map(rel)
    expect(dynamic).toEqual(['features/notes/editor/load-editor.ts'])
    const statics = sources.filter((f) => !rel(f).startsWith('features/notes/editor/') && NOTE_EDITOR_IMPORT.test(text(f))).map(rel)
    expect(statics).toEqual([])
  })

  it('TC-U-2818 the detector tells a Tiptap import from other text', () => {
    expect(TIPTAP.test(`import { useEditor } from '@tiptap/react'`)).toBe(true)
    expect(TIPTAP.test(`const E = lazy(() => import('@tiptap/core'))`)).toBe(true)
    expect(TIPTAP.test(`// uses @tiptap/react`)).toBe(false)
  })

  it('the @tiptap packages are pinned exactly', () => {
    const pkg = JSON.parse(readFileSync(join(SRC, '../package.json'), 'utf8')) as { dependencies: Record<string, string> }
    for (const name of ['@tiptap/react', '@tiptap/pm', '@tiptap/starter-kit', '@tiptap/extensions']) {
      expect(pkg.dependencies[name]).toMatch(/^\d+\.\d+\.\d+$/)
    }
  })
})
