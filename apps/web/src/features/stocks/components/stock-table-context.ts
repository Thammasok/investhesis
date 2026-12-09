import { createContext, type ReactNode } from 'react'
import type { SortColumn, SortState } from '../sort-stocks'
import type { Stock } from '../types'

/**
 * What the stock table's cells and headers read from the page, so the column definitions can stay the same
 * across renders (a new definition remounts every cell and drops focus): the sort, the list names, the star
 * callback and the row action.
 */
export type StockTableContextValue = {
  sort: SortState
  onSort: (column: SortColumn) => void
  listNames: ReadonlyMap<string, string>
  onFavoritePress?: (stock: Stock, wanted: boolean) => void
  renderRowAction?: (stock: Stock) => ReactNode
}

export const StockTableContext = createContext<StockTableContextValue | null>(null)
