import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { adbeFinancials } from '@/test/financials-fixtures'
import { apiOf, open, panel } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const here = import.meta.dirname
const files = (dir: string, keep: (name: string) => boolean): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return files(path, keep)
    return keep(name) ? [path] : []
  })
const source = /^(?!.*(\.test\.|cases-helpers)).*\.tsx?$/
const own = files(here, (n) => source.test(n))
const domain = files(join(here, '../../../../../packages/domain/src'), (n) => /^financials.*\.ts$/.test(n) && !/\.test\./.test(n))
const read = (path: string) => readFileSync(path, 'utf8')
const where = (path: string) => relative(join(here, '../../../../..'), path).split(sep).join('/')

const HOSTILE = ['<img src=x onerror=alert(1)>', '=HYPERLINK("x")', '**bold**', '[link](http://x)', 'אבג ‮ x̧̊', 'x'.repeat(10_000)]

describe('Financials text and static guards (TC-C-2686, 2689, 2692)', () => {
  it('TC-C-2686 hostile labels render as text only; a long label is cut in the cell and keeps its text in title', async () => {
    const data = adbeFinancials()
    const income = data.statements.income
    const items = HOSTILE.map((label, i) => ({ key: `hostile${i}`, label, parent: null, kind: 'money' as const }))
    income.items.push(...items)
    for (const item of items) income.annual.values[item.key] = income.annual.periods.map(() => '1000')
    await open('?tab=financials', apiOf(data))

    expect(panel().querySelector('img')).toBeNull()
    expect(panel().querySelector('a[href="http://x"]')).toBeNull()
    expect(within(panel()).getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument()
    expect(within(panel()).getByText('=HYPERLINK("x")')).toBeInTheDocument()
    expect(within(panel()).getByText('**bold**')).toBeInTheDocument()
    expect(within(panel()).getByText('[link](http://x)')).toBeInTheDocument()
    const long = within(panel()).getByText('x'.repeat(10_000))
    expect(long).toHaveAttribute('title', 'x'.repeat(10_000))
    expect(long).toHaveClass('truncate')
  })

  it('TC-C-2686 the folder has no dangerouslySetInnerHTML, innerHTML or markdown library', () => {
    expect(own.length).toBeGreaterThan(10)
    for (const file of own) {
      const text = read(file)
      expect([where(file), /dangerouslySetInnerHTML|\.innerHTML|outerHTML|insertAdjacentHTML/.test(text)]).toEqual([where(file), false])
      expect([where(file), /from ['"](marked|markdown-it|react-markdown|remark|rehype|showdown|snarkdown|mdx)/.test(text)]).toEqual([where(file), false])
    }
  })

  it('TC-C-2689 no float parse or formatting of a value string, and no outside URL, in the feature or in the domain files', () => {
    for (const file of [...own, ...domain]) {
      const text = read(file)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '')
        // Calendar parts of a YYYY-MM-DD date are integers, not figures.
        .replace(/const \[y, mo, d\] = \[Number\(m\[1\]\), Number\(m\[2\]\), Number\(m\[3\]\)\]/, '')
      const hits = [/parseFloat\(/, /\bNumber\(/, /\btoFixed\(/, /[=(,:]\s*\+[a-z]/i, /\bparseInt\([^)]*\)\s*\//].filter((re) => re.test(text)).map(String)
      expect([where(file), hits]).toEqual([where(file), []])
      expect([where(file), /https?:\/\//.test(text.replace(/https?:\/\/finance\.yahoo\.com[^'"`\s]*/g, ''))]).toEqual([where(file), false])
    }
  })

  it('TC-C-2689 fetch is used nowhere in the feature: the dialog and the actions go through the api client', () => {
    for (const file of own) expect([where(file), /\bfetch\(/.test(read(file))]).toEqual([where(file), false])
    for (const file of own.filter((f) => /financials-import|financials-actions|period-/.test(f))) expect(read(file)).not.toMatch(/XMLHttpRequest|navigator\.sendBeacon/)
  })

  it('TC-C-2692 the stock-tab tests are on four tabs and no longer use financials as a bad value', () => {
    const dir = join(here, '../stocks')
    const tests = files(dir, (n) => /^stock-tab.*\.test\.tsx?$/.test(n))
    expect(tests.length).toBeGreaterThanOrEqual(4)
    for (const file of tests) {
      const text = read(file)
      expect([where(file), /getAllByRole\('tab'\)\)\.toHaveLength\(3\)/.test(text)]).toEqual([where(file), false])
      expect([where(file), /tab=financials['"`]?\s*(is|as)\s+(a\s+)?bad/i.test(text)]).toEqual([where(file), false])
    }
    expect(tests.map(read).join('\n')).toContain('toHaveLength(4)')
    const e2e = readFileSync(join(here, '../../../../../e2e/st-tabs.spec.ts'), 'utf8')
    expect(e2e).not.toMatch(/\['financials', 'CEO'\]/)
  })
})
