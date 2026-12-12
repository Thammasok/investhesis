import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkParity } from '@/i18n/bundle-parity'
import en from '@/i18n/locales/en/notes'
import th from '@/i18n/locales/th/notes'
import enStocks from '@/i18n/locales/en/stocks'
import thStocks from '@/i18n/locales/th/stocks'
import { LITERAL_ALLOWLIST } from '@/i18n/literal-allowlist'
import { scanSource } from '@/i18n/literal-scan'

const DIR = import.meta.dirname
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : []
  })
const flat = (v: unknown, prefix = ''): string[] =>
  typeof v === 'string' ? [prefix] : Object.entries(v as object).flatMap(([k, c]) => flat(c, prefix ? `${prefix}.${k}` : k))

describe('notes catalogue and literals (cases)', () => {
  it('TC-C-2892: the en and th notes catalogues have the same keys, and plurals follow each language', () => {
    expect(checkParity({ notes: en as never }, { notes: th as never })).toEqual([])
    const enKeys = flat(en)
    for (const key of enKeys.filter((k) => k.endsWith('_one'))) expect(enKeys).toContain(key.replace(/_one$/, '_other'))
    expect(flat(th).filter((k) => k.endsWith('_one'))).toEqual([])
    // the stocks sentence added for the Delete stock dialog
    const sentence = (o: unknown) => flat(o).filter((k) => /notes?/i.test(k) && /delete/i.test(k))
    expect(sentence(enStocks).length).toBeGreaterThan(0)
    expect(sentence(thStocks).sort()).toEqual(expect.arrayContaining(sentence(enStocks).filter((k) => !k.endsWith('_one')).sort()))
  })

  it('TC-C-2892: the literal scan finds no English literal in features/notes and the allowlist stays within its ceiling', () => {
    const found = files(DIR)
      .filter((p) => !/\.test\.tsx?$|cases-helpers\.tsx$|\.d\.ts$/.test(p))
      .flatMap((p) => scanSource(readFileSync(p, 'utf8'), relative(join(DIR, '..', '..'), p).split(sep).join('/'), LITERAL_ALLOWLIST))
    expect(found).toEqual([])
    expect(LITERAL_ALLOWLIST.length).toBeLessThanOrEqual(30)
    expect(LITERAL_ALLOWLIST.filter((e) => JSON.stringify(e).includes('features/notes'))).toEqual([])
  })

  it('TC-C-2896: the four @tiptap packages are exact and share one version, and the toggle imports the shared cn', () => {
    const pkg = JSON.parse(readFileSync(join(DIR, '..', '..', '..', 'package.json'), 'utf8')) as { dependencies: Record<string, string> }
    const tiptap = Object.entries(pkg.dependencies).filter(([name]) => name.startsWith('@tiptap/'))
    expect(tiptap).toHaveLength(4)
    for (const [name, version] of tiptap) expect([name, /^\d+\.\d+\.\d+$/.test(version)]).toEqual([name, true])
    expect(new Set(tiptap.map(([, v]) => v)).size).toBe(1)
    const toggle = readFileSync(join(DIR, '..', '..', 'components', 'ui', 'toggle.tsx'), 'utf8')
    expect(toggle).toContain('from "@/lib/utils"')
    expect(toggle).not.toContain('from "cn"')
  })
})
