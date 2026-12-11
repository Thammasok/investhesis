import type { FinancialPeriod } from '@investhesis/domain'
import { PlusIcon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher, useFetchers, useLoaderData, useNavigation, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import type { PeriodActionResult } from '../financials-actions'
import { readFinancialsView } from '../financials-model'
import type { FinancialPeriodHeader, FinancialsRead, Frequency, Statement } from '../types'
import { FinancialsSection } from './financials-section'
import { PeriodDeleteDialog, type DeleteTarget } from './period-delete-dialog'
import { PeriodDialog, type PeriodSaved, type PeriodTarget } from './period-dialog'
import type { StockDetailData } from '@/features/stocks/stocks-data'
import { FinancialsImportButton } from './financials-import-button'
import { PeriodMenu, usePeriodName } from './period-menu'

export const UNDO_MS = 5000

type Props = {
  stock: { id: string; ticker: string; currency: 'USD' | 'THB' }
  /** The loader's unawaited `GET /stocks/:id/financials`. */
  financials: Promise<FinancialsRead>
  /** The number of periods once they have loaded, `null` while loading or after a failure (for the stock delete wording). */
  onCount: (count: number | null) => void
}

type Located = { statement: Statement; frequency: Frequency; period: FinancialPeriodHeader; index: number }

const STATEMENT_IDS = ['income', 'balance', 'cashflow'] as const
const FREQUENCY_IDS = ['annual', 'quarterly'] as const

function locate(data: FinancialsRead | null, id: string): Located | null {
  if (!data) return null
  for (const statement of STATEMENT_IDS) {
    for (const frequency of FREQUENCY_IDS) {
      const periods = data.statements[statement][frequency].periods
      const index = periods.findIndex((p) => p.id === id)
      const period = periods[index]
      if (period) return { statement, frequency, period, index }
    }
  }
  return null
}

const countPeriods = (data: FinancialsRead) =>
  STATEMENT_IDS.reduce((sum, s) => sum + FREQUENCY_IDS.reduce((inner, f) => inner + data.statements[s][f].periods.length, 0), 0)

/** Where focus goes once the re-read shows the result of an action. */
type FocusRequest = { target: 'menu'; periodId: string; ready: (data: FinancialsRead) => boolean } | { target: 'heading'; ready: (data: FinancialsRead) => boolean }

/**
 * The Financials tab with its period dialogs, Undo for a delete and focus after each action. Every action re-reads the
 * figures, which remounts the table, so focus is placed by attribute once the re-read shows the change.
 */
export function FinancialsPanel({ stock, financials, onCount }: Props) {
  const { t } = useTranslation(['financials', 'common', 'stocks'])
  const nameOf = usePeriodName()
  const [params] = useSearchParams()
  const view = readFinancialsView(params)
  const viewRef = useRef(view)
  viewRef.current = view
  const headingRef = useRef<HTMLHeadingElement>(null)
  const { financialsApi } = useLoaderData() as StockDetailData
  const chose = useRef(false)
  const opener = useRef<string>('[data-period-add]')
  const skipReturn = useRef(false)
  const handledRestore = useRef<unknown>(null)
  const neighbourId = useRef<string | null>(null)
  const restoreFetcher = useFetcher<PeriodActionResult>()
  const [data, setData] = useState<FinancialsRead | null>(null)
  const dataRef = useRef<FinancialsRead | null>(null)
  dataRef.current = data
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<{ open: boolean; target: PeriodTarget | null }>({ open: false, target: null })
  const [deleting, setDeleting] = useState<{ open: boolean; target: DeleteTarget | null }>({ open: false, target: null })
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null)
  const navigation = useNavigation()
  const fetchers = useFetchers()
  const busy = navigation.state !== 'idle' || fetchers.some((f) => f.state !== 'idle')

  useEffect(() => {
    let current = true
    financials.then(
      (read) => {
        if (!current) return
        setData(read)
        onCount(countPeriods(read))
      },
      () => current && onCount(null),
    )
    return () => {
      current = false
    }
  }, [financials, onCount])

  useEffect(() => {
    const result = restoreFetcher.data
    if (!result || handledRestore.current === result) return
    handledRestore.current = result
    if (result.ok) {
      toast.success(t('financials:results.restored'))
      const id = result.period.id
      setFocusRequest({ target: 'menu', periodId: id, ready: (read) => locate(read, id) !== null })
    } else toast.error(result.message)
  }, [restoreFetcher.data, t])

  // Place focus once nothing is in flight and the re-read shows the change; the table remounts with the new read.
  useEffect(() => {
    if (!focusRequest || busy || !data || !focusRequest.ready(data)) return
    let tries = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const attempt = () => {
      const el = focusRequest.target === 'heading' ? headingRef.current : document.querySelector<HTMLElement>(`[data-period-menu="${CSS.escape(focusRequest.periodId)}"]`)
      if (el) {
        el.focus()
        setFocusRequest(null)
      } else if (++tries < 40) timer = setTimeout(attempt, 50)
      else setFocusRequest(null)
    }
    attempt()
    return () => clearTimeout(timer)
  }, [focusRequest, busy, data])

  const openFrom = (from: string) => {
    opener.current = from
    skipReturn.current = false
  }
  const returnFocus = (event: Event) => {
    event.preventDefault()
    if (skipReturn.current) return
    document.querySelector<HTMLElement>(opener.current)?.focus()
  }

  const onSaved = (saved: PeriodSaved) => {
    if (saved.kind === 'unchanged') toast(t('stocks:form.noChanges'))
    else {
      toast.success(t(saved.kind === 'added' ? 'financials:results.added' : 'financials:results.updated'))
      skipReturn.current = true
      const id = saved.periodId
      const before = locate(dataRef.current, id)?.period.updatedAt
      setFocusRequest({
        target: 'menu',
        periodId: id,
        ready: (read) => {
          const found = locate(read, id)
          return found !== null && (saved.kind === 'added' || found.period.updatedAt !== before)
        },
      })
    }
    setAdding(false)
    setEditing((e) => ({ ...e, open: false }))
  }

  const onDeleted = (snapshot: FinancialPeriod) => {
    skipReturn.current = true
    setDeleting((d) => ({ ...d, open: false }))
    const id = snapshot.id
    const neighbour = neighbourId.current
    setFocusRequest(
      neighbour === null
        ? { target: 'heading', ready: (read) => locate(read, id) === null }
        : { target: 'menu', periodId: neighbour, ready: (read) => locate(read, id) === null },
    )
    toast(t('financials:results.deleted'), {
      duration: UNDO_MS,
      action: {
        label: t('common:undo'),
        onClick: () => restoreFetcher.submit({ intent: 'restore-period', periodId: '', payload: JSON.stringify({ entry: snapshot }) }, { method: 'post' }),
      },
    })
  }

  const handlers = useRef({
    edit: (_period: FinancialPeriodHeader) => {},
    remove: (_period: FinancialPeriodHeader) => {},
  })
  handlers.current = {
    edit: (period) => {
      const where = locate(dataRef.current, period.id)
      if (!where) return
      openFrom(`[data-period-menu="${CSS.escape(period.id)}"]`)
      setEditing({ open: true, target: { period: where.period, statement: where.statement, frequency: where.frequency } })
    },
    remove: (period) => {
      const where = locate(dataRef.current, period.id)
      if (!where || !dataRef.current) return
      const periods = dataRef.current.statements[where.statement][where.frequency].periods
      neighbourId.current = (periods[where.index + 1] ?? periods[where.index - 1])?.id ?? null
      const block = dataRef.current.statements[where.statement][where.frequency]
      const valueCount = Object.values(block.values).filter((column) => (column[where.index] ?? null) !== null).length
      openFrom(`[data-period-menu="${CSS.escape(period.id)}"]`)
      setDeleting({ open: true, target: { id: period.id, name: nameOf(period, where), valueCount } })
    },
  }

  const renderPeriodMenu = useCallback(
    (period: FinancialPeriodHeader) => <PeriodMenu period={period} chose={chose} onEdit={(p) => handlers.current.edit(p)} onDelete={(p) => handlers.current.remove(p)} />,
    [],
  )

  const actions = (
    <>
      <FinancialsImportButton api={financialsApi} stock={{ id: stock.id, ticker: stock.ticker, currency: stock.currency }} headingRef={headingRef} />
      <Button
        type="button"
        size="sm"
        data-period-add=""
        aria-disabled={data === null}
        onClick={() => {
          if (!data) return
          openFrom('[data-period-add]')
          setAdding(true)
        }}
      >
        <PlusIcon aria-hidden="true" />
        {t('financials:actions.addPeriod')}
      </Button>
    </>
  )

  return (
    <>
      <FinancialsSection financials={financials} actions={actions} renderPeriodMenu={renderPeriodMenu} headingRef={headingRef} />
      {data ? (
        <>
          <PeriodDialog
            mode="add"
            data={data}
            initial={{ statement: view.statement, frequency: view.frequency }}
            defaultCurrency={stock.currency}
            open={adding}
            onOpenChange={setAdding}
            onSaved={onSaved}
            onCloseAutoFocus={returnFocus}
          />
          <PeriodDialog
            mode="edit"
            data={data}
            initial={{ statement: view.statement, frequency: view.frequency }}
            target={editing.target ?? undefined}
            defaultCurrency={stock.currency}
            open={editing.open && editing.target !== null}
            onOpenChange={(open) => setEditing((e) => ({ ...e, open }))}
            onSaved={onSaved}
            onCloseAutoFocus={returnFocus}
          />
        </>
      ) : null}
      <PeriodDeleteDialog
        target={deleting.target}
        open={deleting.open}
        onOpenChange={(open) => setDeleting((d) => ({ ...d, open }))}
        onDeleted={onDeleted}
        onCloseAutoFocus={returnFocus}
      />
    </>
  )
}
