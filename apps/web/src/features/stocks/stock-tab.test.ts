import { describe, expect, it } from 'vitest'
import { readStockTab, stockTabSearch } from './stock-tab'

describe('stock tab address', () => {
  it('TC-U-2700: readStockTab reads the address', () => {
    const read = (q: string) => readStockTab(new URLSearchParams(q))
    expect(read('')).toEqual({ tab: 'overview', bad: null })
    expect(read('tab=transactions')).toEqual({ tab: 'transactions', bad: null })
    expect(read('tab=ceo')).toEqual({ tab: 'ceo', bad: null })
    expect(read('tab=CEO')).toEqual({ tab: 'overview', bad: 'CEO' })
    expect(read('tab=x')).toEqual({ tab: 'overview', bad: 'x' })
    expect(read('tab=ceo&tab=transactions').tab).toBe('ceo')
    expect(read('tab=ceo&utm_source=a')).toEqual({ tab: 'ceo', bad: null })
  })
  it('TC-U-2701: stockTabSearch writes the address', () => {
    const params = new URLSearchParams('tsort=price&tdir=asc&tpage=2')
    expect(stockTabSearch(params, 'ceo')).toBe('tsort=price&tdir=asc&tpage=2&tab=ceo')
    expect(stockTabSearch(params, 'overview')).toBe('tsort=price&tdir=asc&tpage=2')
    expect(stockTabSearch(new URLSearchParams('tab=ceo&tpage=2'), 'overview')).toBe('tpage=2')
  })
})
