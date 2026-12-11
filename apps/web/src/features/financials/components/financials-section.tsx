import { ChevronsDownUpIcon, ChevronsUpDownIcon, Loader2Icon, TriangleAlertIcon } from 'lucide-react'
import { Suspense, useCallback, useEffect, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Await, useAsyncError, useRevalidator, useSearchParams } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { AddressNotes } from '@/features/stock-filters/address-notes'
import { formatInstantDay } from '@/lib/format-date'
import { i18n, type Language } from '@/i18n/i18n'
import { loose, type AnyT } from '@/i18n/loose-t'
import { expandableKeys, financialsSearch, mixedCurrency, newestProvenance, readFinancialsView } from '../financials-model'
import type { FinancialPeriodHeader, FinancialsRead, Frequency, Statement } from '../types'
import { FinancialsTable } from './financials-table'

const ITEM = 'data-[state=on]:bg-accent data-[state=on]:text-foreground'
const STATEMENT_IDS = ['income', 'balance', 'cashflow'] as const
const FREQUENCY_IDS = ['annual', 'quarterly'] as const

type Expanded = Record<Statement, ReadonlySet<string>>
const NONE: Expanded = { income: new Set(), balance: new Set(), cashflow: new Set() }

/** A single-choice group as aria-pressed buttons that is never empty (pressing the pressed one is ignored). */
function Switch<T extends string>({ label, value, ids, text, short, onChange }: { label: string; value: T; ids: readonly T[]; text: (id: T) => string; short?: (id: T) => string; onChange: (id: T) => void }) {
  return (
    <ToggleGroup
      type="multiple"
      role="group"
      variant="outline"
      size="sm"
      aria-label={label}
      className="max-w-full flex-wrap"
      value={[value]}
      onValueChange={(next) => {
        const picked = next.find((v) => v !== value)
        if ((ids as readonly string[]).includes(picked ?? '')) onChange(picked as T)
      }}
    >
      {ids.map((id) => (
        <ToggleGroupItem key={id} value={id} className={ITEM}>
          {short ? (
            <>
              <span aria-hidden="true" className="sm:hidden">
                {short(id)}
              </span>
              <span className="sr-only sm:not-sr-only">{text(id)}</span>
            </>
          ) : (
            text(id)
          )}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

type Shell = { children: React.ReactNode; actions?: React.ReactNode; headingRef?: React.Ref<HTMLHeadingElement> | undefined }

/** The card around every state, so the heading stays put while the figures load. */
function FinancialsCard({ children, actions, headingRef }: Shell) {
  const { t } = useTranslation('financials')
  const titleId = useId()
  return (
    <Card aria-labelledby={titleId}>
      <CardHeader>
        <CardTitle>
          <h2 id={titleId} ref={headingRef} tabIndex={-1}>
            {t('title')}
          </h2>
        </CardTitle>
        {actions ? <CardAction className="flex flex-wrap gap-2">{actions}</CardAction> : null}
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  )
}

export function FinancialsSkeleton() {
  const { t } = useTranslation('financials')
  return (
    <FinancialsCard>
      <div aria-busy="true" className="space-y-3">
        <span className="sr-only">{t('section.loading')}</span>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-5 w-full motion-reduce:animate-none" />
        ))}
      </div>
    </FinancialsCard>
  )
}

/** The read failed: the other tabs keep working, and Retry re-runs the loaders. */
export function FinancialsLoadError() {
  const { t } = useTranslation(['financials', 'common'])
  const revalidator = useRevalidator()
  // Read the failure so it counts as handled; its text is never shown (it may name a server).
  useAsyncError()
  const retrying = revalidator.state !== 'idle'
  return (
    <FinancialsCard>
      <Alert>
        <TriangleAlertIcon aria-hidden="true" />
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          <span>{t('financials:section.loadFailed')}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-disabled={retrying}
            onClick={() => {
              if (!retrying) void revalidator.revalidate()
            }}
          >
            {retrying ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
            {t('common:retry')}
          </Button>
        </AlertDescription>
      </Alert>
    </FinancialsCard>
  )
}

const hasAnyPeriod = (data: FinancialsRead) =>
  STATEMENT_IDS.some((s) => data.statements[s].annual.periods.length > 0 || data.statements[s].quarterly.periods.length > 0)

function unitLine(t: AnyT, periods: readonly FinancialPeriodHeader[], language: Language): string {
  const tt = loose(t)
  const parts: string[] = []
  const first = periods[0]
  if (first && !mixedCurrency(periods)) parts.push(first.currency)
  parts.push(tt('unit.thousands'))
  const provenance = newestProvenance(periods)
  if (provenance) parts.push(provenance.day ? tt('unit.source', { source: provenance.source, day: formatInstantDay(provenance.day, language) }) : provenance.source)
  return parts.join(' · ')
}

type CardProps = {
  data: FinancialsRead
  statement: Statement
  frequency: Frequency
  expanded: Expanded
  setExpanded: (statement: Statement, keys: ReadonlySet<string>) => void
  onStatement: (s: Statement) => void
  onFrequency: (f: Frequency) => void
  actions?: React.ReactNode
  renderPeriodMenu?: (period: FinancialPeriodHeader) => React.ReactNode
  headingRef?: React.Ref<HTMLHeadingElement>
}

/** The loaded card: toolbar, unit line and the tree table, or the empty state. */
export function FinancialsLoaded({ data, statement, frequency, expanded, setExpanded, onStatement, onFrequency, actions, renderPeriodMenu, headingRef }: CardProps) {
  const { t } = useTranslation('financials')
  const lt = loose(t)
  const read = data.statements[statement]
  const block = read[frequency]
  const open = expanded[statement]
  const empty = block.periods.length === 0
  const nothingAtAll = !hasAnyPeriod(data)
  const expandable = useMemo(() => expandableKeys(read.items, block), [read.items, block])
  const allOpen = expandable.length > 0 && expandable.every((k) => open.has(k))
  const toggle = useCallback(
    (key: string) => {
      const next = new Set(open)
      if (!next.delete(key)) next.add(key)
      setExpanded(statement, next)
    },
    [open, setExpanded, statement],
  )
  const language = i18n.language as Language

  return (
    <FinancialsCard actions={nothingAtAll ? null : actions} headingRef={headingRef}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Switch label={t('switch.statement')} value={statement} ids={STATEMENT_IDS} text={(id) => lt(`statements.${id}`)} short={(id) => lt(`statementsShort.${id}`)} onChange={onStatement} />
        <Switch label={t('switch.frequency')} value={frequency} ids={FREQUENCY_IDS} text={(id) => lt(`frequencies.${id}`)} onChange={onFrequency} />
        {empty ? null : (
          <Button type="button" variant="outline" size="sm" onClick={() => setExpanded(statement, allOpen ? new Set() : new Set(expandable))}>
            {allOpen ? <ChevronsDownUpIcon aria-hidden="true" /> : <ChevronsUpDownIcon aria-hidden="true" />}
            <span className="sr-only sm:not-sr-only">{allOpen ? t('table.collapseAll') : t('table.expandAll')}</span>
          </Button>
        )}
      </div>
      {empty ? (
        <div className="py-8 text-center">
          <h3 className="font-medium">{t('empty.title', { statement: lt(`statementsLower.${statement}`), frequency: lt(`frequenciesLower.${frequency}`) })}</h3>
          <p className="mx-auto mt-1 max-w-prose text-sm text-muted-foreground">{t('empty.body')}</p>
          {nothingAtAll && actions ? <div className="mt-4 flex flex-wrap justify-center gap-2">{actions}</div> : null}
        </div>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">{unitLine(t, block.periods, language)}</p>
          <FinancialsTable
            statement={statement}
            data={read}
            block={block}
            expanded={open}
            caption={t('table.caption', { statement: lt(`statementsLower.${statement}`), frequency: lt(`frequenciesLower.${frequency}`) })}
            onToggle={toggle}
            {...(renderPeriodMenu ? { renderPeriodMenu } : {})}
          />
        </>
      )}
    </FinancialsCard>
  )
}

// `Await` keeps a rejection until it remounts, so each read gets its own key: Retry must show the new answer.
const readIds = new WeakMap<Promise<unknown>, number>()
let nextReadId = 0
const readId = (read: Promise<unknown>): number => {
  let id = readIds.get(read)
  if (id === undefined) readIds.set(read, (id = nextReadId++))
  return id
}

function Remember({ data, onResolved, children }: { data: FinancialsRead; onResolved: (data: FinancialsRead) => void; children: React.ReactNode }) {
  useEffect(() => onResolved(data), [data, onResolved])
  return children
}

export type FinancialsSectionProps = {
  /** The loader's unawaited `GET /stocks/:id/financials`. */
  financials: Promise<FinancialsRead>
  /** Import and Add period (T-007, T-008). */
  actions?: React.ReactNode
  renderPeriodMenu?: (period: FinancialPeriodHeader) => React.ReactNode
  headingRef?: React.Ref<HTMLHeadingElement>
}

/**
 * Streams the figures in. The view (`fin`, `freq`) is the address, written with `replace`; the expanded rows are
 * state here, outside `Await`, so they survive a re-read and a frequency switch. A failure shows the card error,
 * never the route error page.
 */
export function FinancialsSection({ financials, actions, renderPeriodMenu, headingRef }: FinancialsSectionProps) {
  const { t } = useTranslation('financials')
  const [params, setParams] = useSearchParams()
  const view = readFinancialsView(params)
  const [expanded, setExpandedState] = useState<Expanded>(NONE)
  const [last, setLast] = useState<FinancialsRead | null>(null)
  const setExpanded = useCallback((statement: Statement, keys: ReadonlySet<string>) => setExpandedState((prev) => ({ ...prev, [statement]: keys })), [])
  const write = (change: { statement?: Statement; frequency?: Frequency }) => setParams(new URLSearchParams(financialsSearch(params, change)), { replace: true })
  const notes = [
    ...(view.badStatement === null ? [] : [t('notes.badStatement', { raw: view.badStatement })]),
    ...(view.badFrequency === null ? [] : [t('notes.badFrequency', { raw: view.badFrequency })]),
  ]
  const loaded = (data: FinancialsRead) => (
    <FinancialsLoaded
      data={data}
      statement={view.statement}
      frequency={view.frequency}
      expanded={expanded}
      setExpanded={setExpanded}
      onStatement={(statement) => write({ statement })}
      onFrequency={(frequency) => write({ frequency })}
      {...(actions ? { actions } : {})}
      {...(renderPeriodMenu ? { renderPeriodMenu } : {})}
      {...(headingRef ? { headingRef } : {})}
    />
  )
  return (
    <div className="space-y-4">
      <AddressNotes notes={notes} />
      <Suspense fallback={last ? loaded(last) : <FinancialsSkeleton />}>
        <Await key={readId(financials)} resolve={financials} errorElement={<FinancialsLoadError />}>
          {(data: FinancialsRead) => (
            <Remember data={data} onResolved={setLast}>
              {loaded(data)}
            </Remember>
          )}
        </Await>
      </Suspense>
    </div>
  )
}
