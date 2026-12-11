import { Loader2Icon } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher } from 'react-router'
import type { FinancialPeriod } from '@investhesis/domain'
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
import type { PeriodActionResult } from '../financials-actions'

export type DeleteTarget = {
  id: string
  /** "2025-11-30 annual income statement", or "TTM annual income statement". */
  name: string
  /** How many values the period holds. */
  valueCount: number
}

type Props = {
  target: DeleteTarget | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called once, with the snapshot the server deleted (the panel offers Undo with it). */
  onDeleted: (snapshot: FinancialPeriod) => void
  onCloseAutoFocus: (event: Event) => void
}

/** Confirms deleting one period; focus starts on Cancel. The form mounts with the dialog, so each opening starts clean. */
export function PeriodDeleteDialog({ target, open, onOpenChange, onDeleted, onCloseAutoFocus }: Props) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent onCloseAutoFocus={onCloseAutoFocus}>{target ? <DeleteForm target={target} onDeleted={onDeleted} /> : null}</AlertDialogContent>
    </AlertDialog>
  )
}

function DeleteForm({ target, onDeleted }: { target: DeleteTarget; onDeleted: (snapshot: FinancialPeriod) => void }) {
  const { t } = useTranslation('financials')
  const fetcher = useFetcher<PeriodActionResult>()
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data
  const failure = result && !result.ok ? result.message : null

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok) onDeleted(result.period)
  })

  const confirm = (event: React.MouseEvent) => {
    // Keep the dialog open until the action answers, and never send two requests.
    event.preventDefault()
    if (sending.current) return
    sending.current = true
    void Promise.resolve(fetcher.submit({ intent: 'delete-period', periodId: target.id }, { method: 'post' })).catch(() => {
      sending.current = false
    })
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('delete.title', { name: target.name })}</AlertDialogTitle>
        <AlertDialogDescription>{t('delete.body', { count: target.valueCount })}</AlertDialogDescription>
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
