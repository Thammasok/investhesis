import { Loader2Icon } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { SOLID_DESTRUCTIVE_LIGHT } from '@/lib/solid-destructive'
import type { CeoActionResult } from '../ceo-actions'
import type { CeoYear } from '../types'

type CeoDeleteDialogProps = {
  entry: CeoYear | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called once, with the row the server deleted (the panel offers Undo with it). */
  onDeleted: (deleted: CeoYear) => void
  onCloseAutoFocus: (event: Event) => void
}

/** Confirms deleting one year; focus starts on Cancel. The form mounts with the dialog, so each opening starts clean. */
export function CeoDeleteDialog({ entry, open, onOpenChange, onDeleted, onCloseAutoFocus }: CeoDeleteDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent onCloseAutoFocus={onCloseAutoFocus}>
        {entry ? <DeleteForm entry={entry} onDeleted={onDeleted} /> : null}
      </AlertDialogContent>
    </AlertDialog>
  )
}

function DeleteForm({ entry, onDeleted }: { entry: CeoYear; onDeleted: (deleted: CeoYear) => void }) {
  const { t } = useTranslation('ceo')
  const fetcher = useFetcher<CeoActionResult>()
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data
  const failure = result && !result.ok ? result.message : null

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok) onDeleted(result.entry)
  })

  const confirm = (event: React.MouseEvent) => {
    // Keep the dialog open until the action answers, and never send two requests.
    event.preventDefault()
    if (sending.current) return
    sending.current = true
    void Promise.resolve(fetcher.submit({ intent: 'delete-ceo-year', ceoYearId: entry.id }, { method: 'post' })).catch(() => {
      sending.current = false
    })
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('delete.title', { year: entry.year })}</AlertDialogTitle>
        <AlertDialogDescription>{t('delete.body', { name: entry.ceoName })}</AlertDialogDescription>
      </AlertDialogHeader>
      {failure ? (
        <Alert variant="destructive">
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      ) : null}
      <AlertDialogFooter>
        <AlertDialogCancel>{t('delete.cancel')}</AlertDialogCancel>
        <AlertDialogAction variant="destructive" className={SOLID_DESTRUCTIVE_LIGHT} aria-disabled={pending} onClick={confirm}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {pending ? t('delete.deleting') : t('delete.delete')}
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  )
}
