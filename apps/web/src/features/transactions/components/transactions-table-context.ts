import { createContext } from 'react'
import type { TxSortColumn, TxSortState } from '../transactions-sort'

/** What the trade cells and headers read from the section, so the column definitions never change with the sort. */
export type TransactionsTableContextValue = {
  sort: TxSortState
  onSort: (column: TxSortColumn) => void
  /** Portfolio names by id. */
  names: ReadonlyMap<string, string>
  /** The trade that takes focus when this one is deleted: the next one in the order on screen, else the previous. */
  neighbourOf: (id: string) => string | null
}

export const TransactionsTableContext = createContext<TransactionsTableContextValue | null>(null)
