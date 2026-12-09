import { LENS_VALUES, parseDecimal } from '@investhesis/domain'
import type { Stock } from './types'

export const SORTABLE_COLUMNS = ['ticker', 'name', 'market', 'exchange', 'sector', 'held', 'size', 'style', 'lists', 'favorite'] as const
export type SortColumn = (typeof SORTABLE_COLUMNS)[number]
/** The list page has no Lists column, so it does not sort by it (data-tables ADR-007). */
export const LIST_SORT_COLUMNS: readonly SortColumn[] = SORTABLE_COLUMNS.filter((c) => c !== 'lists')
export type SortDirection = 'asc' | 'desc'
export type SortState = { column: SortColumn; direction: SortDirection }

/** What the table shows when the address says nothing. */
export const DEFAULT_SORT: SortState = { column: 'ticker', direction: 'asc' }

/** A click on a header: the same column flips; a new column starts ascending (Held starts descending, held first). */
export function nextSort(current: SortState, column: SortColumn): SortState {
  if (current.column === column) return { column, direction: current.direction === 'asc' ? 'desc' : 'asc' }
  return { column, direction: column === 'held' ? 'desc' : 'asc' }
}

// Case-insensitive; Thai sorts after Latin by the root collation, the same on every machine.
const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true })

function keyOf(stock: Stock, column: SortColumn): string | null {
  switch (column) {
    case 'ticker':
      return stock.ticker
    case 'name':
      return stock.name
    case 'market':
      return stock.market
    case 'exchange':
      return stock.exchange
    case 'sector':
      return stock.gicsSector
    case 'held':
    case 'favorite':
    case 'size':
    case 'style':
    case 'lists':
      return null // sorted by rank, by the flag or by the count in sortStocks
  }
}

/** Position in the lens's own order (Mega first); a value outside it, or none, has no rank and goes last. */
function lensRank(value: string | null, lens: 'size' | 'style'): number | null {
  if (value === null) return null
  const at = (LENS_VALUES[lens] as readonly string[]).indexOf(value)
  return at < 0 ? null : at
}

/** Not held < held without shares < held with shares (exact, by scaled integer; a shares value is at least 0.0001). */
function heldRank(stock: Stock): bigint {
  const holding = stock.holding
  if (!holding) return -2n
  const shares = holding.shares === null ? null : parseDecimal(holding.shares, 4)
  return shares ?? -1n
}

const tieBreak = (a: Stock, b: Stock) => collator.compare(a.ticker, b.ticker) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/**
 * A sorted copy. Equal keys fall back to the ticker, then the id, so the order is stable. A stock with
 * no value for the column goes last in both directions.
 */
export function sortStocks(stocks: readonly Stock[], column: SortColumn, direction: SortDirection): Stock[] {
  const sign: 1 | -1 = direction === 'asc' ? 1 : -1
  if (column === 'held') {
    // Descending is the natural reading: held first, most shares first; ties by ticker either way.
    return [...stocks].sort((a, b) => {
      const ra = heldRank(a)
      const rb = heldRank(b)
      return (ra === rb ? 0 : (ra < rb ? -1 : 1) * sign) || tieBreak(a, b)
    })
  }
  if (column === 'favorite') {
    // Ascending puts the stars first; ties by ticker either way.
    return [...stocks].sort((a, b) => (a.favorite === b.favorite ? 0 : (a.favorite ? -1 : 1) * sign) || tieBreak(a, b))
  }
  if (column === 'size' || column === 'style') {
    return rankedSort(stocks, sign, (stock) => lensRank(stock[column], column))
  }
  if (column === 'lists') {
    return rankedSort(stocks, sign, (stock) => stock.listIds.length)
  }
  return [...stocks].sort((a, b) => {
    const ka = keyOf(a, column)
    const kb = keyOf(b, column)
    if (ka === null && kb === null) return tieBreak(a, b)
    if (ka === null) return 1
    if (kb === null) return -1
    return sign * collator.compare(ka, kb) || tieBreak(a, b)
  })
}

/** Sorts by a number with no value last in both directions; ties fall back to ticker, then id. */
function rankedSort(stocks: readonly Stock[], sign: 1 | -1, rankOf: (stock: Stock) => number | null): Stock[] {
  return [...stocks].sort((a, b) => {
    const ra = rankOf(a)
    const rb = rankOf(b)
    if (ra === null && rb === null) return tieBreak(a, b)
    if (ra === null) return 1
    if (rb === null) return -1
    return sign * (ra - rb) || tieBreak(a, b)
  })
}
