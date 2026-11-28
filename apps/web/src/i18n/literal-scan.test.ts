import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LITERAL_ALLOWLIST } from '@/i18n/literal-allowlist'
import { scanSource } from '@/i18n/literal-scan'

const SRC = join(import.meta.dirname, '..')

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sources(path)
    return /\.tsx?$/.test(name) ? [path] : []
  })
}

const rel = (path: string) => relative(SRC, path).split(sep).join('/')
const SKIP = [/\.test\.tsx?$/, /\.d\.ts$/, /^components\/ui\//, /^test\//, /^i18n\/locales\//, /cases-helpers\.tsx$/]

const FIXTURE = `import { toast } from 'sonner'
export function Fixture({ t }) {
  toast.success('Saved')
  return (
    <section>
      <p>Hello</p>
      <button aria-label="Close">{t('common:ok')}</button>
    </section>
  )
}
`

describe('English literal scan (NFR-003, ADR-010)', () => {
  it('TC-U-1057 the scanner reports JSX text, a text attribute and a toast, with line numbers', () => {
    const found = scanSource(FIXTURE, 'fixture.tsx')
    expect(found.map((f) => [f.line, f.text])).toEqual([
      [3, 'Saved'],
      [6, 'Hello'],
      [7, 'Close'],
    ])
  })

  it('TC-C-1040 every other shape is reported, and an allowlisted literal passes', () => {
    const source = `
export const A = () => (
  <div>
    <input placeholder="Search" title='Tip' />
    <img alt="Logo" />
    <p>{'A string child'}</p>
    <p>
      first line
      second line
    </p>
    <span aria-label={\`Label\`}>{t('x:y')}</span>
    <i>·</i>
    <b>{count}</b>
  </div>
)
const f = () => toast.error(\`Could not save\`)
const g = () => toast('Plain call')
const h = () => toast.error(t('problems:generic'))
`
    const found = scanSource(source, 'f.tsx')
    expect(found.map((f) => f.text)).toEqual([
      'Search',
      'Tip',
      'Logo',
      'A string child',
      'first line second line',
      'Label',
      'Could not save',
      'Plain call',
    ])
    const allowed = scanSource(source, 'f.tsx', [{ file: 'f.tsx', text: 'Logo', reason: 'brand' }])
    expect(allowed.map((f) => f.text)).not.toContain('Logo')
    // The allowlist is per file.
    expect(scanSource(source, 'f.tsx', [{ file: 'other.tsx', text: 'Logo', reason: 'x' }]).map((f) => f.text)).toContain(
      'Logo',
    )
  })

  it('TC-C-1040 the app source has no untranslated literal', () => {
    const findings = sources(SRC)
      .filter((path) => !SKIP.some((pattern) => pattern.test(rel(path))))
      .flatMap((path) => scanSource(readFileSync(path, 'utf8'), rel(path), LITERAL_ALLOWLIST))
    expect(findings.map((f) => `${f.file}:${f.line} ${f.kind} "${f.text}"`)).toEqual([])
  })

  it('TC-C-1040 the allowlist is short, every entry has a reason and still matches a literal', () => {
    expect(LITERAL_ALLOWLIST.length).toBeLessThanOrEqual(30)
    for (const entry of LITERAL_ALLOWLIST) {
      expect(entry.reason.trim().length, `${entry.file} "${entry.text}"`).toBeGreaterThan(10)
      const stale = scanSource(readFileSync(join(SRC, entry.file), 'utf8'), entry.file).some((f) => f.text === entry.text)
      expect(stale, `${entry.file} "${entry.text}" no longer appears`).toBe(true)
    }
  })

  it('TC-U-1057 adding <p>Hello</p> to a component makes the tree scan fail', () => {
    const path = join(SRC, 'components/page-header.tsx')
    const source = readFileSync(path, 'utf8')
    const broken = source.replace('{heading ?? title}', '{heading ?? title}<p>Hello</p>')
    expect(broken).not.toBe(source)
    expect(scanSource(broken, rel(path), LITERAL_ALLOWLIST).map((f) => f.text)).toContain('Hello')
  })
})
