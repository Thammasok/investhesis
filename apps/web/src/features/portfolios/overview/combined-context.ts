import { createContext } from 'react'
import type { CombinedSort, CombinedSortState } from './combined-sort'

/** What the cells and headers read from the table, so the column definitions stay the same while a sort or an expand changes. */
export type CombinedContextValue = {
  sort: CombinedSortState
  onSort: (column: CombinedSort) => void
  open: ReadonlySet<string>
  toggle: (stockId: string) => void
  /** The id of a row's sub-row block. */
  subId: (stockId: string) => string
}

export const CombinedContext = createContext<CombinedContextValue | null>(null)
