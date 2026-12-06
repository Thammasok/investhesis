import { createContext, useContext } from 'react'
import type { TransactionLog } from './types'

/** What the two Position copies and the Transactions section share: one read of the log. */
export type TransactionsState =
  | { status: 'loading'; log: null }
  /** A re-read in flight keeps the last resolved log, so nothing flashes a skeleton. */
  | { status: 'ready'; log: TransactionLog }
  | { status: 'error'; log: null }

export type TransactionsContextValue = {
  state: TransactionsState
  stock: { id: string; ticker: string; currency: 'USD' | 'THB' }
  /** Opens the add dialog (T-006); unset until then, so the buttons stay `aria-disabled`. */
  onAdd?: (() => void) | undefined
}

export const TransactionsContext = createContext<TransactionsContextValue | null>(null)

export function useTransactions(): TransactionsContextValue {
  const value = useContext(TransactionsContext)
  if (!value) throw new Error('useTransactions needs a TransactionsPanel')
  return value
}
