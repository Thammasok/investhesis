import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { checkParity } from '@/i18n/bundle-parity'
import { i18n, resources } from '@/i18n/i18n'

type Bundle = Record<string, Record<string, unknown>>
const clone = (): { en: Bundle; th: Bundle } => structuredClone(resources) as unknown as { en: Bundle; th: Bundle }

describe('catalogue parity', () => {
  it('TC-U-1015 the real catalogues pass and each kind of drift fails naming the key', () => {
    expect(checkParity(resources.en, resources.th)).toEqual([])

    const missing = clone()
    delete missing.th.common.appName
    expect(checkParity(missing.en, missing.th).join('\n')).toContain('common:appName')

    const extra = clone()
    extra.th.common.surprise = 'x'
    expect(checkParity(extra.en, extra.th).join('\n')).toContain('common:surprise')

    const variable = clone()
    variable.en.stocks = { count_other: '{{count}} stocks' }
    variable.th.stocks = { count_other: '{{n}} หุ้น' }
    expect(checkParity(variable.en, variable.th).join('\n')).toContain('stocks:count_other')

    const empty = clone()
    ;(empty.th.common as Record<string, unknown>).appName = ''
    expect(checkParity(empty.en, empty.th).join('\n')).toContain('common:appName')
  })

  it('TC-U-1016 plural keys are compared by base key', () => {
    const en = { stocks: { count_one: '{{count}} stock', count_other: '{{count}} stocks' } }
    expect(checkParity(en, { stocks: { count_other: '{{count}} หุ้น' } })).toEqual([])
    expect(checkParity(en, { stocks: {} }).join('\n')).toContain('stocks:count')
  })

  it('TC-U-1017 Thai plural resolves to the single form', async () => {
    await i18n.changeLanguage('th')
    expect([1, 5].map((count) => i18n.t('stocks:count', { count }))).toEqual(['1 หุ้น', '5 หุ้น'])
    await i18n.changeLanguage('en')
    expect([1, 5].map((count) => i18n.t('stocks:count', { count }))).toEqual(['1 stock', '5 stocks'])
  })
})

describe('catalogue size', () => {
  it('NFR-002 the gzipped catalogues stay within 72 kB (raised from 60 for the stock notes text, owner decision 2026-12-12; from 52 for the financials starter-tree names, T-006, owner to confirm; from 44 by the owner, 2026-12-08, portfolios; from 40 on 2026-12-06, favorite-stocks)', () => {
    // The catalogues are TypeScript modules (`as const`, so t() can check {{variables}}); their JSON
    // form is what a bundler would ship, so size that.
    let total = 0
    for (const bundle of Object.values(resources)) {
      for (const catalogue of Object.values(bundle)) total += gzipSync(JSON.stringify(catalogue)).length
    }
    expect(total).toBeLessThanOrEqual(72 * 1024)
  })
})
