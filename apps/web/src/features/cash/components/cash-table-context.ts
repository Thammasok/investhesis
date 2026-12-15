import { createContext, useContext } from 'react'
import type { CashRow } from '../cash-types'

/** What the cash cells read from the tab, so the column definitions never change with the log. */
export type CashTableContextValue = {
  onEdit: (row: CashRow) => void
  /** `neighbour` is the entry that takes focus afterwards (the next cash row on screen, else the previous). */
  onDelete: (row: CashRow, neighbour: string | null) => void
  neighbourOf: (id: string) => string | null
}

export const CashTableContext = createContext<CashTableContextValue | null>(null)

export function useCashTable(): CashTableContextValue {
  const value = useContext(CashTableContext)
  if (!value) throw new Error('Cash cells render inside CashTable')
  return value
}
