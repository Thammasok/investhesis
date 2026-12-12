import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = import.meta.dirname
const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? sources(p) : /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && f !== 'cases-helpers.tsx' ? [p] : []
  })

describe('notes sources', () => {
  it('TC-C-2853 never build markup from text, and use no markdown or sanitiser library', () => {
    const banned = /dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|generateHTML|DOMParser|from '(marked|markdown-it|dompurify|sanitize-html|remark[\w-]*|react-markdown)'/
    const offenders = sources(ROOT).filter((f) => banned.test(readFileSync(f, 'utf8')))
    expect(offenders).toEqual([])
  })

  it('TC-C-2853 `@tiptap/*` is imported by value only under editor/', () => {
    const offenders = sources(ROOT)
      .filter((f) => !f.includes('/editor/'))
      .filter((f) => /^import (?!type)[^\n]*from '@tiptap\//m.test(readFileSync(f, 'utf8')))
    expect(offenders).toEqual([])
  })
})
