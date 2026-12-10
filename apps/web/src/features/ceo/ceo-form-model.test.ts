import { describe, expect, it } from 'vitest'
import { makeCeoYear } from '@/test/stock-fixtures'
import { checkValues, createBody, patchBody, valuesOf } from './ceo-form-model'
import { defaultYear, needsClamp } from './format'

const valid = { year: '2024', ceoName: ' Jane Doe ', style: 'turnaround', note: '' }
const stored = makeCeoYear({ note: 'old note' })
const ok = (values: Parameters<typeof checkValues>[0]) => {
  const checked = checkValues(values, 2026)
  if (!checked.ok) throw new Error(JSON.stringify(checked.errors))
  return checked.input
}

describe('ceo form model', () => {
  it('TC-U-2441: blanks, a future year and no style are three field errors', () => {
    const checked = checkValues({ year: '2099', ceoName: '', style: '', note: '' }, 2026)
    expect(checked.ok).toBe(false)
    if (checked.ok) return
    expect(Object.keys(checked.errors).sort()).toEqual(['ceoName', 'style', 'year'])
    expect(checked.errors.year).toContain('1900 to 2026')
    expect(checked.errors.ceoName).toContain('is required')
    expect(checked.errors.style).toContain('is required')
  })

  it('TC-C-2466: years 1899 and 2027 fail, 1900 and the current year pass, an empty box fails', () => {
    for (const year of ['1899', '2027', '']) expect(checkValues({ ...valid, year }, 2026).ok, year).toBe(false)
    for (const year of ['1900', '2026']) expect(checkValues({ ...valid, year }, 2026).ok, year).toBe(true)
  })

  it('TC-C-2467: a name counts code points: 100 pass, 101 fail, blanks are required, the body is trimmed', () => {
    expect(checkValues({ ...valid, ceoName: '😀'.repeat(100) }, 2026).ok).toBe(true)
    expect(checkValues({ ...valid, ceoName: '😀'.repeat(101) }, 2026).ok).toBe(false)
    expect(checkValues({ ...valid, ceoName: '   ' }, 2026).ok).toBe(false)
    expect(createBody(ok(valid)).ceoName).toBe('Jane Doe')
  })

  it('TC-C-2468: a note of 1,000 passes, 1,001 fails, blank is omitted on create and null on edit, CRLF is kept as a line break', () => {
    expect(checkValues({ ...valid, note: 'x'.repeat(1000) }, 2026).ok).toBe(true)
    expect(checkValues({ ...valid, note: 'x'.repeat(1001) }, 2026).ok).toBe(false)
    expect(createBody(ok({ ...valid, note: '   ' }))).toEqual({ year: 2024, ceoName: 'Jane Doe', style: 'turnaround' })
    expect(patchBody(ok({ ...valuesOf(stored), note: '  ' }), stored)).toEqual({ note: null })
    expect(createBody(ok({ ...valid, note: 'a\r\nb' })).note).toBe('a\nb')
  })

  it('TC-U-2443: clearing only the note sends { note: null }; no change sends nothing; each other field sends alone', () => {
    expect(patchBody(ok({ ...valuesOf(stored), note: '' }), stored)).toEqual({ note: null })
    expect(patchBody(ok(valuesOf(stored)), stored)).toEqual({})
    expect(patchBody(ok({ ...valuesOf(stored), ceoName: 'Janet' }), stored)).toEqual({ ceoName: 'Janet' })
    expect(patchBody(ok({ ...valuesOf(stored), style: 'operator' }), stored)).toEqual({ style: 'operator' })
    expect(patchBody(ok({ ...valuesOf(stored), year: '2023' }), stored)).toEqual({ year: 2023 })
  })

  it('TC-C-2466: the default year is the current year, or the latest + 1 capped at the current year', () => {
    expect(defaultYear([], 2026)).toBe(2026)
    expect(defaultYear([2024, 2021], 2026)).toBe(2025)
    expect(defaultYear([2026, 2021], 2026)).toBe(2026)
  })

  it('TC-C-2463: Show more only for a note longer than two lines or 160 characters', () => {
    expect(needsClamp('a\nb')).toBe(false)
    expect(needsClamp('a\nb\nc')).toBe(true)
    expect(needsClamp('x'.repeat(160))).toBe(false)
    expect(needsClamp('x'.repeat(161))).toBe(true)
  })
})
