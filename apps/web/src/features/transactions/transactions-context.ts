import { createContext, useContext, type MutableRefObject } from 'react'
import type { Transaction } from '@investhesis/domain'
import type { PortfolioChoice, TransactionLog } from './types'

/** What the two Position copies and the Transactions section share: one read of the log. */
export type TransactionsState =
  | { status: 'loading'; log: null }
  /** A re-read in flight keeps the last resolved log, so nothing flashes a skeleton. */
  | { status: 'ready'; log: TransactionLog }
  | { status: 'error'; log: null }

/**
 * Where focus goes once the re-read log shows the outcome of a save or a delete. The section places it, because only
 * the section knows the order on screen and which page the trade is on (data-tables FR-025).
 */
export type FocusRequest = { kind: 'menu'; id: string; staleUpdatedAt?: string } | { kind: 'removed'; id: string; neighbour: string | null }

export type TransactionsContextValue = {
  state: TransactionsState
  /** The investor's portfolios (empty while loading, or when they have none yet). */
  portfolios: readonly PortfolioChoice[]
  stock: { id: string; ticker: string; currency: 'USD' | 'THB' }
  /** Opens the add dialog; `opener` is the button that was pressed, so focus can return to it. */
  onAdd: (opener?: HTMLElement) => void
  onEdit: (entry: Transaction) => void
  /** `neighbour` is the trade that takes focus afterwards (next in the order on screen, else previous). */
  onDelete: (entry: Transaction, neighbour: string | null) => void
  focusRequest: MutableRefObject<FocusRequest | null>
}

export const TransactionsContext = createContext<TransactionsContextValue | null>(null)

export function useTransactions(): TransactionsContextValue {
  const value = useContext(TransactionsContext)
  if (!value) throw new Error('useTransactions needs a TransactionsPanel')
  return value
}
