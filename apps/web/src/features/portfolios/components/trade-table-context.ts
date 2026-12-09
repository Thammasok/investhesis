import { createContext } from 'react'
import type { TxSortColumn, TxSortState } from '@/features/transactions/transactions-sort'

/** What the trade cells and headers read from the card, so the column definitions never change with the sort. */
export type TradeTableContextValue = {
  sort: TxSortState
  onSort: (column: TxSortColumn) => void
  /** The portfolio the list belongs to: a stock link carries it to the stock page. */
  portfolioId: string
}

export const TradeTableContext = createContext<TradeTableContextValue | null>(null)
