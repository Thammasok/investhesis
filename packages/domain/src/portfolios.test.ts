import { describe, expect, it } from 'vitest'
import { PortfolioInput, PortfolioMove, PortfolioPatch, portfolioKey } from './portfolios.ts'

const paths = (r: { error?: { issues: { path: PropertyKey[] }[] } }) => r.error?.issues.map((i) => i.path.join('.'))

describe('portfolios schemas', () => {
  it('TC-U-1900: a valid portfolio parses, trimmed', () => {
    const r = PortfolioInput.safeParse({ name: '  Dime ', description: ' US growth\r\n' })
    expect(r.success && r.data).toEqual({ name: 'Dime', description: 'US growth' })
  })

  it('TC-U-1901: portfolio field boundaries', () => {
    const bodies = [
      { name: '' },
      { name: '   ' },
      { name: 'a'.repeat(61) },
      { name: 'Dime', description: 'a'.repeat(501) },
      { name: 'Dime', extra: 1 },
      { name: 5 },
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
    const r = PortfolioInput.safeParse({ name: '😀'.repeat(60), description: '   ' })
    expect(r.success && r.data.description).toBeNull()
    expect(PortfolioInput.safeParse({ name: '😀'.repeat(61) }).success).toBe(false)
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
