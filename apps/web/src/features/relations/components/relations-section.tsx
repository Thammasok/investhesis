import { ClipboardPasteIcon, Loader2Icon, PlusIcon, TriangleAlertIcon } from 'lucide-react'
import { Suspense, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Await, useAsyncError, useRevalidator } from 'react-router'
import { groupStockRelations, type GroupedRelations } from '@investhesis/domain'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import type { Party, Relation, StockRelations } from '../types'
import { RelationEntry } from './relation-entry'
import type { EntryRole, MenuEntry } from './relation-menu'

const GROUP_LIMIT = 8

type Shell = {
  /** Direct relations loaded (shows the count); `null` while loading or failed. */
  count: number | null
  onAdd?: (() => void) | undefined
  onPaste?: (() => void) | undefined
  pasteRef?: React.Ref<HTMLButtonElement> | undefined
  addRef?: React.Ref<HTMLButtonElement> | undefined
  headingRef?: React.Ref<HTMLHeadingElement> | undefined
  children: React.ReactNode | ((titleId: string) => React.ReactNode)
}

/** The card around every state, so the heading stays put while the relations load. */
function RelationsCard({ count, onAdd, onPaste, pasteRef, addRef, headingRef, children }: Shell) {
  const { t } = useTranslation('relations')
  const titleId = useId()
  const countId = useId()
  const loaded = count !== null && count > 0
  return (
    <Card aria-labelledby={titleId} data-relations-section>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-baseline gap-x-2">
          <h2 id={titleId} ref={headingRef} tabIndex={-1} data-relations-heading aria-describedby={loaded ? countId : undefined}>
            {t('title')}
          </h2>
          {loaded ? (
            <span id={countId} className="text-sm font-normal text-muted-foreground tabular-nums">
              {t('count', { count: count ?? 0 })}
            </span>
          ) : null}
        </CardTitle>
        {loaded ? (
          <CardAction className="flex flex-wrap gap-2">
            {onPaste ? (
              <Button ref={pasteRef} type="button" variant="outline" size="sm" className="w-full sm:w-auto" onClick={onPaste}>
                <ClipboardPasteIcon aria-hidden="true" />
                {t('paste.open')}
              </Button>
            ) : null}
            <Button ref={addRef} type="button" size="sm" className="w-full sm:w-auto" onClick={onAdd}>
              <PlusIcon aria-hidden="true" />
              {t('section.add')}
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-6">{typeof children === 'function' ? children(titleId) : children}</CardContent>
    </Card>
  )
}

export function RelationsSkeleton() {
  const { t } = useTranslation('relations')
  return (
    <RelationsCard count={null}>
      <div aria-busy="true" className="space-y-3">
        <span className="sr-only">{t('section.loading')}</span>
        <Skeleton className="h-4 w-[30%] motion-reduce:animate-none" />
        <Skeleton className="h-4 w-[90%] motion-reduce:animate-none" />
        <Skeleton className="h-4 w-[60%] motion-reduce:animate-none" />
      </div>
    </RelationsCard>
  )
}

/** The relations failed to load: the rest of the page keeps working, and Retry re-runs the loaders. */
export function RelationsLoadError() {
  const { t } = useTranslation(['relations', 'common'])
  const revalidator = useRevalidator()
  // Read the failure so it counts as handled; the section never shows its text.
  useAsyncError()
  const retrying = revalidator.state !== 'idle'
  return (
    <RelationsCard count={null}>
      <Alert>
        <TriangleAlertIcon className="text-destructive" aria-hidden="true" />
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          <span>{t('relations:section.loadFailed')}</span>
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
    </RelationsCard>
  )
}

export type FocusRequest =
  | { type: 'entry'; relationId: string; updatedAt?: string }
  /** The entry is gone after the re-read: focus its neighbour found at delete time, else the group heading, else the section's. */
  | { type: 'removed'; relationId: string; neighbour?: string | undefined; group?: string | undefined }
  | { type: 'heading' }

export type RelationsSectionProps = {
  stock: { id: string; ticker: string }
  data: StockRelations
  onAdd?: () => void
  onPaste?: () => void
  pasteRef?: React.Ref<HTMLButtonElement>
  /** The watch points group, drawn last and always (the investor adds points on their own). */
  renderWatchPoints?: (points: StockRelations['watchPoints']) => React.ReactNode
  addRef?: React.Ref<HTMLButtonElement>
  headingRef?: React.Ref<HTMLHeadingElement>
  renderMenu?: (entry: MenuEntry) => React.ReactNode
  focusRequest?: FocusRequest | null
  onFocusDone?: () => void
}

type Row = { entry: { party: Party; relation: Relation }; via?: readonly Party[] }

/** Entry ids in screen order with their group, to find the neighbour of an entry that goes away. */
export function layout(grouped: GroupedRelations): { group: string; ids: string[] }[] {
  return [
    { group: 'suppliers', ids: grouped.suppliers.map((e) => e.relation.id) },
    { group: 'tier2', ids: grouped.tier2.map((e) => e.relations[0]?.id ?? '') },
    { group: 'customers', ids: grouped.customers.flatMap((g) => g.entries.map((e) => e.relation.id)) },
    { group: 'competitors', ids: grouped.competitors.map((e) => e.relation.id) },
  ]
}

const menuOf = (relationId: string) => document.querySelector<HTMLElement>(`[data-relation-menu="${CSS.escape(relationId)}"]`)

/** The loaded section: the groups in the order of FR-303, or the empty state. */
export function RelationsSection({ stock, data, onAdd, onPaste, pasteRef, renderWatchPoints, addRef, headingRef, renderMenu, focusRequest, onFocusDone }: RelationsSectionProps) {
  const { t } = useTranslation('relations')
  const grouped = groupStockRelations(stock.id, data)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const current = layout(grouped)

  useEffect(() => {
    if (!focusRequest) return
    const present = (id: string) => current.some((g) => g.ids.includes(id))
    if (focusRequest.type === 'heading') {
      // A dialog may still be closing (its focus trap releases at the end of its animation): try until focus has landed.
      let tries = 0
      let timer: ReturnType<typeof setTimeout> | undefined
      const attempt = () => {
        const heading = (headingRef as React.RefObject<HTMLHeadingElement | null> | undefined)?.current
        heading?.focus()
        if (!heading || document.activeElement === heading || ++tries > 20) onFocusDone?.()
        else timer = setTimeout(attempt, 50)
      }
      attempt()
      return () => clearTimeout(timer)
    } else if (focusRequest.type === 'entry') {
      if (!present(focusRequest.relationId)) return
      const saved = data.relations.find((r) => r.id === focusRequest.relationId)
      if (focusRequest.updatedAt !== undefined && saved?.updatedAt === focusRequest.updatedAt) return
      menuOf(focusRequest.relationId)?.focus()
      onFocusDone?.()
    } else {
      if (present(focusRequest.relationId)) return
      const target =
        (focusRequest.neighbour && menuOf(focusRequest.neighbour)) ||
        (focusRequest.group && document.querySelector<HTMLElement>(`[data-relation-group="${focusRequest.group}"]`)) ||
        (headingRef as React.RefObject<HTMLHeadingElement | null> | undefined)?.current
      target?.focus()
      onFocusDone?.()
    }
  })

  const total = grouped.counts.suppliers + grouped.counts.customers + grouped.counts.competitors
  const menu = (party: Party, relation: Relation, role: EntryRole, other: string = stock.ticker) => renderMenu?.({ party, relation, role, other })

  function section(key: string, title: string, rows: Row[], role: EntryRole, segmentOf?: (row: Row) => string | null) {
    if (rows.length === 0) return null
    const open = expanded[key] === true
    const shown = open ? rows : rows.slice(0, GROUP_LIMIT)
    const headingId = `relations-${key}`
    const body: React.ReactNode[] = []
    let last: string | null | undefined
    for (const row of shown) {
      const segment = segmentOf?.(row)
      if (segmentOf && segment !== last) {
        body.push(
          <li key={`h-${segment ?? 'none'}`} className="px-3 pt-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            <h4>{segment ? t(`segment.${segment as 'other'}`) : t('segment.notSet')}</h4>
          </li>,
        )
        last = segment
      }
      body.push(
        <RelationEntry key={row.entry.relation.id} party={row.entry.party} relation={row.entry.relation} via={row.via} menu={menu(row.entry.party, row.entry.relation, role, row.via?.[0]?.name)} />,
      )
    }
    return (
      <section key={key} aria-labelledby={headingId} className="space-y-2">
        <h3 id={headingId} tabIndex={-1} data-relation-group={key} className="text-sm font-medium">
          {title} <span className="font-normal text-muted-foreground tabular-nums">· {rows.length}</span>
        </h3>
        <ul className="divide-y rounded-md border">{body}</ul>
        {rows.length > GROUP_LIMIT ? (
          <Button type="button" variant="link" size="sm" className="h-auto p-0" aria-expanded={open} onClick={() => setExpanded((e) => ({ ...e, [key]: !open }))}>
            {open ? t('section.showFewer') : t('section.showAll', { count: rows.length })}
          </Button>
        ) : null}
      </section>
    )
  }

  const rowsOf = (entries: { party: Party; relation: Relation }[]): Row[] => entries.map((entry) => ({ entry }))
  const customerRows: Row[] = grouped.customers.flatMap((g) => g.entries.map((entry) => ({ entry })))
  const segments = new Map(grouped.customers.flatMap((g) => g.entries.map((e) => [e.relation.id, g.segment] as const)))

  return (
    <RelationsCard count={total} onAdd={onAdd} onPaste={onPaste} pasteRef={pasteRef} addRef={addRef} headingRef={headingRef}>
      {total === 0 && grouped.tier2.length === 0 ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{t('section.emptyBody', { ticker: stock.ticker })}</p>
          <div className="flex flex-wrap gap-2">
            <Button ref={addRef} type="button" size="sm" onClick={onAdd}>
              <PlusIcon aria-hidden="true" />
              {t('section.add')}
            </Button>
            {onPaste ? (
              <Button ref={pasteRef} type="button" variant="outline" size="sm" onClick={onPaste}>
                <ClipboardPasteIcon aria-hidden="true" />
                {t('paste.open')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          {section('suppliers', t('group.suppliers'), rowsOf(grouped.suppliers), 'supplier')}
          {section(
            'tier2',
            t('group.tier2'),
            grouped.tier2.map((e) => ({ entry: { party: e.party, relation: e.relations[0] as Relation }, via: e.via })),
            'tier2',
          )}
          {section('customers', t('group.customers'), customerRows, 'customer', (row) => segments.get(row.entry.relation.id) ?? null)}
          {section('competitors', t('group.competitors'), rowsOf(grouped.competitors), 'competitor')}
        </>
      )}
      {renderWatchPoints?.(data.watchPoints)}
    </RelationsCard>
  )
}

type LogProps = Omit<RelationsSectionProps, 'data'> & {
  /** Called with each resolved read, so the page can find a relation by id (Edit it) and count them. */
  onData?: (data: StockRelations) => void
  /** The loader's unawaited `GET /stocks/:id/relations` (stock-relations ADR-307). */
  relations: Promise<StockRelations>
}

// `Await` keeps a rejection until it remounts, so each read gets its own key: Retry must show the new answer.
const readIds = new WeakMap<Promise<unknown>, number>()
let nextReadId = 0
const readId = (read: Promise<unknown>): number => {
  let id = readIds.get(read)
  if (id === undefined) readIds.set(read, (id = nextReadId++))
  return id
}

// `onResolved` changes every render; the effect keys on the data alone so a read is reported once.
function Remember({ data, onResolved, children }: { data: StockRelations; onResolved: (data: StockRelations) => void; children: React.ReactNode }) {
  const latest = useRef(onResolved)
  latest.current = onResolved
  useEffect(() => latest.current(data), [data])
  return children
}

/** Streams the relations in; the last answer stays on screen while a re-read runs; a failure is the section's own error. */
export function RelationsLog({ relations, onData, ...section }: LogProps) {
  const [last, setLast] = useState<StockRelations | null>(null)
  const remember = (data: StockRelations) => {
    setLast(data)
    onData?.(data)
  }
  return (
    <Suspense fallback={last ? <RelationsSection data={last} {...section} /> : <RelationsSkeleton />}>
      <Await key={readId(relations)} resolve={relations} errorElement={<RelationsLoadError />}>
        {(data: StockRelations) => (
          <Remember data={data} onResolved={remember}>
            <RelationsSection data={data} {...section} />
          </Remember>
        )}
      </Await>
    </Suspense>
  )
}
