import { parseDecimal, type Transaction } from '@investhesis/domain'
import { pagePairs, readPage } from '@/components/data-table/page-address'
import { pageNoteText } from '@/components/data-table/page-note'
import { i18n } from '@/i18n/i18n'

export const TX_SORT_COLUMNS = ['date', 'type', 'shares', 'price', 'value'] as const
/** The portfolio's trade list also sorts by the stock's ticker (portfolios v1.2 FR-011). */
export const PORTFOLIO_TX_COLUMNS = ['date', 'stock', 'type', 'shares', 'price', 'value'] as const
export type TxSortColumn = (typeof PORTFOLIO_TX_COLUMNS)[number]
/** A trade that may carry its stock, as the portfolio's trade list does. */
export type SortableTransaction = Transaction & { stock?: { ticker: string } }
export type TxSortState = { column: TxSortColumn; direction: 'asc' | 'desc' }
/** The API's order: newest first. It is not written to the address. */
export const DEFAULT_TX_SORT: TxSortState = { column: 'date', direction: 'desc' }

/** A column starts descending, except Type, which starts ascending (data-tables FR-026). */
export const defaultTxDirection = (column: TxSortColumn): 'asc' | 'desc' => (column === 'type' || column === 'stock' ? 'asc' : 'desc')

export function nextTxSort(current: TxSortState, column: TxSortColumn): TxSortState {
  if (current.column === column) return { column, direction: current.direction === 'asc' ? 'desc' : 'asc' }
  return { column, direction: defaultTxDirection(column) }
}

const cmp = <T extends string | number | bigint>(a: T, b: T) => (a < b ? -1 : a > b ? 1 : 0)

/** Ascending order of entry: date, then time (no time before any time on the same date), then seq. */
const byEntry = (a: Transaction, b: Transaction) => cmp(a.date, b.date) || cmp(a.time ?? '', b.time ?? '') || cmp(a.seq, b.seq)

const decimal = (text: string): bigint => parseDecimal(text, 4) ?? 0n
/** shares x price at 8 places, exact. */
const valueOf = (e: Transaction): bigint => decimal(e.shares) * decimal(e.price)

/** Sorts a copy. Ties use the default order (newest first) whatever the direction (FR-026). */
export function sortTransactions<T extends SortableTransaction>(entries: readonly T[], sort: TxSortState): T[] {
  const sign = sort.direction === 'asc' ? 1 : -1
  const key = (e: T): string | bigint | number => {
    switch (sort.column) {
      case 'stock':
        return e.stock?.ticker ?? ''
      case 'type':
        return e.type === 'buy' ? 0 : 1
      case 'shares':
        return decimal(e.shares)
      case 'price':
        return decimal(e.price)
      case 'value':
        return valueOf(e)
      default:
        return 0
    }
  }
  return [...entries].sort((a, b) => {
    if (sort.column === 'date') return sign * byEntry(a, b)
    return sign * cmp(key(a) as bigint, key(b) as bigint) || -byEntry(a, b)
  })
}

export type TxView = { sort: TxSortState; /** 1-based. */ page: number; notes: string[] }

/** `tsort`, `tdir` and `tpage` of the stock page; other parameters are none of this table's business. */
export function readTxView(params: URLSearchParams, columns: readonly TxSortColumn[] = TX_SORT_COLUMNS): TxView {
  const notes: string[] = []
  let column = DEFAULT_TX_SORT.column
  const sorts = params.getAll('tsort')
  if (sorts.length > 1) notes.push(i18n.t('filters:notes.sortTwice'))
  else if (sorts.length === 1) {
    const found = columns.find((c) => c === sorts[0])
    if (found) column = found
    else notes.push(i18n.t('filters:notes.badSort', { raw: sorts[0] ?? '' }))
  }
  let direction = column === DEFAULT_TX_SORT.column && sorts.length === 0 ? DEFAULT_TX_SORT.direction : defaultTxDirection(column)
  const dirs = params.getAll('tdir')
  if (dirs.length > 1) notes.push(i18n.t('filters:notes.dirTwice'))
  else if (dirs.length === 1) {
    if (dirs[0] === 'asc' || dirs[0] === 'desc') direction = dirs[0]
    else notes.push(i18n.t('filters:notes.badDir', { raw: dirs[0] ?? '' }))
  }
  const page = readPage(params, 'tpage')
  if (page.note) notes.push(pageNoteText(page.note))
  return { sort: { column, direction }, page: page.page, notes }
}

/** The pairs for a sort and a page; the default sort (date, newest first) and page 1 write nothing. */
export function txPairs(sort: TxSortState, page: number): [string, string][] {
  const pairs: [string, string][] = []
  const isDefault = sort.column === DEFAULT_TX_SORT.column && sort.direction === DEFAULT_TX_SORT.direction
  if (!isDefault) {
    if (sort.column !== DEFAULT_TX_SORT.column) pairs.push(['tsort', sort.column])
    // A sort starts in its column's own direction; only the other one is written.
    const own = sort.column === DEFAULT_TX_SORT.column ? DEFAULT_TX_SORT.direction : defaultTxDirection(sort.column)
    if (sort.direction !== own) pairs.push(['tdir', sort.direction])
  }
  pairs.push(...pagePairs(page, 'tpage'))
  return pairs
}
