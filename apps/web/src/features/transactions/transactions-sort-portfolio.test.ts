import type { Transaction } from '@investhesis/domain'
import { describe, expect, it } from 'vitest'
import { PORTFOLIO_TX_COLUMNS, readTxView, sortTransactions, txPairs, type SortableTransaction } from './transactions-sort'

const tx = (id: string, ticker: string, date: string, seq: number): SortableTransaction => ({
  id,
  portfolioId: 'p',
  type: 'buy',
  date,
  time: null,
  shares: '1.0000',
  price: '1.0000',
  fee: null,
  currency: 'USD',
  note: null,
  openingBalance: false,
  seq,
  createdAt: '',
  updatedAt: '',
  stock: { ticker },
} satisfies Transaction & { stock: { ticker: string } })

const THREE = [tx('m2', 'MSFT', '2026-11-02', 1), tx('a1', 'AAPL', '2026-11-01', 2), tx('a5', 'AAPL', '2026-11-05', 3)]
const ids = (rows: SortableTransaction[]) => rows.map((r) => r.id)

describe('portfolio trade sort (portfolios v1.2 FR-011)', () => {
  it('TC-U-2210 sort by stock ascending, ties newest first', () => {
    expect(ids(sortTransactions(THREE, { column: 'stock', direction: 'asc' }))).toEqual(['a5', 'a1', 'm2'])
  })

  it('TC-U-2211 stock descending keeps ties newest first', () => {
    expect(ids(sortTransactions(THREE, { column: 'stock', direction: 'desc' }))).toEqual(['m2', 'a5', 'a1'])
  })

  it('TC-U-2212 tsort=stock is accepted only where allowed', () => {
    const params = new URLSearchParams('tsort=stock')
    const stockPage = readTxView(params)
    expect(stockPage.sort).toEqual({ column: 'date', direction: 'desc' })
    expect(stockPage.notes).toHaveLength(1)
    const portfolio = readTxView(params, PORTFOLIO_TX_COLUMNS)
    expect(portfolio.sort).toEqual({ column: 'stock', direction: 'asc' })
    expect(portfolio.notes).toHaveLength(0)
  })

  it('TC-U-2213 txPairs writes the stock sort compactly', () => {
    expect(txPairs({ column: 'stock', direction: 'asc' }, 1)).toEqual([['tsort', 'stock']])
    expect(txPairs({ column: 'stock', direction: 'desc' }, 3)).toEqual([['tsort', 'stock'], ['tdir', 'desc'], ['tpage', '3']])
  })
})
