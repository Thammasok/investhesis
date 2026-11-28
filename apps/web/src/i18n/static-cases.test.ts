import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { LENS_VALUES, MESSAGES } from '@investhesis/domain'
import { describe, expect, it } from 'vitest'
import { checkParity } from '@/i18n/bundle-parity'
import { resources } from '@/i18n/i18n'
import { LITERAL_ALLOWLIST } from '@/i18n/literal-allowlist'
import { scanSource } from '@/i18n/literal-scan'

// TC-C-1038, 1039, 1040 (allowlist), 1043, 1044 (i18n v2.0 T-008): static checks of the sources and catalogues.
// TC-C-1041 and TC-C-1042 read a production build and are in build-cases.test.ts.
const SRC = join(import.meta.dirname, '..')
const WEB = join(SRC, '..')

type Bundle = Record<string, Record<string, unknown>>
const clone = () => structuredClone(resources) as unknown as { en: Bundle; th: Bundle }

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sources(path)
    return /\.tsx?$/.test(name) ? [path] : []
  })
}
const rel = (path: string) => relative(SRC, path).split(sep).join('/')

describe('catalogue completeness', () => {
  it('TC-C-1038 the tree passes and each mutation fails naming the namespace and key', () => {
    expect(checkParity(resources.en, resources.th)).toEqual([])
    const cases: [string, (b: { en: Bundle; th: Bundle }) => void, string][] = [
      ['a key removed from th', (b) => void delete b.th.common.appName, 'common:appName'],
      ['an extra key in th', (b) => void (b.th.common.surprise = 'x'), 'common:surprise'],
      ['a changed variable', (b) => void (b.th.stocks.count_other = '{{n}} หุ้น'), 'stocks:count_other'],
      ['an empty string', (b) => void (b.th.common.appName = ''), 'common:appName'],
      ['a missing plural form in th', (b) => void delete b.th.stocks.count_other, 'stocks:count'],
    ]
    for (const [name, mutate, expected] of cases) {
      const b = clone()
      mutate(b)
      expect(checkParity(b.en, b.th).join('\n'), name).toContain(expected)
    }
  })

  it('TC-C-1038 Thai may omit _one, and a Thai _one key is accepted against an English pair (plural keys compare by base)', () => {
    const en = { stocks: { count_one: '{{count}} stock', count_other: '{{count}} stocks' } }
    expect(checkParity(en, { stocks: { count_other: '{{count}} หุ้น' } })).toEqual([])
    expect(checkParity(en, { stocks: { count_one: '{{count}} หุ้น', count_other: '{{count}} หุ้น' } })).toEqual([])
  })

  it('TC-C-1038 every LENS_VALUES entry, MESSAGES key and problem code has an entry in both languages, with no . or : in a value key', () => {
    for (const lng of ['en', 'th'] as const) {
      const values = resources[lng].lenses.values as unknown as Record<string, Record<string, string>>
      for (const [lens, list] of Object.entries(LENS_VALUES)) {
        for (const value of list) {
          expect(values[lens]?.[value], `${lng} lenses.values.${lens}.${value}`).toBeTruthy()
          expect(value).not.toMatch(/[.:]/)
        }
      }
      const validation = resources[lng].validation as Record<string, unknown>
      for (const key of Object.keys(MESSAGES)) expect(validation[key] ?? validation[`${key}_other`], `${lng} validation.${key}`).toBeTruthy()
    }
  })
})

describe('typed keys', () => {
  const fixture = readFileSync(join(SRC, 'i18n/types.fixture.ts'), 'utf8')
  const lineBefore = (call: string) => {
    const lines = fixture.split('\n')
    const at = lines.findIndex((l) => l.includes(call))
    return at > 0 ? (lines[at - 1] ?? '') : ''
  }

  it('TC-C-1039 the fixture holds a valid call and an expected error for each bad key (pnpm typecheck compiles it)', () => {
    expect(fixture).toMatch(/validCall: string = i18n\.t\('stocks:count', \{ count: 2 \}\)/)
    for (const call of ["i18n.t('stocks:doesNotExist')", "i18n.t('common:nope')"]) {
      expect(lineBefore(call), call).toMatch(/^\/\/ @ts-expect-error/)
    }
  })

  it.fails('TC-C-1039 [F-I18N-2] a plural key without its count is a type error', () => {
    expect(lineBefore("i18n.t('stocks:count', {})")).toMatch(/^\/\/ @ts-expect-error/)
  })
})

describe('literal scan allowlist', () => {
  it('TC-C-1040 the allowlist stays within the proposed ceiling of 30 and each entry has a reason (also checked in literal-scan.test.ts)', () => {
    expect(LITERAL_ALLOWLIST.length).toBeLessThanOrEqual(30)
    for (const entry of LITERAL_ALLOWLIST) expect(entry.reason.length).toBeGreaterThan(10)
    // The ceiling is not a target: today the list holds one entry.
    expect(LITERAL_ALLOWLIST.length).toBeLessThanOrEqual(5)
  })

  it('TC-C-1040 a template literal in toast.error and a multi-line JSX string are reported', () => {
    const found = scanSource("const a = () => toast.error(`Could not save`)\nconst b = () => <p>\n  first\n  second\n</p>\n", 'x.tsx')
    expect(found.map((f) => f.text)).toEqual(['Could not save', 'first second'])
  })
})

describe('fonts', () => {
  const css = readFileSync(join(SRC, 'index.css'), 'utf8')
  const fontCss = readFileSync(join(SRC, 'thai-font.css'), 'utf8')
  const main = readFileSync(join(SRC, 'main.tsx'), 'utf8')
  const stacks = [...css.matchAll(/--font-sans:\s*([^;]+);/g)].filter((m) => !(m[1] as string).startsWith('var(')).map((m) => (m[1] as string).split(',').map((f) => f.trim().replace(/^'|'$/g, '')))

  it('TC-C-1043 Noto Sans Thai Variable follows the first family and a generic family ends the stack, in light and dark', () => {
    expect(stacks.length).toBeGreaterThanOrEqual(2)
    for (const stack of stacks) {
      expect(stack[1]).toBe('Noto Sans Thai Variable')
      expect(['ui-sans-serif', 'sans-serif', 'system-ui']).toContain(stack.at(-1))
    }
  })

  it.fails("TC-C-1043 [F-I18N-1] --font-sans names 'Geist Variable' first (the installed family), so Geist is the Latin face", () => {
    for (const stack of stacks) expect(stack[0]).toBe('Geist Variable')
  })

  it('TC-C-1043 only the Thai subset file is imported, with a unicode-range covering U+0E01-0E5B (own @font-face in thai-font.css)', () => {
    expect(main).toMatch(/import '@\/thai-font\.css'/)
    expect(css).not.toMatch(/fontsource-variable\/noto-sans-thai/)
    expect(fontCss).toMatch(/noto-sans-thai-thai-wght-normal\.woff2/)
    expect(fontCss).not.toMatch(/latin|vietnamese/)
    expect(fontCss).toMatch(/unicode-range:[^;]*U\+0E01-0E5B/)
    expect(fontCss).toMatch(/src: url\('@fontsource-variable/)
  })
})

describe('clipping sites', () => {
  const SKIP = [/\.test\.tsx?$/, /^components\/ui\//, /^test\//, /cases-helpers/]
  const CLIPS = /\b(truncate|line-clamp-\d+|overflow-hidden)\b/
  const TIGHT = /\bleading-(none|tight)\b/

  it('TC-C-1044 no element outside components/ui combines truncate, line-clamp or overflow-hidden with leading-none or leading-tight', () => {
    const found: string[] = []
    for (const path of sources(SRC)) {
      if (SKIP.some((p) => p.test(rel(path)))) continue
      readFileSync(path, 'utf8').split('\n').forEach((line, i) => {
        if (CLIPS.test(line) && TIGHT.test(line)) found.push(`${rel(path)}:${i + 1}`)
      })
    }
    expect(found).toEqual([])
  })

  it('TC-C-1044 the shared Badge, the one reviewed site (overflow-hidden, h-5), swaps to normal leading and auto height under lang th', () => {
    const badge = readFileSync(join(SRC, 'components/ui/badge.tsx'), 'utf8')
    expect(badge).toMatch(/overflow-hidden/)
    expect(badge).toContain('[&:lang(th)]:h-auto')
    expect(badge).toContain('[&:lang(th)]:leading-normal')
  })

  it('TC-C-1044 the account menu summary and the sidebar header use leading-normal, not a tight leading', () => {
    for (const file of ['components/layout/sidebar/nav-user.tsx', 'components/layout/sidebar/app-sidebar.tsx']) {
      expect(readFileSync(join(SRC, file), 'utf8'), file).not.toMatch(TIGHT)
    }
    expect(readFileSync(join(WEB, 'src/components/layout/sidebar/nav-user.tsx'), 'utf8')).toContain('leading-normal')
  })
})
