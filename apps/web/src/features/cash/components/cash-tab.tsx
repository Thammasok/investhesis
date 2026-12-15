import { ArrowLeftRightIcon, HandCoinsIcon, Loader2Icon, MinusIcon, PlusIcon, TriangleAlertIcon } from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher, useRevalidator, useRouteLoaderData } from 'react-router'
import { toast } from 'sonner'
import { ColumnsMenu } from '@/components/data-table/columns-menu'
import { setPageSize as storePageSize, type PageSize } from '@/components/data-table/data-table-store'
import { clampPage, type PageRead } from '@/components/data-table/page-address'
import { pageNoteText } from '@/components/data-table/page-note'
import { useDataTablePrefs } from '@/components/data-table/use-data-table'
import { AddressNotes } from '@/features/stock-filters/address-notes'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { PORTFOLIO_CASH_ROUTE_ID } from '@/routers/route-ids'
import { asJson, type CashActionResult, type CashPageData } from '../cash-data'
import type { AddKind } from '../cash-form-model'
import { moneyText } from '../cash-model'
import type { CashPortfolio, CashRow, CashSnapshot } from '../cash-types'
import { useCashRead } from '../use-cash-read'
import { CashDeleteDialog } from './cash-delete-dialog'
import { CashEntryDialog, type CashSaved } from './cash-entry-dialog'
import { CashTable } from './cash-table'
import { useCashDataTable } from './use-cash-data-table'

type Props = {
  portfolio: CashPortfolio
  /** `cpage` of the address, as read by the page. */
  asked: PageRead
  /** 1-based; the page writes it with `replace`. */
  onPageChange: (page: number) => void
  /** Opens the portfolio's own Edit dialog on its currency (a dividend needs one). */
  onSetCurrency?: (opener: HTMLElement | null) => void
}

type FocusRequest = { kind: 'menu'; id: string; staleUpdatedAt?: string } | { kind: 'removed'; id: string; neighbour: string | null }

const UNDO_MS = 5000
const CURRENCIES = ['THB', 'USD'] as const
const menuSelector = (id: string) => `[data-cash-menu="${CSS.escape(id)}"]`
const hintId = 'cash-empty-hint'

/** Sonner hands focus back to what had it before a toast when the toast loses focus; blurring first lets it do that before the page places focus. */
const afterToastFocus = (run: () => void) => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  queueMicrotask(run)
}

/**
 * The Cash tab of `/portfolios/:id`: the two balances, the four actions and the cash log. It mounts only while the tab is
 * shown, so the whole of the cash UI is its own chunk. The log comes from the cash route's unawaited read.
 */
export default function CashTab({ portfolio, asked, onPageChange, onSetCurrency }: Props) {
  const { t } = useTranslation(['cash', 'common', 'stocks'])
  const titleId = useId()
  const data = useRouteLoaderData(PORTFOLIO_CASH_ROUTE_ID) as CashPageData | undefined
  const state = useCashRead(data?.cash)
  const revalidator = useRevalidator()
  const restorer = useFetcher<CashActionResult>()
  const handledRestore = useRef<unknown>(null)
  const opener = useRef<HTMLElement | string | null>(null)
  const skipReturn = useRef(false)
  // A ref, not state: the re-read log that satisfies the request re-runs the effect below by itself.
  const focusRequest = useRef<FocusRequest | null>(null)
  const paging = useRef<string | null>(null)
  const [entryDialog, setEntryDialog] = useState<{ open: boolean; kind?: AddKind; entry?: CashRow }>({ open: false })
  const [deleting, setDeleting] = useState<{ open: boolean; entry: CashRow | null; neighbour: string | null }>({ open: false, entry: null, neighbour: null })

  const read = state.read
  const rows = useMemo(() => read?.entries ?? [], [read])
  const prefs = useDataTablePrefs('cash')
  const { pageSize } = prefs

  // The page of the log: asked for in the address, checked against the rows (a page past the end shows the last, with a
  // note unless the rows shrank through the investor's own delete, when the address follows with none).
  const [seenRows, setSeenRows] = useState(rows.length)
  const shrank = rows.length < seenRows
  if (seenRows !== rows.length) setSeenRows(rows.length)
  const clamped = clampPage(asked.page, rows.length, pageSize, shrank)
  const rewrite = clamped.rewrite
  useEffect(() => {
    if (rewrite !== null) onPageChange(rewrite)
  }, [rewrite, onPageChange])
  const notes = [...(asked.note ? [pageNoteText(asked.note)] : []), ...(clamped.note ? [pageNoteText(clamped.note)] : [])]
  const pagination = useMemo(() => ({ pageIndex: clamped.pageIndex, pageSize }), [clamped.pageIndex, pageSize])
  const table = useCashDataTable({ rows, pagination })
  const setSize = (size: PageSize) => {
    onPageChange(1)
    storePageSize(size)
  }

  const neighbourOf = useCallback(
    (id: string) => {
      const mine = rows.filter((r) => r.source === 'cash')
      const at = mine.findIndex((r) => r.id === id)
      return (mine[at + 1] ?? mine[at - 1])?.id ?? null
    },
    [rows],
  )

  // The log is re-read after every action, which remounts the rows: place focus once the outcome is on screen, moving to
  // the entry's page first when it is on another one.
  useEffect(() => {
    const request = focusRequest.current
    if (!request || state.status !== 'ready') return
    let target: string | null
    if (request.kind === 'menu') {
      const saved = rows.find((r) => r.id === request.id)
      if (!saved || (saved.source === 'cash' && saved.updatedAt === request.staleUpdatedAt)) return
      target = request.id
    } else {
      if (rows.some((r) => r.id === request.id)) return
      target = request.neighbour
    }
    if (target !== null) {
      const at = rows.findIndex((r) => r.id === target)
      if (at >= 0) {
        const want = Math.floor(at / pageSize)
        if (want !== clamped.pageIndex) {
          // Asked once: the address takes a moment to follow, and renders in between must not ask again.
          if (paging.current !== `${target}:${want}`) {
            paging.current = `${target}:${want}`
            onPageChange(want + 1)
          }
          return
        }
        document.querySelector<HTMLElement>(menuSelector(target))?.focus()
      }
    } else document.querySelector<HTMLElement>('[data-cash-heading]')?.focus()
    focusRequest.current = null
    paging.current = null
  })

  useEffect(() => {
    const result = restorer.data
    if (!result || handledRestore.current === result) return
    handledRestore.current = result
    if (result.ok && result.intent === 'restore-cash') {
      toast.success(t('cash:results.restored'))
      focusRequest.current = { kind: 'menu', id: result.entry.id }
    } else toast.error(result.ok ? t('cash:results.restoreFailed') : result.message)
  }, [restorer.data, t])

  const returnFocus = useCallback((event: Event) => {
    event.preventDefault()
    if (skipReturn.current) return
    const from = opener.current
    const target = typeof from === 'string' ? document.querySelector<HTMLElement>(from) : from
    target?.focus()
  }, [])

  const openAdd = (kind: AddKind, from: HTMLElement) => {
    opener.current = from
    skipReturn.current = false
    setEntryDialog({ open: true, kind })
  }
  const onEdit = useCallback((entry: CashRow) => {
    opener.current = menuSelector(entry.id)
    skipReturn.current = false
    setEntryDialog({ open: true, entry })
  }, [])
  const onDelete = useCallback((entry: CashRow, neighbour: string | null) => {
    opener.current = menuSelector(entry.id)
    skipReturn.current = false
    setDeleting({ open: true, entry, neighbour })
  }, [])

  const saved = (result: CashSaved) => {
    if (result.kind === 'unchanged') toast(t('stocks:form.noChanges'))
    else {
      toast.success(t(result.kind === 'added' ? 'cash:results.added' : 'cash:results.updated'))
      skipReturn.current = true
      focusRequest.current = { kind: 'menu', id: result.entry.id, ...(result.kind === 'updated' && entryDialog.entry ? { staleUpdatedAt: entryDialog.entry.updatedAt } : {}) }
    }
    setEntryDialog((d) => ({ ...d, open: false }))
  }

  const deleted = (snapshot: CashSnapshot) => {
    skipReturn.current = true
    focusRequest.current = { kind: 'removed', id: snapshot.id, neighbour: deleting.neighbour }
    setDeleting((d) => ({ ...d, open: false }))
    toast(t(`cash:results.deleted.${snapshot.kind}`), {
      duration: UNDO_MS,
      action: {
        label: t('common:undo'),
        onClick: () =>
          afterToastFocus(
            () => void restorer.submit(asJson({ intent: 'restore-cash', portfolioId: portfolio.id, snapshot }), { method: 'post', action: `/portfolios/${portfolio.id}`, encType: 'application/json' }),
          ),
      },
    })
  }

  const empty = state.status === 'ready' && rows.length === 0
  const press = (kind: AddKind) => (event: React.MouseEvent<HTMLButtonElement>) => {
    if (empty && kind !== 'deposit') return
    openAdd(kind, event.currentTarget)
  }
  const action = (kind: AddKind, key: 'deposit' | 'withdraw' | 'convert' | 'dividend', Icon: typeof PlusIcon) => {
    const disabled = empty && kind !== 'deposit'
    return (
      <Button type="button" variant="outline" size="sm" aria-disabled={disabled || undefined} aria-describedby={disabled ? hintId : undefined} onClick={press(kind)}>
        <Icon aria-hidden="true" />
        {t(`cash:actions.${key}`)}
      </Button>
    )
  }

  return (
    <Card aria-labelledby={titleId} aria-busy={state.status === 'loading' || undefined}>
      <CardHeader>
        <CardTitle>
          <h2 id={titleId} tabIndex={-1} data-cash-heading="">
            {t('cash:title')}
          </h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {state.status === 'loading' ? (
          <div className="space-y-3">
            <span className="sr-only">{t('cash:loading')}</span>
            <Skeleton className="h-8 w-48 motion-reduce:animate-none" />
            <Skeleton className="h-4 w-[90%] motion-reduce:animate-none" />
            <Skeleton className="h-4 w-[60%] motion-reduce:animate-none" />
          </div>
        ) : state.status === 'error' ? (
          <Alert role="alert">
            <TriangleAlertIcon aria-hidden="true" />
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>{t('cash:loadFailed')}</span>
              <Button type="button" variant="outline" size="sm" aria-disabled={revalidator.state !== 'idle'} onClick={() => revalidator.state === 'idle' && void revalidator.revalidate()}>
                {revalidator.state !== 'idle' ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                {t('cash:retry')}
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <>
            <dl className="grid gap-4 sm:grid-cols-2">
              {CURRENCIES.map((currency) => (
                <div key={currency}>
                  <dt className="text-sm text-muted-foreground">{currency}</dt>
                  <dd className="text-2xl font-semibold tabular-nums">{moneyText(read?.balances[currency] ?? '0', currency)}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ButtonGroup aria-label={t('cash:actions.label')} className="flex-wrap">
                {action('deposit', 'deposit', PlusIcon)}
                {action('withdrawal', 'withdraw', MinusIcon)}
                {action('conversion', 'convert', ArrowLeftRightIcon)}
                {action('dividend', 'dividend', HandCoinsIcon)}
              </ButtonGroup>
              {empty ? null : <ColumnsMenu table={table} onReset={prefs.resetHidden} />}
            </div>
            {empty ? (
              <p id={hintId} className="text-sm text-muted-foreground">
                {t('cash:empty')}
              </p>
            ) : (
              <>
                <AddressNotes notes={notes} />
                <CashTable table={table} name={portfolio.name} rowCount={rows.length} pagination={pagination} onPageChange={onPageChange} onPageSizeChange={setSize} onEdit={onEdit} onDelete={onDelete} neighbourOf={neighbourOf} />
              </>
            )}
          </>
        )}
      </CardContent>
      <CashEntryDialog
        open={entryDialog.open}
        onOpenChange={(open) => setEntryDialog((d) => ({ ...d, open }))}
        portfolio={portfolio}
        read={read}
        entry={entryDialog.entry}
        preset={entryDialog.kind ? { kind: entryDialog.kind } : undefined}
        onSaved={saved}
        onCloseAutoFocus={returnFocus}
        onSetCurrency={() => {
          skipReturn.current = true
          setEntryDialog((d) => ({ ...d, open: false }))
          const from = opener.current
          onSetCurrency?.(typeof from === 'string' ? document.querySelector<HTMLElement>(from) : from)
        }}
      />
      <CashDeleteDialog
        entry={deleting.entry}
        portfolioId={portfolio.id}
        open={deleting.open}
        onOpenChange={(open) => setDeleting((d) => ({ ...d, open }))}
        onDeleted={deleted}
        onCloseAutoFocus={returnFocus}
      />
    </Card>
  )
}
