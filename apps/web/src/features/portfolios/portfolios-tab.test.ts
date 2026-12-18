import { describe, expect, it } from 'vitest'
import { portfoliosTabSearch, readPortfoliosTab } from './portfolios-tab'

describe('TC-U-3310 the tab of /portfolios in the address', () => {
  it('TC-U-3310 no tab, tab=overview and a bad value all read Overview; tab=portfolios reads Portfolios', () => {
    expect(readPortfoliosTab(new URLSearchParams(''))).toBe('overview')
    expect(readPortfoliosTab(new URLSearchParams('tab=overview'))).toBe('overview')
    expect(readPortfoliosTab(new URLSearchParams('tab=nope'))).toBe('overview')
    expect(readPortfoliosTab(new URLSearchParams('tab=portfolios'))).toBe('portfolios')
  })

  it('TC-U-3311 a switch sets tab (not written for Overview) and keeps sort, dir and page', () => {
    const p = new URLSearchParams('sort=ticker&dir=desc&page=2')
    expect(portfoliosTabSearch(p, 'portfolios')).toBe('sort=ticker&dir=desc&page=2&tab=portfolios')
    expect(portfoliosTabSearch(new URLSearchParams('tab=portfolios&page=2'), 'overview')).toBe('page=2')
  })
})
