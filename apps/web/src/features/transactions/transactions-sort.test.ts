import type { Transaction } from '@investhesis/domain'
import { describe, expect, it } from 'vitest'
import { nextTxSort, readTxView, sortTransactions, txPairs, type TxSortState } from './transactions-sort'

const tx = (id: string, over: Partial<Transaction> = {}): Transaction => ({
  id,
  portfolioId: 'p',
  type: 'buy',
  date: '2026-12-01',
  time: null,
  shares: '1.0000',
  price: '1.0000',
  fee: null,
  currency: 'USD',
  note: null,
  openingBalance: false,
  seq: 1,
  createdAt: '',
  updatedAt: '',
  ...over,
})
const ids = (rows: Transaction[]) => rows.map((r) => r.id)
const DATE_DESC: TxSortState = { column: 'date', direction: 'desc' }

describe('transaction sorts (data-tables FR-023, FR-024, FR-026)', () => {
  it('TC-U-2160 the default order is the API order: date, then time (no time first when ascending), then seq, newest first', () => {
    const t1 = tx('t1', { date: '2026-12-01', seq: 1 })
    const t2 = tx('t2', { date: '2026-12-08', time: null, seq: 4 })
    const t3 = tx('t3', { date: '2026-12-08', time: '10:30', seq: 5 })
    expect(ids(sortTransactions([t1, t2, t3], DATE_DESC))).toEqual(['t3', 't2', 't1'])
    expect(ids(sortTransactions([t3, t1, t2], { column: 'date', direction: 'asc' }))).toEqual(['t1', 't2', 't3'])
  })

  it('TC-U-2161 the same date and time fall back to the order of entry', () => {
    const a = tx('a', { time: '10:00', seq: 2 })
    const b = tx('b', { time: '10:00', seq: 3 })
    expect(ids(sortTransactions([a, b], DATE_DESC))).toEqual(['b', 'a'])
    expect(ids(sortTransactions([a, b], { column: 'date', direction: 'asc' }))).toEqual(['a', 'b'])
  })

  it('TC-U-2162 value and price compare exactly, as decimals', () => {
    const rows = [tx('a', { shares: '100.0001', price: '1.0000' }), tx('b', { shares: '100.0000', price: '1.0000' }), tx('c', { shares: '99.9999', price: '1.0000' })]
    expect(ids(sortTransactions(rows, { column: 'value', direction: 'desc' }))).toEqual(['a', 'b', 'c'])
    expect(ids(sortTransactions(rows, { column: 'shares', direction: 'asc' }))).toEqual(['c', 'b', 'a'])
    const prices = [tx('x', { price: '10.0001' }), tx('y', { price: '10.0000' }), tx('z', { price: '9.9999' })]
    expect(ids(sortTransactions(prices, { column: 'price', direction: 'desc' }))).toEqual(['x', 'y', 'z'])
  })

  it('TC-U-2163 type starts ascending with buys first; ties keep the default order; a new number column starts descending', () => {
    expect(nextTxSort(DATE_DESC, 'type')).toEqual({ column: 'type', direction: 'asc' })
    expect(nextTxSort(DATE_DESC, 'price')).toEqual({ column: 'price', direction: 'desc' })
    expect(nextTxSort({ column: 'type', direction: 'asc' }, 'type')).toEqual({ column: 'type', direction: 'desc' })
    const rows = [tx('s1', { type: 'sell', date: '2026-12-03' }), tx('b1', { type: 'buy', date: '2026-12-02' }), tx('s2', { type: 'sell', date: '2026-12-04' })]
    expect(ids(sortTransactions(rows, { column: 'type', direction: 'asc' }))).toEqual(['b1', 's2', 's1'])
    expect(ids(sortTransactions(rows, { column: 'type', direction: 'desc' }))).toEqual(['s2', 's1', 'b1'])
  })

  it('TC-U-2164 readTxView reads its own parameters only, and a bad sort is the default with one note', () => {
    const good = readTxView(new URLSearchParams('tsort=price&tdir=asc&tpage=2&sort=name&page=5'))
    expect(good).toMatchObject({ sort: { column: 'price', direction: 'asc' }, page: 2 })
    expect(good.notes).toEqual([])
    const bad = readTxView(new URLSearchParams('tsort=bogus'))
    expect(bad.sort).toEqual(DATE_DESC)
    expect(bad.notes).toHaveLength(1)
    expect(readTxView(new URLSearchParams('tsort=type')).sort).toEqual({ column: 'type', direction: 'asc' })
    expect(readTxView(new URLSearchParams('tpage=x')).notes).toHaveLength(1)
  })

  it('TC-U-2164 txPairs writes the default sort and page 1 as nothing', () => {
    expect(txPairs(DATE_DESC, 1)).toEqual([])
    expect(txPairs({ column: 'price', direction: 'desc' }, 1)).toEqual([['tsort', 'price']])
    expect(txPairs({ column: 'date', direction: 'asc' }, 3)).toEqual([['tdir', 'asc'], ['tpage', '3']])
    expect(txPairs({ column: 'type', direction: 'desc' }, 1)).toEqual([['tsort', 'type'], ['tdir', 'desc']])
  })
})
