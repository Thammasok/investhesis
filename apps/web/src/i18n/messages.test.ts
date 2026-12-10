import { MESSAGES } from '@investhesis/domain'
import { describe, expect, it } from 'vitest'
import { i18n, resources } from '@/i18n/i18n'
import { ruleOf, validationText } from '@/i18n/messages'

/** One sample text per MESSAGES key (function messages called with arguments). */
const SAMPLES: Record<keyof typeof MESSAGES, string> = Object.fromEntries(
  Object.entries(MESSAGES).map(([key, value]) => {
    if (typeof value === 'string') return [key, value]
    if (key === 'oneOf') return [key, MESSAGES.oneOf(['USD', 'THB'])]
    if (key === 'exchangeForMarket') return [key, MESSAGES.exchangeForMarket('TH', ['SET', 'mai'])]
    if (key === 'indexForMarket') return [key, MESSAGES.indexForMarket('TH', ['SET', 'mai'])]
    if (key === 'ceoYearRange') return [key, MESSAGES.ceoYearRange(2026)]
    if (key === 'chainExists') return [key, MESSAGES.chainExists('AI & Semis', 3)]
    if (key === 'chainUnknownPosition') return [key, MESSAGES.chainUnknownPosition('Sideways')]
    if (key === 'chainPositionConflict') return [key, MESSAGES.chainPositionConflict('AI')]
    throw new Error(`no sample for MESSAGES.${key}`)
  }),
) as Record<keyof typeof MESSAGES, string>

// The domain gives some rules the same text (exchangeForMarket and indexForMarket, the three
// "1-60 characters" lengths), so no lookup can tell them apart; every such key exists in the
// catalogue and ruleOf answers with one of them.
const sameText = (key: string) => Object.keys(SAMPLES).filter((k) => SAMPLES[k as keyof typeof MESSAGES] === SAMPLES[key as keyof typeof MESSAGES])

describe('ruleOf', () => {
  it('TC-U-1032 identifies static messages', () => {
    expect(ruleOf('is required')).toEqual({ rule: 'required', params: {} })
    expect(ruleOf(MESSAGES.tickerFormat)).toEqual({ rule: 'tickerFormat', params: {} })
    expect(ruleOf("can't be in the future")).toEqual({ rule: 'thesisDateFuture', params: {} })
  })

  it('TC-U-1033 identifies function messages and their parameters', () => {
    expect(ruleOf(MESSAGES.oneOf(['USD', 'THB']))).toEqual({ rule: 'oneOf', params: { values: 'USD, THB' } })
    expect(ruleOf(MESSAGES.exchangeForMarket('TH', ['SET', 'mai']))).toEqual({
      rule: 'exchangeForMarket',
      params: { market: 'TH', allowed: 'SET or mai' },
    })
    expect(ruleOf(MESSAGES.chainExists('AI & Semis', 3))).toEqual({
      rule: 'chainExists',
      params: { name: 'AI & Semis', count: 3 },
    })
    expect(ruleOf(MESSAGES.chainExists('Solo', 1))?.params).toEqual({ name: 'Solo', count: 1 })
    // A value that itself looks like pattern syntax is captured whole.
    expect(ruleOf(MESSAGES.oneOf(['a.b', '(x)']))?.params).toEqual({ values: 'a.b, (x)' })
  })

  it('TC-U-1034 every MESSAGES entry is covered, in both languages, and unknown text is generic', async () => {
    const th = resources.th.validation as Record<string, unknown>
    const en = resources.en.validation as Record<string, unknown>
    for (const key of Object.keys(MESSAGES)) {
      expect(Object.keys(en).some((k) => k === key || k.startsWith(`${key}_`)), `en has ${key}`).toBe(true)
      expect(Object.keys(th).some((k) => k === key || k.startsWith(`${key}_`)), `th has ${key}`).toBe(true)
    }
    await i18n.changeLanguage('th')
    for (const [key, text] of Object.entries(SAMPLES)) {
      expect(sameText(key), key).toContain(ruleOf(text)?.rule)
      expect(ruleOf(text)?.rule === key || sameText(key).length > 1, key).toBe(true)
      const shown = validationText(text, i18n.t)
      expect(shown, key).toBeTruthy()
      expect(shown, key).not.toBe(text)
      expect(shown, key).toMatch(/[\u0E00-\u0E7F]/)
    }
    const unknown = validationText('some new message', i18n.t)
    expect(unknown).toBe(i18n.t('validation:invalid'))
    expect(unknown).not.toBe('some new message')
    expect(unknown).toMatch(/[฀-๿]/)
  })

  it('TC-U-1034 English output equals the domain text', () => {
    for (const [key, text] of Object.entries(SAMPLES)) expect(validationText(text, i18n.t), key).toBe(text)
    expect(validationText(MESSAGES.chainExists('Solo', 1), i18n.t)).toBe(MESSAGES.chainExists('Solo', 1))
  })

  it('TC-U-1034 Thai output carries the parameters', async () => {
    await i18n.changeLanguage('th')
    const shown = validationText(MESSAGES.chainExists('AI & Semis', 3), i18n.t)
    expect(shown).toContain('AI & Semis')
    expect(shown).toContain('3')
    expect(validationText(MESSAGES.oneOf(['USD', 'THB']), i18n.t)).toContain('USD, THB')
  })
})
