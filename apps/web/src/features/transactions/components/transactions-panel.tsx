import { useEffect, useState } from 'react'
import { TransactionsContext, type TransactionsState } from '../transactions-context'
import type { TransactionLog } from '../types'

type Props = {
  stock: { id: string; ticker: string; currency: 'USD' | 'THB' }
  /** The loader's unawaited read of the log. */
  transactions: Promise<TransactionLog>
  /** The page puts the Position cards and the section where its layout wants them. */
  children: React.ReactNode
  /** The number of trades once loaded, `null` while loading or after a failure (for the stock delete wording). */
  onCount?: (count: number | null) => void
}

/**
 * Reads the loader's promise once and shares the answer, so the Position card (rendered twice, one per
 * breakpoint) and the Transactions section show the same state together. A failure is this state's
 * `error`, never the route's. While a re-read is pending the last log stays.
 */
export function TransactionsPanel({ stock, transactions, children, onCount }: Props) {
  type Settled = { read: Promise<TransactionLog>; log: TransactionLog | null; last: TransactionLog | null }
  const [settled, setSettled] = useState<Settled | null>(null)
  useEffect(() => {
    let current = true
    transactions.then(
      (log) => current && setSettled((prev) => ({ read: transactions, log, last: log ?? prev?.last ?? null })),
      () => current && setSettled((prev) => ({ read: transactions, log: null, last: prev?.last ?? null })),
    )
    return () => {
      current = false
    }
  }, [transactions])
  const fresh = settled?.read === transactions
  const log = fresh ? settled.log : null
  const failed = fresh && settled.log === null
  const last = settled?.last ?? null
  useEffect(() => onCount?.(log ? log.transactions.length : null), [log, onCount])

  const state: TransactionsState = log
    ? { status: 'ready', log }
    : failed
      ? { status: 'error', log: null }
      : last
        ? { status: 'ready', log: last }
        : { status: 'loading', log: null }
  return <TransactionsContext.Provider value={{ state, stock }}>{children}</TransactionsContext.Provider>
}
