import { createContext, useContext } from 'react'
import type { Transaction } from '@investhesis/domain'
import type { PortfolioChoice, TransactionLog } from './types'

/** What the two Position copies and the Transactions section share: one read of the log. */
export type TransactionsState =
  | { status: 'loading'; log: null }
  /** A re-read in flight keeps the last resolved log, so nothing flashes a skeleton. */
  | { status: 'ready'; log: TransactionLog }
  | { status: 'error'; log: null }

export type TransactionsContextValue = {
  state: TransactionsState
  /** The investor's portfolios (empty while loading, or when they have none yet). */
  portfolios: readonly PortfolioChoice[]
  stock: { id: string; ticker: string; currency: 'USD' | 'THB' }
  /** Opens the add dialog; `opener` is the button that was pressed, so focus can return to it. */
  onAdd: (opener?: HTMLElement) => void
  onEdit: (entry: Transaction) => void
  onDelete: (entry: Transaction) => void
}

export const TransactionsContext = createContext<TransactionsContextValue | null>(null)

export function useTransactions(): TransactionsContextValue {
  const value = useContext(TransactionsContext)
  if (!value) throw new Error('useTransactions needs a TransactionsPanel')
  return value
}
