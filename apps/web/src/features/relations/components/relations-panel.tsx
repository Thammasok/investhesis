import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher } from 'react-router'
import { toast } from 'sonner'
import type { RelationActionResult } from '../relations-actions'
import type { WatchPoint } from '../types'
import type { CompanyParty, Party, Relation, RelationReads, RelationSnapshot, StockRelations } from '../types'
import { CompanyDialog } from './company-dialog'
import { LinkCompanyDialog } from './link-company-dialog'
import { RelationDialog, type RelationDialogTarget, type RelationSaved } from './relation-dialog'
import { PasteDialog, type PasteSaved } from './paste-dialog'
import { RelationMenu, type EntryRole, type MenuEntry } from './relation-menu'
import { groupStockRelations } from '@investhesis/domain'
import { RelationsLog, layout, type FocusRequest } from './relations-section'
import { WatchDialog, WatchPointsList, watchMenuOf, type WatchFocus, type WatchTarget } from './watch-points'

export const UNDO_MS = 5000

type Props = {
  stock: { id: string; ticker: string }
  /** The loader's unawaited read of the stock's relations. */
  relations: Promise<StockRelations>
  reads: RelationReads
  /** Direct relations once loaded, `null` while loading or after a failure (for the stock delete wording). */
  onCount: (count: number | null) => void
}

const roleOfRelation = (r: Relation, stockId: string): EntryRole => (r.kind === 'competes' ? 'competitor' : r.toId === stockId ? 'supplier' : r.fromId === stockId ? 'customer' : 'tier2')

/** The Relations section with its dialogs, the delete toast with Undo, and the focus after each action. */
export function RelationsPanel({ stock, relations, reads, onCount }: Props) {
  const { t } = useTranslation(['relations', 'stocks', 'common'])
  const addRef = useRef<HTMLButtonElement>(null)
  const pasteRef = useRef<HTMLButtonElement>(null)
  const watchFocus = useRef<WatchFocus>(null)
  const watchAddRef = useRef<HTMLButtonElement>(null)
  const [announcement, setAnnouncement] = useState('')
  const watchFetcher = useFetcher<RelationActionResult>()
  const watchRestoreFetcher = useFetcher<RelationActionResult>()
  const handledWatch = useRef<unknown>(null)
  const handledWatchRestore = useRef<unknown>(null)
  const watchOpener = useRef<string | 'add'>('add')
  const watchSkipReturn = useRef(false)
  const watchCount = useRef(0)
  const [watchDialog, setWatchDialog] = useState<{ open: boolean; target: WatchTarget }>({ open: false, target: { mode: 'add' } })
  const headingRef = useRef<HTMLHeadingElement>(null)
  const opener = useRef<string | 'add'>('add')
  const skipReturn = useRef(false)
  const data = useRef<StockRelations | null>(null)
  // A save that rebuilds the section (paste, link) puts focus on its heading once the re-read has arrived: the heading focused earlier is replaced.
  const headingAfterRead = useRef(false)
  const deleting = useRef<{ name: string; role: EntryRole; partyId: string } | null>(null)
  const handledDelete = useRef<unknown>(null)
  const handledRestore = useRef<unknown>(null)
  const deleteFetcher = useFetcher<RelationActionResult>()
  const restoreFetcher = useFetcher<RelationActionResult>()
  const [relationDialog, setRelationDialog] = useState<{ open: boolean; target: RelationDialogTarget }>({ open: false, target: { mode: 'add' } })
  const [companyDialog, setCompanyDialog] = useState<{ open: boolean; company: CompanyParty | null }>({ open: false, company: null })
  const [linkDialog, setLinkDialog] = useState<{ open: boolean; company: CompanyParty | null }>({ open: false, company: null })
  const [pasteOpen, setPasteOpen] = useState(false)
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null)
  const clearFocusRequest = useCallback(() => setFocusRequest(null), [])

  useEffect(() => {
    let current = true
    relations.then(
      (d) => current && onCount(d.relations.filter((r) => r.fromId === stock.id || r.toId === stock.id).length),
      () => current && onCount(null),
    )
    return () => {
      current = false
    }
  }, [relations, stock.id, onCount])

  useEffect(() => {
    const result = watchFetcher.data
    if (!result || handledWatch.current === result) return
    handledWatch.current = result
    if (!result.ok) {
      toast.error(result.message)
      return
    }
    if (result.intent === 'move-watch-point') setAnnouncement(t('relations:watch.moved', { position: result.watchPoint.order + 1, total: watchCount.current }))
    if (result.intent === 'delete-watch-point') {
      toast(t('relations:watch.deleted'), {
        duration: UNDO_MS,
        action: {
          label: t('common:undo'),
          onClick: () => watchRestoreFetcher.submit({ intent: 'restore-watch-point', payload: JSON.stringify({ watchPoint: result.watchPoint, index: result.index }) }, { method: 'post' }),
        },
      })
    }
  }, [watchFetcher.data, t])

  useEffect(() => {
    const result = watchRestoreFetcher.data
    if (!result || handledWatchRestore.current === result) return
    handledWatchRestore.current = result
    if (result.ok) toast.success(t('relations:watch.restored'))
    else toast.error(result.message)
  }, [watchRestoreFetcher.data, t])

  useEffect(() => {
    const result = restoreFetcher.data
    if (!result || handledRestore.current === result) return
    handledRestore.current = result
    if (result.ok) toast.success(t('relations:results.restored'))
    else toast.error(t('relations:results.restoreFailed'))
  }, [restoreFetcher.data, t])

  useEffect(() => {
    const result = deleteFetcher.data
    if (!result || handledDelete.current === result) return
    handledDelete.current = result
    const gone = deleting.current
    if (!result.ok || result.intent !== 'delete-relation' || !gone) {
      if (!result.ok) toast.error(result.message)
      return
    }
    const snapshot: RelationSnapshot = result.snapshot
    const swept = snapshot.companies.filter((c) => c.id !== gone.partyId).map((c) => c.name)
    const text = [
      t('relations:results.deleted', { name: gone.name, role: t(`relations:role.${gone.role}`) }),
      swept.length > 0 ? t('relations:results.sweptToo', { names: swept.join(', ') }) : '',
    ]
      .filter(Boolean)
      .join(' ')
    toast(text, {
      duration: UNDO_MS,
      action: {
        label: t('common:undo'),
        onClick: () => restoreFetcher.submit({ intent: 'restore-relation', payload: JSON.stringify({ snapshot }) }, { method: 'post' }),
      },
    })
  }, [deleteFetcher.data, t])

  const openFrom = (from: string | 'add') => {
    // Radix would return focus to the element focused when the dialog mounted; entries are re-read after an action, so
    // the opener is found again by its attribute.
    opener.current = from
    skipReturn.current = false
  }
  const returnFocus = (event: Event) => {
    event.preventDefault()
    if (skipReturn.current) return
    const target = opener.current === 'add' ? addRef.current : opener.current === 'paste' ? pasteRef.current : document.querySelector<HTMLElement>(opener.current)
    target?.focus()
  }
  const menuSelector = (relationId: string) => `[data-relation-menu="${CSS.escape(relationId)}"]`

  const saved = (result: RelationSaved) => {
    if (result.kind === 'unchanged') toast(t('stocks:form.noChanges'))
    else if (result.kind === 'added') {
      const role = roleOfRelation(result.relation, stock.id)
      toast.success(t('relations:results.added', { name: result.party?.name ?? '', role: t(`relations:role.${role === 'tier2' ? 'supplier' : role}`) }))
      skipReturn.current = true
      setFocusRequest({ type: 'entry', relationId: result.relation.id })
    } else {
      toast.success(t('relations:results.updated'))
      skipReturn.current = true
      const old = relationDialog.target.mode === 'edit' ? relationDialog.target.entry.relation.updatedAt : undefined
      setFocusRequest({ type: 'entry', relationId: result.relation.id, ...(old !== undefined && { updatedAt: old }) })
    }
    setRelationDialog((d) => ({ ...d, open: false }))
  }

  const entryOf = (relationId: string): MenuEntry | null => {
    const d = data.current
    const relation = d?.relations.find((r) => r.id === relationId)
    if (!d || !relation) return null
    const role = roleOfRelation(relation, stock.id)
    const otherId = role === 'supplier' || role === 'tier2' ? relation.fromId : relation.fromId === stock.id ? relation.toId : relation.fromId
    const party = d.parties[otherId]
    if (!party) return null
    const other = role === 'tier2' ? (d.parties[relation.toId]?.name ?? '') : stock.ticker
    return { party, relation, role, other }
  }

  const actions = {
    onEdit: (entry: MenuEntry) => {
      openFrom(menuSelector(entry.relation.id))
      setRelationDialog({ open: true, target: { mode: 'edit', entry } })
    },
    onDelete: (entry: MenuEntry) => {
      deleting.current = { name: entry.party.name, role: entry.role, partyId: entry.party.id }
      // The section is rebuilt by the re-read, so the neighbour is worked out now, from the list that is on screen.
      const lay = data.current ? layout(groupStockRelations(stock.id, data.current)) : []
      const group = lay.find((g) => g.ids.includes(entry.relation.id))
      const at = group?.ids.indexOf(entry.relation.id) ?? -1
      setFocusRequest({ type: 'removed', relationId: entry.relation.id, neighbour: group?.ids[at + 1] ?? group?.ids[at - 1], group: group?.group })
      void deleteFetcher.submit({ intent: 'delete-relation', relationId: entry.relation.id }, { method: 'post' })
    },
    onEditCompany: (company: Extract<Party, { type: 'company' }>) => {
      openFrom(`[data-relation-entry] [data-relation-menu]`)
      setCompanyDialog({ open: true, company })
    },
    onLink: (company: Extract<Party, { type: 'company' }>) => {
      openFrom(`[data-relation-entry] [data-relation-menu]`)
      setLinkDialog({ open: true, company })
    },
    onAddSupplierOf: (party: Party) => {
      openFrom('add')
      setRelationDialog({ open: true, target: { mode: 'add-supplier', customer: party } })
    },
  }

  return (
    <>
      <RelationsLog
        stock={stock}
        relations={relations}
        addRef={addRef}
        headingRef={headingRef}
        focusRequest={focusRequest}
        onFocusDone={clearFocusRequest}
        onData={(d) => {
          data.current = d
          if (headingAfterRead.current) {
            headingAfterRead.current = false
            setFocusRequest({ type: 'heading' })
          }
        }}
        onAdd={() => {
          openFrom('add')
          setRelationDialog({ open: true, target: { mode: 'add' } })
        }}
        pasteRef={pasteRef}
        onPaste={() => {
          openFrom('paste')
          setPasteOpen(true)
        }}
        renderWatchPoints={(points) => {
          watchCount.current = points.length
          return (
            <WatchPointsList
              points={points}
              focusRef={watchFocus}
              addRef={watchAddRef}
              headingRef={headingRef}
              onAdd={() => {
                watchOpener.current = 'add'
                watchSkipReturn.current = false
                setWatchDialog({ open: true, target: { mode: 'add' } })
              }}
              onEdit={(point) => {
                watchOpener.current = point.id
                watchSkipReturn.current = false
                setWatchDialog({ open: true, target: { mode: 'edit', point } })
              }}
              onMove={(point, direction) => {
                const to = points.findIndex((x) => x.id === point.id) + (direction === 'up' ? -1 : 1)
                watchFocus.current = { id: point.id, until: (now) => now.findIndex((x) => x.id === point.id) === to }
                void watchFetcher.submit({ intent: 'move-watch-point', pointId: point.id, direction }, { method: 'post' })
              }}
              onDelete={(point, index) => {
                const next = points[index + 1]?.id
                const prev = points[index - 1]?.id
                watchFocus.current = { after: { ...(next && { next }), ...(prev && { prev }) }, until: (now) => !now.some((x) => x.id === point.id) }
                void watchFetcher.submit({ intent: 'delete-watch-point', pointId: point.id }, { method: 'post' })
              }}
            />
          )
        }}
        renderMenu={(entry) => <RelationMenu entry={entry} actions={actions} />}
      />
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>
      <RelationDialog
        target={relationDialog.target}
        stock={stock}
        reads={reads}
        open={relationDialog.open}
        onOpenChange={(open) => setRelationDialog((d) => ({ ...d, open }))}
        onSaved={saved}
        onEditExisting={(relationId) => {
          const entry = entryOf(relationId)
          if (!entry) {
            toast.error(t('relations:dialog.gone'))
            return
          }
          setRelationDialog({ open: true, target: { mode: 'edit', entry } })
        }}
        onCloseAutoFocus={returnFocus}
      />
      <WatchDialog
        target={watchDialog.target}
        open={watchDialog.open}
        onOpenChange={(open) => setWatchDialog((d) => ({ ...d, open }))}
        onSaved={(point: WatchPoint, kind) => {
          toast.success(t(kind === 'added' ? 'relations:watch.added' : 'relations:watch.updated'))
          watchSkipReturn.current = true
          const old = watchDialog.target.mode === 'edit' ? watchDialog.target.point : null
          watchFocus.current = { id: point.id, until: (now) => { const found = now.find((x) => x.id === point.id); return found !== undefined && found.updatedAt !== old?.updatedAt } }
          setWatchDialog((d) => ({ ...d, open: false }))
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (watchSkipReturn.current) return
          const target = watchOpener.current === 'add' ? watchAddRef.current : watchMenuOf(watchOpener.current)
          target?.focus()
        }}
      />
      <PasteDialog
        stock={stock}
        reads={reads}
        open={pasteOpen}
        onOpenChange={setPasteOpen}
        onSaved={(saved: PasteSaved) => {
          toast.success(t('relations:paste.done', { added: saved.added, companies: saved.companiesCreated, watch: saved.watchPointsAdded, skipped: saved.skipped }))
          skipReturn.current = true
          headingAfterRead.current = true
          setFocusRequest({ type: 'heading' })
          setPasteOpen(false)
        }}
        onCloseAutoFocus={returnFocus}
      />
      <CompanyDialog
        company={companyDialog.company}
        reads={reads}
        open={companyDialog.open}
        onOpenChange={(open) => setCompanyDialog((d) => ({ ...d, open }))}
        onSaved={(result) => {
          if (result.kind === 'unchanged') toast(t('stocks:form.noChanges'))
          else toast.success(t('relations:results.companySaved'))
          skipReturn.current = false
          setCompanyDialog((d) => ({ ...d, open: false }))
        }}
        onCloseAutoFocus={returnFocus}
      />
      <LinkCompanyDialog
        company={linkDialog.company}
        reads={reads}
        open={linkDialog.open}
        onOpenChange={(open) => setLinkDialog((d) => ({ ...d, open }))}
        onLinked={({ company, stockTicker }) => {
          toast.success(t('relations:results.linked', { name: company.name, ticker: stockTicker }))
          skipReturn.current = true
          headingAfterRead.current = true
          setFocusRequest({ type: 'heading' })
          setLinkDialog((d) => ({ ...d, open: false }))
        }}
        onCloseAutoFocus={returnFocus}
      />
    </>
  )
}
