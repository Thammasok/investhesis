import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { NATIVE_ALLOWLIST } from '@/components/native-scan/native-allowlist'
import { scanNativeElements } from '@/components/native-scan/native-element-scan'
import { expectNoEnglish } from '@/i18n/cases-helpers'
import { i18n } from '@/i18n/i18n'
import { LITERAL_ALLOWLIST } from '@/i18n/literal-allowlist'
import { scanSource } from '@/i18n/literal-scan'
import en from '@/i18n/locales/en/portfolios'
import th from '@/i18n/locales/th/portfolios'
import { renderApp } from '@/test/render-app'
import { ovApi, OV_A, ovAStocks, section, thbPortfolio, thbStock, usStock } from './overview-case-helpers'

// portfolio-overview T-005: TC-C-3166 (Thai and the catalogues), TC-C-3168 (structure of every state), TC-C-3169 (rule scans).
const flat = (o: unknown, prefix = ''): Record<string, string> =>
  Object.fromEntries(Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => (typeof v === 'string' ? [[`${prefix}${k}`, v]] : Object.entries(flat(v, `${prefix}${k}.`)))))
const base = (key: string) => key.replace(/_(one|other)$/, '')
const holes = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]!).sort()

describe('TC-C-3166 Thai and the catalogues', () => {
  const enKeys = flat((en as { overview: object }).overview)
  const thKeys = flat((th as { overview: object }).overview)

  it('TC-C-3166 every overview.* key exists in en and th, none is empty, and the placeholders match', () => {
    const thBases = new Map(Object.entries(thKeys).map(([k, v]) => [base(k), v]))
    for (const [key, text] of Object.entries(enKeys)) {
      expect(text, `en ${key}`).not.toBe('')
      const other = thBases.get(base(key))
      expect(other, `th ${base(key)}`).toBeTruthy()
      // The count is a placeholder of the plural forms only; Thai has no singular, its count is still named.
      expect(holes(other as string).filter((h) => h !== 'count'), key).toEqual(holes(text).filter((h) => h !== 'count'))
    }
    for (const key of Object.keys(thKeys)) expect(Object.keys(enKeys).map(base), `en ${key}`).toContain(base(key))
  })

  it('TC-C-3166 the section reads in Thai with the app number format and the Latin codes kept', async () => {
    await i18n.changeLanguage('th')
    renderApp('/portfolios', ovApi())
    const ov = await section()
    for (const text of ['ภาพรวม', 'รวมทั้งหมด', 'ลงทุนตามต้นทุน', 'เงินสด', 'ตามพอร์ต', 'ตามสกุลเงินและตลาด', 'ที่อัตรา ฿35.00 ต่อ USD', '฿333,150.00', '$7,990.00']) expect(ov.getAllByText(new RegExp(text.replace(/[$.]/g, '\\$&'))).length, text).toBeGreaterThan(0)
    expect(ov.getByRole('button', { name: 'แสดงพอร์ตของ ADBE' })).toBeInTheDocument()
    await expectNoEnglish('overview', ['USD', 'THB', 'US', /Dime|Main/, /(PTT|AAPL|ADBE)( Inc\.)?/])
  })

  it('TC-C-3166 without a rate the not-counted words are Thai', async () => {
    await i18n.changeLanguage('th')
    renderApp('/portfolios', ovApi(OV_A, ovAStocks(), null))
    const ov = await section()
    expect(ov.getAllByText(/ไม่ได้นับ/).length).toBeGreaterThan(0)
    await expectNoEnglish('overview no rate', ['USD', 'THB', 'US', /Dime|Main/, /(PTT|AAPL|ADBE)( Inc\.)?/])
  })
})

describe('TC-C-3168 the structure of every state', () => {
  const kO = usStock('KO', [], { holding: { shares: null, averageCost: null, costCurrency: 'USD' } })
  const states: [string, () => ReturnType<typeof ovApi>][] = [
    ['full', () => ovApi()],
    ['no rate', () => ovApi(OV_A, ovAStocks(), null)],
    ['held-unknown', () => ovApi(OV_A, [...ovAStocks(), kO])],
    ['one portfolio', () => ovApi([thbPortfolio('a', 'A', '1000.00', '10.0000', { heldStocks: 1 })], [thbStock('PTT', [['a', '10.0000', '100.0000']])], null)],
    ['cash only', () => ovApi([thbPortfolio('a', 'A', null, '100.0000'), thbPortfolio('b', 'B', null)], [], null)],
    ['total zero', () => ovApi([thbPortfolio('a', 'A', null), thbPortfolio('b', 'B', null)], [], null)],
  ]
  const named = (el: HTMLElement) => (el.getAttribute('aria-label') ?? '') !== '' || (el.textContent ?? '').trim() !== '' || el.hasAttribute('aria-labelledby')

  it.each(states.flatMap(([name, make]) => [[name, make, 'en'] as const, [name, make, 'th'] as const]))('TC-C-3168 %s in %s: one named section, heading levels in order, captions, names and no unnamed control', async (_name, make, lang) => {
    await i18n.changeLanguage(lang)
    renderApp('/portfolios', make())
    const ov = await section()
    const region = screen.getAllByRole('region', { name: lang === 'en' ? 'Overview' : 'ภาพรวม' })
    expect(region).toHaveLength(1)
    const levels = ov.getAllByRole('heading').map((h) => Number(h.tagName[1]))
    expect(levels[0]).toBe(2)
    levels.forEach((l, i) => i > 0 && expect(l - levels[i - 1]!, `heading ${i}`).toBeLessThanOrEqual(1))
    for (const table of ov.queryAllByRole('table')) expect(table.querySelector('caption')?.textContent, 'table caption').toBeTruthy()
    for (const figure of ov.queryAllByRole('figure')) expect(figure.querySelector('figcaption')?.textContent).toBeTruthy()
    for (const control of [...ov.queryAllByRole('button'), ...ov.queryAllByRole('link')]) expect(named(control), control.outerHTML.slice(0, 80)).toBe(true)
    for (const swatch of document.querySelectorAll('td span.rounded-sm')) expect(swatch).toHaveAttribute('aria-hidden', 'true')
    expect(ov.queryAllByRole('definition').length).toBeGreaterThan(0)
    if (_name === 'no rate') expect(ov.getByRole('alert')).toBeInTheDocument()
  })

  it('TC-C-3168 a row expanded: the disclosure has a name, aria-expanded and a controlled block, and the table has its caption', async () => {
    renderApp('/portfolios', ovApi())
    const t = await screen.findByRole('table', { name: 'Combined holdings of all portfolios' })
    const button = within(t).getByRole('button', { name: 'Show portfolios of ADBE' })
    expect(button).toHaveAttribute('aria-controls')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(t.querySelector('caption')).toHaveTextContent('Combined holdings of all portfolios')
  })
})

describe('TC-C-3169 the rule scans', () => {
  const SRC = join(import.meta.dirname, '../../..')
  const rel = (f: string) => relative(SRC, f).split(sep).join('/')
  const files = readdirSync(import.meta.dirname)
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !/fixtures|case-helpers/.test(f))
    .map((f) => join(import.meta.dirname, f))

  it('TC-C-3169 the overview files add no native element and no allowlist entry', () => {
    expect(files.length).toBeGreaterThan(5)
    const found = files.filter((f) => f.endsWith('.tsx')).flatMap((f) => scanNativeElements(readFileSync(f, 'utf8'), rel(f)))
    expect(found).toEqual([])
    expect(NATIVE_ALLOWLIST.filter((a) => a.file.startsWith('features/portfolios/overview'))).toEqual([])
  })

  it('TC-C-3169 no literal English or Thai text outside t(), and no literal colour in a style', () => {
    const allowed = new Set(LITERAL_ALLOWLIST.map((a: { file: string }) => a.file))
    const found = files.flatMap((f) => scanSource(readFileSync(f, 'utf8'), rel(f)).map((x) => `${rel(f)}:${x.line} ${x.text}`))
    expect(found.filter((x) => !allowed.has(x.split(':')[0] as string))).toEqual([])
    for (const f of files) expect(readFileSync(f, 'utf8'), rel(f)).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(/)
  })
})
