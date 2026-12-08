import { describe, expect, it } from 'vitest'
import { PortfolioInput, PortfolioMove, PortfolioPatch, PortfolioRestore, portfolioKey } from './portfolios.ts'

const paths = (r: { error?: { issues: { path: PropertyKey[] }[] } }) => r.error?.issues.map((i) => i.path.join('.'))

describe('portfolios schemas', () => {
  it('TC-U-1900: a valid portfolio parses, trimmed', () => {
    const r = PortfolioInput.safeParse({ name: '  Dime ', currency: 'USD', description: ' US growth\r\n' })
    expect(r.success && r.data).toEqual({ name: 'Dime', currency: 'USD', description: 'US growth' })
  })

  it('TC-U-1901: portfolio field boundaries', () => {
    const bodies = [
      { name: '', currency: 'USD' },
      { name: '   ', currency: 'USD' },
      { name: 'a'.repeat(61), currency: 'USD' },
      { name: 'Dime', description: 'a'.repeat(501), currency: 'USD' },
      { name: 'Dime', extra: 1, currency: 'USD' },
      { name: 5, currency: 'USD' },
    ]
    expect(bodies.map((b) => paths(PortfolioInput.safeParse(b))?.[0])).toEqual([
      'name',
      'name',
      'name',
      'description',
      'extra',
      'name',
    ])
  })

  it('TC-U-1902: limits count code points and an empty description is none', () => {
    const r = PortfolioInput.safeParse({ name: '😀'.repeat(60), currency: 'THB', description: '   ' })
    expect(r.success && r.data.description).toBeNull()
    expect(PortfolioInput.safeParse({ name: '😀'.repeat(61), currency: 'THB' }).success).toBe(false)
  })

  it('TC-U-1903: portfolioKey folds case and outer spaces only', () => {
    expect(['  DIME ', 'dime', 'Di me'].map(portfolioKey)).toEqual(['dime', 'dime', 'di me'])
  })

  it('TC-U-1904: PortfolioPatch clears the description with null and PortfolioMove needs a uuid', () => {
    const p = PortfolioPatch.safeParse({ description: null })
    expect(p.success && p.data.description).toBeNull()
    expect(paths(PortfolioMove.safeParse({ to: 'x' }))).toEqual(['to'])
    expect(PortfolioMove.safeParse({ to: '00000000-0000-4000-8000-000000000001' }).success).toBe(true)
    expect(PortfolioPatch.safeParse({}).success).toBe(false)
  })
})

describe('portfolio currency', () => {
  const ok = (r: { success: boolean }) => r.success
  const stamp = '2026-12-08T00:00:00.000Z'
  const snapshot = { id: '00000000-0000-4000-8000-000000000001', name: 'Dime', description: null, createdAt: stamp, updatedAt: stamp }

  it('TC-U-2000: a new portfolio needs a currency', () => {
    const bodies = [{ currency: 'THB' }, { currency: 'USD' }, {}, { currency: 'EUR' }, { currency: null }].map((c) => ({ name: 'Dime', ...c }))
    const rs = bodies.map((b) => PortfolioInput.safeParse(b))
    expect(rs.map((r) => (ok(r) ? 'ok' : paths(r)?.join(',')))).toEqual(['ok', 'ok', 'currency', 'currency', 'currency'])
  })

  it('TC-U-2001: a patch may set the currency but never clear it', () => {
    expect(ok(PortfolioPatch.safeParse({ currency: 'USD' }))).toBe(true)
    expect(paths(PortfolioPatch.safeParse({ currency: null }))).toEqual(['currency'])
    // An empty patch stays refused, as TC-U-1904 pins (the plan's "ok" for {} contradicts it).
    expect(ok(PortfolioPatch.safeParse({}))).toBe(false)
  })

  it('TC-U-2002: restore carries the snapshot currency, null allowed', () => {
    expect(ok(PortfolioRestore.safeParse({ entry: { ...snapshot, currency: null } }))).toBe(true)
    expect(ok(PortfolioRestore.safeParse({ entry: { ...snapshot, currency: 'THB' } }))).toBe(true)
    expect(paths(PortfolioRestore.safeParse({ entry: snapshot }))).toEqual(['entry.currency'])
  })
})
