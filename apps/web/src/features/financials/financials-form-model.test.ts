import { describe, expect, it } from 'vitest'
import { adbeFinancials } from '@/test/financials-fixtures'
import { checkValues, filterRows, itemRows, patchBody, type FormValues } from './financials-form-model'

describe('financials form model', () => {
  it('TC-U-2636: patchBody sends only the changed values and null for an emptied one', () => {
    const stored = { periodEnd: '2025-11-30', currency: 'USD' as const, fiscalLabel: null, values: { totalRevenue: '100', costOfRevenue: '-40' } }
    const next = { ...stored, values: { totalRevenue: '120' } }
    expect(patchBody(next, stored)).toEqual({ values: { totalRevenue: '120', costOfRevenue: null } })
    expect(patchBody(stored, stored)).toEqual({})
    expect(patchBody({ ...stored, fiscalLabel: 'FY25', currency: 'THB' }, stored)).toEqual({ fiscalLabel: 'FY25', currency: 'THB' })
  })

  it('TC-U-2637: filterRows keeps each match with its ancestors', () => {
    const rows = itemRows(adbeFinancials(), 'balance', (_k, english) => english)
    const kept = filterRows(rows, 'Goodwill')
    const labels = kept.map((r) => r.label)
    expect(labels).toContain('Total Assets')
    expect(labels.some((l) => l.startsWith('Goodwill'))).toBe(true)
    expect(kept.length).toBeLessThan(rows.length)
    expect(kept.every((r) => r.label === 'Total Assets' || r.hasChildren || /goodwill/i.test(r.label))).toBe(true)
  })

  it('checkValues refuses a taken date and a taken TTM before sending', () => {
    const block = adbeFinancials().statements.income.annual
    const form: FormValues = { statement: 'income', frequency: 'annual', ttm: false, periodEnd: '2025-11-30', currency: 'USD', fiscalLabel: '', values: { totalRevenue: '1' } }
    const taken = checkValues(form, { today: '2026-12-11', block })
    expect(taken.ok).toBe(false)
    if (!taken.ok) expect(taken.errors.period).toBe('2025-11-30 is already there. Edit it instead.')
    const ttm = checkValues({ ...form, ttm: true, periodEnd: '' }, { today: '2026-12-11', block })
    if (!ttm.ok) expect(ttm.errors.period).toBe('This statement already has a TTM column. Edit it instead.')
    const bad = checkValues({ ...form, periodEnd: '2024-02-29', values: { totalRevenue: '1,5' } }, { today: '2026-12-11', block })
    if (!bad.ok) expect(bad.errors.values['totalRevenue']).toBe('Enter a number, for example 1234.56 or -1200')
    expect(bad.ok).toBe(false)
  })
})
