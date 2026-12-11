import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { CONCENTRATION_LENSES, EXPORT_COLUMNS, STOCK_FILTERS } from '@investhesis/domain'
import { describe, expect, it } from 'vitest'

// CEO Style T-007, TC-C-2493: the suites that count lenses, filters, CSV columns and the backup version say the new numbers.
const ROOT = join(import.meta.dirname, '..', '..', '..', '..', '..')
const walk = (dir: string): string[] =>
  existsSync(dir) ? readdirSync(dir).flatMap((f) => (f === 'node_modules' || f === '.output' ? [] : statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)])) : []
const tests = (dir: string, pattern = /\.(test|spec)\.tsx?$/) => walk(join(ROOT, dir)).filter((f) => pattern.test(f))
const text = (f: string) => readFileSync(f, 'utf8')
const hits = (files: string[], re: RegExp) => files.filter((f) => !f.endsWith('ceo-suites.test.ts') && re.test(text(f))).map((f) => relative(ROOT, f))

describe('TC-C-2493 the updated suites assert the new numbers', () => {
  it('the domain says 17 lenses, 27 CSV columns and a CEO style filter', () => {
    expect(CONCENTRATION_LENSES).toHaveLength(17)
    expect(CONCENTRATION_LENSES.map((l) => l.key)).toContain('ceoStyle')
    expect(EXPORT_COLUMNS).toHaveLength(27)
    expect(STOCK_FILTERS.map((f) => f.key)).toContain('ceoStyle')
  })

  it('no suite still asserts BackupV8 as the current backup or formatVersion 8 on a read-back', () => {
    const files = [...tests('apps/api/src/modules/exports'), ...tests('e2e', /\.spec\.ts$/), ...tests('apps/web/src', /\.test\.tsx?$/), ...tests('scripts', /\.test\.ts$/)]
    expect(hits(files, /formatVersion\)?\.toBe\(8\)|BackupV8\.(parse|safeParse)/)).toEqual([])
  })

  it('no suite still counts 26 CSV columns or 16 lenses', () => {
    const files = [...tests('apps/api/src'), ...tests('e2e', /\.spec\.ts$/), ...tests('apps/web/src'), ...tests('packages/domain/src')]
    expect(hits(files, /EXPORT_COLUMNS\)\.toHaveLength\(26\)|split\(','\)\)\.toHaveLength\(26\)|CONCENTRATION_LENSES\)\.toHaveLength\(16\)|seventeen.*sixteen/)).toEqual([])
    expect(hits(tests('apps/web/src/features/concentration'), /toHaveLength\(17\)/).length).toBeGreaterThan(0)
  })

  it('the suites that list the sheet and Group by options name CEO style', () => {
    expect(hits(tests('apps/web/src/features/stock-filters'), /'CEO style'/).length).toBeGreaterThan(0)
    expect(hits(tests('apps/web/src/features/concentration'), /'CEO style'/).length).toBeGreaterThan(0)
    expect(hits(tests('apps/web/src/features/exports'), /ceo_style/).length).toBeGreaterThan(0)
    expect(hits(tests('apps/api/src/modules/exports'), /BackupV10/).length).toBeGreaterThan(0)
  })
})
