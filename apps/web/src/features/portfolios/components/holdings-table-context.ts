import { createContext } from 'react'
import type { DetailSort, DetailSortState } from '../portfolios-model'

/** What the holdings cells and headers read from the page, so the column definitions never change with the sort. */
export type HoldingsTableContextValue = { sort: DetailSortState; onSort: (column: DetailSort) => void }

export const HoldingsTableContext = createContext<HoldingsTableContextValue | null>(null)
