import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher } from 'react-router'
import { toast } from 'sonner'
import type { CeoActionResult } from '../ceo-actions'
import type { CeoYear } from '../types'
import { CeoDeleteDialog } from './ceo-delete-dialog'
import { CeoDialog, type CeoSaved } from './ceo-dialog'
import { CeoLog, type FocusRequest } from './ceo-section'

export const UNDO_MS = 5000

type Props = {
  stock: { ticker: string }
  /** The loader's unawaited read of the rows. */
  ceoYears: Promise<CeoYear[]>
}

/** The CEO history section with its add, edit and delete dialogs, and Undo for a delete. */
export function CeoPanel({ stock, ceoYears }: Props) {
  const { t } = useTranslation(['ceo', 'common', 'stocks'])
  const addRef = useRef<HTMLButtonElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  // Where focus goes when a dialog closes without a save. The list is re-read after any action, which remounts its
  // buttons, so the opener is found again by its attribute (or the Add ref) rather than kept as a node.
  const opener = useRef<string | 'add'>('add')
  const skipReturn = useRef(false)
  const handledRestore = useRef<unknown>(null)
  // The row an Undo is putting back, for the failure text.
  const restoring = useRef<CeoYear | null>(null)
  const restoreFetcher = useFetcher<CeoActionResult>()
  const [entries, setEntries] = useState<readonly CeoYear[]>([])
  const [dialog, setDialog] = useState<{ open: boolean; mode: 'add' } | { open: boolean; mode: 'edit'; entry: CeoYear }>({ open: false, mode: 'add' })
  const [deleting, setDeleting] = useState<{ open: boolean; entry: CeoYear | null }>({ open: false, entry: null })
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const clearFocusRequest = useCallback(() => setFocusRequest(null), [])
  // The latest rows, read when an Undo answers (its toast outlives the render that raised it).
  const latest = useRef(entries)
  latest.current = entries

  useEffect(() => {
    const result = restoreFetcher.data
    if (!result || handledRestore.current === result) return
    handledRestore.current = result
    if (result.ok) {
      toast.success(t('ceo:results.restored'))
      setAnnouncement(t('ceo:results.restored'))
      setFocusRequest({ kind: 'row', id: result.entry.id })
    } else if (result.existingId !== undefined) {
      const row = latest.current.find((e) => e.id === result.existingId)
      const year = restoring.current?.year ?? ''
      toast.error(row ? t('ceo:results.restoreTaken', { year, name: row.ceoName }) : t('ceo:results.restoreTakenGeneric', { year }))
    } else toast.error(result.message)
  }, [restoreFetcher.data, t])

  const openFrom = (from: string | 'add') => {
    // Radix would return focus to the element focused when the dialog mounted, which can be an autofocused control.
    opener.current = from
    skipReturn.current = false
  }
  const returnFocus = (event: Event) => {
    event.preventDefault()
    if (skipReturn.current) return
    const target = opener.current === 'add' ? addRef.current : document.querySelector<HTMLElement>(opener.current)
    target?.focus()
  }

  const saved = (result: CeoSaved) => {
    if (result.kind === 'unchanged') toast(t('stocks:form.noChanges'))
    else {
      const text = t(result.kind === 'added' ? 'ceo:results.added' : 'ceo:results.updated')
      toast.success(text)
      setAnnouncement(text)
      // The opener may be replaced when the list is re-read, so the section places focus once it shows the row.
      skipReturn.current = true
      setFocusRequest({ kind: 'row', id: result.entry.id, ...(result.kind === 'updated' ? { updatedAt: result.entry.updatedAt } : {}) })
    }
    setDialog((d) => ({ ...d, open: false }))
  }

  const deleted = (entry: CeoYear) => {
    skipReturn.current = true
    // The Delete button is gone with its row: focus moves to the neighbour's Edit button, else the heading, once re-read.
    const at = latest.current.findIndex((e) => e.id === entry.id)
    const neighbour = latest.current[at + 1] ?? latest.current[at - 1] ?? null
    setFocusRequest({ kind: 'after-delete', gone: entry.id, neighbour: neighbour?.id ?? null })
    setDeleting((d) => ({ ...d, open: false }))
    setAnnouncement(t('ceo:results.deleted'))
    toast(t('ceo:results.deleted'), {
      duration: UNDO_MS,
      action: {
        label: t('common:undo'),
        onClick: () => {
          restoring.current = entry
          void restoreFetcher.submit({ intent: 'restore-ceo-year', ceoYearId: '', payload: JSON.stringify({ entry }) }, { method: 'post' })
        },
      },
    })
  }

  return (
    <>
      <CeoLog
        ceoYears={ceoYears}
        onResolved={setEntries}
        addRef={addRef}
        headingRef={headingRef}
        onAdd={() => {
          openFrom('add')
          setDialog({ open: true, mode: 'add' })
        }}
        onEdit={(entry) => {
          openFrom(`[data-ceo-edit="${CSS.escape(entry.id)}"]`)
          setDialog({ open: true, mode: 'edit', entry })
        }}
        onDelete={(entry) => {
          openFrom(`[data-ceo-delete="${CSS.escape(entry.id)}"]`)
          setDeleting({ open: true, entry })
        }}
        focusRequest={focusRequest}
        onFocusDone={clearFocusRequest}
      />
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <CeoDialog
        mode={dialog.mode}
        entry={dialog.mode === 'edit' ? dialog.entry : undefined}
        entries={entries}
        stock={stock}
        open={dialog.open}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        onSaved={saved}
        onCloseAutoFocus={returnFocus}
      />
      <CeoDeleteDialog
        entry={deleting.entry}
        open={deleting.open}
        onOpenChange={(open) => setDeleting((d) => ({ ...d, open }))}
        onDeleted={deleted}
        onCloseAutoFocus={returnFocus}
      />
    </>
  )
}
