import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher } from 'react-router'
import { toast } from 'sonner'
import type { Transaction } from '@investhesis/domain'
import type { TransactionActionResult } from '../transaction-actions'
import { TransactionsContext, type TransactionsState } from '../transactions-context'
import { TransactionDeleteDialog } from './transaction-delete-dialog'
import { TransactionDialog, type TransactionSaved } from './transaction-dialog'
import type { PortfolioChoice, TransactionLog } from '../types'

type Props = {
  stock: { id: string; ticker: string; currency: 'USD' | 'THB' }
  /** The loader's unawaited read of the log. */
  transactions: Promise<TransactionLog>
  /** The loader's unawaited read of `GET /portfolios`; a failure leaves the list empty (the dialog then offers Main (new)). */
  portfolios: Promise<PortfolioChoice[]>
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
const UNDO_MS = 5000
const menuSelector = (id: string) => `[data-transaction-menu="${CSS.escape(id)}"]`

/** The menu button of one trade; the table and the stacked list are both in the page, and only one is shown. */
function menuButton(selector: string): HTMLElement | null {
  const buttons = Array.from(document.querySelectorAll<HTMLElement>(selector))
  return buttons.find((el) => el.getClientRects().length > 0) ?? buttons[0] ?? null
}

/** Where focus goes once the re-read list shows the outcome of a save or a delete. */
type FocusRequest = { kind: 'menu'; id: string; staleUpdatedAt?: string } | { kind: 'removed'; id: string; neighbour: string | null }

export function TransactionsPanel({ stock, transactions, portfolios: portfolioRead, children, onCount }: Props) {
  const [portfolios, setPortfolios] = useState<PortfolioChoice[]>([])
  useEffect(() => {
    let current = true
    portfolioRead.then(
      (list) => current && setPortfolios(list),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [portfolioRead])
  const { t } = useTranslation(['shares', 'common', 'stocks'])
  const restoreFetcher = useFetcher<TransactionActionResult>()
  const handledRestore = useRef<unknown>(null)
  const opener = useRef<HTMLElement | string | null>(null)
  const skipReturn = useRef(false)
  const [entryDialog, setEntryDialog] = useState<{ open: boolean; mode: 'add' | 'edit'; entry?: Transaction }>({ open: false, mode: 'add' })
  const [deleting, setDeleting] = useState<{ open: boolean; entry: Transaction | null; neighbour: string | null }>({ open: false, entry: null, neighbour: null })
  // A ref, not state: the re-read list that satisfies the request re-runs the effect below by itself.
  const focusRequest = useRef<FocusRequest | null>(null)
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
  const entries = state.log?.transactions ?? []

  useEffect(() => {
    const result = restoreFetcher.data
    if (!result || handledRestore.current === result) return
    handledRestore.current = result
    if (result.ok) toast.success(t('shares:results.restored'))
    else toast.error(t('shares:results.restoreFailed'))
  }, [restoreFetcher.data, t])

  // The list is re-read after every action, which remounts the rows: place focus once the outcome is on screen.
  useEffect(() => {
    const request = focusRequest.current
    if (!request || !state.log) return
    const list = state.log.transactions
    if (request.kind === 'menu') {
      const saved = list.find((e) => e.id === request.id)
      if (!saved || saved.updatedAt === request.staleUpdatedAt) return
      menuButton(menuSelector(request.id))?.focus()
    } else {
      if (list.some((e) => e.id === request.id)) return
      const target = request.neighbour ? menuButton(menuSelector(request.neighbour)) : document.querySelector<HTMLElement>('[data-transactions-heading]')
      target?.focus()
    }
    focusRequest.current = null
  }, [state.log])

  const returnFocus = useCallback((event: Event) => {
    event.preventDefault()
    if (skipReturn.current) return
    const from = opener.current
    const target = typeof from === 'string' ? menuButton(from) : from
    target?.focus()
  }, [])

  const onAdd = (from?: HTMLElement) => {
    opener.current = from ?? (document.activeElement as HTMLElement | null)
    skipReturn.current = false
    setEntryDialog({ open: true, mode: 'add' })
  }
  const onEdit = (entry: Transaction) => {
    opener.current = menuSelector(entry.id)
    skipReturn.current = false
    setEntryDialog({ open: true, mode: 'edit', entry })
  }
  const onDelete = (entry: Transaction) => {
    opener.current = menuSelector(entry.id)
    skipReturn.current = false
    const i = entries.findIndex((e) => e.id === entry.id)
    const neighbour = entries[i + 1] ?? entries[i - 1] ?? null
    setDeleting({ open: true, entry, neighbour: neighbour?.id ?? null })
  }

  const saved = (result: TransactionSaved) => {
    if (result.kind === 'unchanged') toast(t('stocks:form.noChanges'))
    else {
      toast.success(result.kind === 'added' ? t(`shares:results.added_${result.transaction.type}`) : t('shares:results.updated'))
      skipReturn.current = true
      focusRequest.current = { kind: 'menu', id: result.transaction.id, ...(result.kind === 'updated' && entryDialog.entry ? { staleUpdatedAt: entryDialog.entry.updatedAt } : {}) }
    }
    setEntryDialog((d) => ({ ...d, open: false }))
  }

  const deleted = (entry: Transaction) => {
    skipReturn.current = true
    focusRequest.current = { kind: 'removed', id: entry.id, neighbour: deleting.neighbour }
    setDeleting((d) => ({ ...d, open: false }))
    toast(t('shares:results.deleted'), {
      duration: UNDO_MS,
      action: {
        label: t('common:undo'),
        onClick: () => restoreFetcher.submit({ intent: 'restore-transaction', transactionId: '', payload: JSON.stringify({ entry }) }, { method: 'post' }),
      },
    })
  }

  return (
    <TransactionsContext.Provider value={{ state, portfolios, stock, onAdd, onEdit, onDelete }}>
      {children}
      <TransactionDialog
        mode={entryDialog.mode}
        stock={stock}
        portfolios={portfolios}
        entries={entries}
        entry={entryDialog.entry}
        open={entryDialog.open}
        onOpenChange={(open) => setEntryDialog((d) => ({ ...d, open }))}
        onSaved={saved}
        onCloseAutoFocus={returnFocus}
      />
      <TransactionDeleteDialog
        entry={deleting.entry}
        open={deleting.open}
        onOpenChange={(open) => setDeleting((d) => ({ ...d, open }))}
        onDeleted={deleted}
        onCloseAutoFocus={returnFocus}
      />
    </TransactionsContext.Provider>
  )
}
