import { Loader2Icon, PlusIcon, TriangleAlertIcon } from 'lucide-react'
import { Suspense, useCallback, useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Await, useAsyncError, useRevalidator } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { useLensLabels } from '@/i18n/labels'
import type { CeoYear } from '../types'
import { CeoEntryCard } from './ceo-entry-card'

type Shell = {
  /** Rows loaded (shows Add year and the current style); `null` while loading or failed. */
  entries: readonly CeoYear[] | null
  onAdd?: (() => void) | undefined
  addRef?: React.Ref<HTMLButtonElement> | undefined
  headingRef?: React.Ref<HTMLHeadingElement> | undefined
  /** A function gets the heading's id, to name the list by the section heading. */
  children: React.ReactNode | ((titleId: string) => React.ReactNode)
}

/** The card around every state, so the heading stays put while the rows load. */
function CeoCard({ entries, onAdd, addRef, headingRef, children }: Shell) {
  const { t } = useTranslation('ceo')
  const labels = useLensLabels()
  const titleId = useId()
  const currentId = useId()
  const loaded = entries !== null
  // Rows come newest year first, so the first is the current style (the API derives `ceoStyle` the same way).
  const latest = entries?.[0]
  return (
    <Card aria-labelledby={titleId}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-baseline gap-x-2">
          <h2 id={titleId} ref={headingRef} tabIndex={-1} aria-describedby={loaded ? currentId : undefined}>
            {t('title')}
          </h2>
          {loaded ? (
            <span id={currentId} className="text-sm font-normal text-muted-foreground">
              {latest ? t('current', { style: labels.lensValue('ceoStyle', latest.style), count: entries.length }) : t('currentNone')}
            </span>
          ) : null}
        </CardTitle>
        {loaded && entries.length > 0 ? (
          <CardAction>
            <Button ref={addRef} type="button" variant="outline" size="sm" onClick={onAdd}>
              <PlusIcon aria-hidden="true" />
              {t('section.add')}
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">{typeof children === 'function' ? children(titleId) : children}</CardContent>
    </Card>
  )
}

export function CeoSkeleton() {
  const { t } = useTranslation('ceo')
  return (
    <CeoCard entries={null}>
      <div aria-busy="true" className="space-y-3">
        <span className="sr-only">{t('section.loading')}</span>
        <Skeleton className="h-4 w-[30%] motion-reduce:animate-none" />
        <Skeleton className="h-4 w-[90%] motion-reduce:animate-none" />
        <Skeleton className="h-4 w-[60%] motion-reduce:animate-none" />
      </div>
    </CeoCard>
  )
}

/** The rows failed to load: the rest of the page keeps working, and Retry re-runs the loaders. There is no Add year here. */
export function CeoLoadError() {
  const { t } = useTranslation(['ceo', 'common'])
  const revalidator = useRevalidator()
  // Read the failure so it counts as handled; the section never shows its text (it may name a server).
  useAsyncError()
  const retrying = revalidator.state !== 'idle'
  return (
    <CeoCard entries={null}>
      <Alert>
        <TriangleAlertIcon aria-hidden="true" />
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          <span>{t('ceo:section.loadFailed')}</span>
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
    </CeoCard>
  )
}

/**
 * Where focus goes once the re-read rows are on screen. The list remounts on every read, so the button to focus
 * is found again by its attribute: `row` waits for the row (and, after an edit, until it carries the saved `updatedAt`);
 * `after-delete` waits for the row to leave, then takes the neighbour's Edit button, else the heading.
 */
export type FocusRequest =
  | { kind: 'row'; id: string; updatedAt?: string }
  | { kind: 'after-delete'; gone: string; neighbour: string | null }

export type CeoSectionProps = {
  entries: readonly CeoYear[]
  onAdd?: () => void
  addRef?: React.Ref<HTMLButtonElement>
  headingRef?: React.Ref<HTMLHeadingElement>
  onEdit?: (entry: CeoYear) => void
  onDelete?: (entry: CeoYear) => void
  focusRequest?: FocusRequest | null
  onFocusDone?: () => void
}

const edit = (id: string) => document.querySelector<HTMLElement>(`[data-ceo-edit="${CSS.escape(id)}"]`)

/** The loaded section: the rows, newest year first as the API sorts them, or the empty state. */
export function CeoSection({ entries, onAdd, addRef, headingRef, onEdit, onDelete, focusRequest, onFocusDone }: CeoSectionProps) {
  const { t } = useTranslation('ceo')
  useEffect(() => {
    if (!focusRequest) return
    if (focusRequest.kind === 'after-delete') {
      if (entries.some((e) => e.id === focusRequest.gone)) return
      const neighbour = focusRequest.neighbour !== null && entries.some((e) => e.id === focusRequest.neighbour) ? edit(focusRequest.neighbour) : null
      if (neighbour) neighbour.focus()
      else (headingRef as React.RefObject<HTMLHeadingElement | null> | undefined)?.current?.focus()
      onFocusDone?.()
      return
    }
    const saved = entries.find((e) => e.id === focusRequest.id)
    if (!saved || (focusRequest.updatedAt !== undefined && saved.updatedAt !== focusRequest.updatedAt)) return
    edit(focusRequest.id)?.focus()
    onFocusDone?.()
  }, [entries, focusRequest, headingRef, onFocusDone])
  return (
    <CeoCard entries={entries} onAdd={onAdd} addRef={addRef} headingRef={headingRef}>
      {(titleId) =>
        entries.length === 0 ? (
          <div className="py-8 text-center">
            <h3 className="font-medium">{t('section.emptyTitle')}</h3>
            <p className="mx-auto mt-1 max-w-prose text-sm text-muted-foreground">{t('section.emptyBody')}</p>
            <Button ref={addRef} type="button" size="sm" className="mt-4" onClick={onAdd}>
              <PlusIcon aria-hidden="true" />
              {t('section.add')}
            </Button>
          </div>
        ) : (
          <ol aria-labelledby={titleId}>
            {entries.map((entry, i) => (
              <li key={entry.id}>
                {i > 0 ? <Separator className="my-4" /> : null}
                <CeoEntryCard entry={entry} onEdit={onEdit ? () => onEdit(entry) : undefined} onDelete={onDelete ? () => onDelete(entry) : undefined} />
              </li>
            ))}
          </ol>
        )
      }
    </CeoCard>
  )
}

type CeoLogProps = Omit<CeoSectionProps, 'entries'> & {
  /** The loader's unawaited `GET /stocks/:id/ceo-years`. */
  ceoYears: Promise<CeoYear[]>
  /** Hands the resolved rows up (the dialogs check a taken year against them). */
  onResolved?: (entries: readonly CeoYear[]) => void
}

// `Await` keeps a rejection until it remounts, so each read gets its own key: Retry must show the new answer.
const readIds = new WeakMap<Promise<unknown>, number>()
let nextReadId = 0
const readId = (read: Promise<unknown>): number => {
  let id = readIds.get(read)
  if (id === undefined) readIds.set(read, (id = nextReadId++))
  return id
}

function Remember({ entries, onResolved, children }: { entries: CeoYear[]; onResolved: (entries: CeoYear[]) => void; children: React.ReactNode }) {
  useEffect(() => onResolved(entries), [entries, onResolved])
  return children
}

/**
 * Streams the rows in: the skeleton shows only until the first answer. After a save or a delete the router
 * re-reads, and the last list stays on screen until the new one arrives (no skeleton flash). A failure shows
 * the section error, never the route error page.
 */
export function CeoLog({ ceoYears, onResolved, ...section }: CeoLogProps) {
  const [last, setLast] = useState<readonly CeoYear[] | null>(null)
  const remember = useCallback(
    (entries: CeoYear[]) => {
      setLast(entries)
      onResolved?.(entries)
    },
    [onResolved],
  )
  return (
    <Suspense fallback={last ? <CeoSection entries={last} {...section} /> : <CeoSkeleton />}>
      <Await key={readId(ceoYears)} resolve={ceoYears} errorElement={<CeoLoadError />}>
        {(entries: CeoYear[]) => (
          <Remember entries={entries} onResolved={remember}>
            <CeoSection entries={entries} {...section} />
          </Remember>
        )}
      </Await>
    </Suspense>
  )
}
