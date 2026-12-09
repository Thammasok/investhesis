import { describe, expect, it } from 'vitest'
import { makeStock } from '@/test/stock-fixtures'
import { LIST_SORT_COLUMNS, SORTABLE_COLUMNS, sortStocks } from './sort-stocks'

const tickers = (list: { ticker: string }[]) => list.map((s) => s.ticker)

describe('sortStocks', () => {
  const stocks = [
    makeStock({ ticker: 'MSFT', name: 'Microsoft', gicsSector: 'Information Technology' }),
    makeStock({ ticker: 'AAPL', name: 'apple', gicsSector: null }),
    makeStock({ ticker: 'BRK.B', name: 'Apple Hospitality', gicsSector: 'Financials' }),
    makeStock({ ticker: 'pttep', name: 'บมจ. ปตท. สำรวจ', market: 'TH', gicsSector: 'Energy' }),
  ]

  it('TC-U-133: sorts by ticker case-insensitively in both directions', () => {
    expect(tickers(sortStocks(stocks, 'ticker', 'asc'))).toEqual(['AAPL', 'BRK.B', 'MSFT', 'pttep'])
    expect(tickers(sortStocks(stocks, 'ticker', 'desc'))).toEqual(['pttep', 'MSFT', 'BRK.B', 'AAPL'])
  })

  it('TC-U-133: sorts names case-insensitively and deterministically, Thai after Latin', () => {
    const asc = tickers(sortStocks(stocks, 'name', 'asc'))
    expect(asc).toEqual(['AAPL', 'BRK.B', 'MSFT', 'pttep'])
    expect(tickers(sortStocks(stocks, 'name', 'desc'))).toEqual([...asc].reverse())
  })

  it('TC-U-133: an unset sector sorts last in both directions', () => {
    expect(tickers(sortStocks(stocks, 'sector', 'asc'))).toEqual(['pttep', 'BRK.B', 'MSFT', 'AAPL'])
    expect(tickers(sortStocks(stocks, 'sector', 'desc'))).toEqual(['MSFT', 'BRK.B', 'pttep', 'AAPL'])
  })

  it('TC-U-133: sorts by market with the ticker as the tie-breaker, stably', () => {
    expect(tickers(sortStocks(stocks, 'market', 'asc'))).toEqual(['pttep', 'AAPL', 'BRK.B', 'MSFT'])
  })

  it('TC-U-133: does not mutate its input', () => {
    const copy = [...stocks]
    sortStocks(stocks, 'ticker', 'desc')
    expect(stocks).toEqual(copy)
  })

  it('TC-U-133: the sortable columns are the six of Stock Lists plus exchange, size, style and lists (data-tables FR-018)', () => {
    expect(SORTABLE_COLUMNS).toEqual(['ticker', 'name', 'market', 'exchange', 'sector', 'held', 'size', 'style', 'lists', 'favorite'])
  })

  it('TC-C-411: held sort is held first, shares descending (exact), held without shares, then not held; ties by ticker', () => {
    const h = (ticker: string, shares: string | null) => makeStock({ ticker, holding: { shares, averageCost: null, costCurrency: 'USD' } })
    const list = [
      makeStock({ ticker: 'AAPL' }),
      h('PTTEP', null),
      h('TSLA', '9.0000'),
      h('MSFT', '10.0000'),
      h('BIG2', '99999999999999.9998'),
      h('NVDA', '120.5000'),
      h('BIG1', '99999999999999.9999'),
      h('ZZZ', '10.0000'),
    ]
    expect(tickers(sortStocks(list, 'held', 'desc'))).toEqual(['BIG1', 'BIG2', 'NVDA', 'MSFT', 'ZZZ', 'TSLA', 'PTTEP', 'AAPL'])
    expect(tickers(sortStocks(list, 'held', 'asc'))).toEqual(['AAPL', 'PTTEP', 'TSLA', 'MSFT', 'ZZZ', 'NVDA', 'BIG2', 'BIG1'])
  })
})

describe('sortStocks: size, style, exchange and lists (data-tables FR-018)', () => {
  it('TC-U-2120 size and style sort by lens order with an unset value last in both directions', () => {
    const stocks = [
      makeStock({ ticker: 'A', size: 'Micro', style: 'Quality' }),
      makeStock({ ticker: 'B', size: 'Mega', style: 'Growth' }),
      makeStock({ ticker: 'C', size: null, style: null }),
      makeStock({ ticker: 'D', size: 'Mid', style: 'Value' }),
    ]
    expect(tickers(sortStocks(stocks, 'size', 'asc'))).toEqual(['B', 'D', 'A', 'C'])
    expect(tickers(sortStocks(stocks, 'size', 'desc'))).toEqual(['A', 'D', 'B', 'C'])
    expect(tickers(sortStocks(stocks, 'style', 'asc'))).toEqual(['B', 'D', 'A', 'C'])
    expect(tickers(sortStocks(stocks, 'style', 'desc'))).toEqual(['A', 'D', 'B', 'C'])
  })

  it('TC-U-2120 a stored value outside the lens list sorts with the unset ones, by ticker', () => {
    const stocks = [makeStock({ ticker: 'Z', size: 'Giant' }), makeStock({ ticker: 'Y', size: 'Mid' }), makeStock({ ticker: 'X', size: null })]
    expect(tickers(sortStocks(stocks, 'size', 'asc'))).toEqual(['Y', 'X', 'Z'])
  })

  it('TC-U-2121 lists sort by the number of lists, ties by ticker', () => {
    const stocks = [
      makeStock({ ticker: 'AAA', listIds: ['1', '2'] }),
      makeStock({ ticker: 'BBB', listIds: [] }),
      makeStock({ ticker: 'CCC', listIds: ['3', '4'] }),
      makeStock({ ticker: 'DDD', listIds: ['5'] }),
    ]
    expect(tickers(sortStocks(stocks, 'lists', 'asc'))).toEqual(['BBB', 'DDD', 'AAA', 'CCC'])
    expect(tickers(sortStocks(stocks, 'lists', 'desc'))).toEqual(['AAA', 'CCC', 'DDD', 'BBB'])
  })

  it('TC-U-2122 exchange sorts case-insensitively', () => {
    const stocks = [
      makeStock({ ticker: 'A', exchange: 'NYSE' }),
      makeStock({ ticker: 'B', exchange: 'NASDAQ' }),
      makeStock({ ticker: 'C', exchange: 'SET' }),
      makeStock({ ticker: 'D', exchange: 'mai' as never }),
    ]
    expect(tickers(sortStocks(stocks, 'exchange', 'asc'))).toEqual(['D', 'B', 'A', 'C'])
  })

  it('TC-U-2123 the list page leaves Lists out of its sortable columns', () => {
    expect(SORTABLE_COLUMNS).toEqual(expect.arrayContaining(['exchange', 'size', 'style', 'lists']))
    expect(LIST_SORT_COLUMNS).toEqual(expect.arrayContaining(['exchange', 'size', 'style']))
    expect(LIST_SORT_COLUMNS).not.toContain('lists')
  })
})
