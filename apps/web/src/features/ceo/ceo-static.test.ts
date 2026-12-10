import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) && !/\.test\.|cases-helpers/.test(e.name) ? [join(dir, e.name)] : [],
  )

const files = walk(import.meta.dirname)
const read = (file: string) => readFileSync(file, 'utf8')

describe('CEO text is never run as markup', () => {
  it('TC-C-2465: the CEO sources never use innerHTML-style APIs, a markdown renderer, a parser or a raw network call, and never log text', () => {
    expect(files.length).toBeGreaterThan(5)
    for (const file of files) {
      const text = read(file)
      expect(text, file).not.toMatch(/dangerouslySetInnerHTML|\.innerHTML|insertAdjacentHTML|DOMParser|['"](react-markdown|marked|dompurify)['"]/i)
      expect(text, file).not.toMatch(/\bconsole\.log\b/)
      // Every request goes through the ApiClient: no fetch or XHR in the CEO code.
      expect(text, file).not.toMatch(/(^|[^.\w])fetch\(|XMLHttpRequest/)
    }
  })

  it('TC-C-2488: the dialog scrolls inside a 90svh box from sm:max-w-md, and the section keeps Add year as icon plus text', () => {
    const dialog = read(join(import.meta.dirname, 'components', 'ceo-dialog.tsx'))
    for (const token of ['sm:max-w-md', 'max-h-[90svh]', 'overflow-y-auto', 'maxLength={4}', 'inputMode="numeric"']) expect(dialog).toContain(token)
    const section = read(join(import.meta.dirname, 'components', 'ceo-section.tsx'))
    expect(section).toMatch(/<PlusIcon aria-hidden="true" \/>\s*\{t\('section\.add'\)\}/)
    const card = read(join(import.meta.dirname, 'components', 'ceo-entry-card.tsx'))
    for (const token of ['flex-wrap', 'ms-auto', 'wrap-anywhere', 'line-clamp-2']) expect(card).toContain(token)
  })
})
