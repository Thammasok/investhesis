import { Loader2Icon } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher } from 'react-router'
import type { Transaction } from '@investhesis/domain'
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
import { isLanguage } from '@/i18n/i18n'
import { formatDay } from '@/lib/format-date'
import { formatShares, formatUnitMoney } from '@/lib/number-format'
import { SOLID_DESTRUCTIVE_LIGHT } from '@/lib/solid-destructive'
import type { TransactionActionResult } from '../transaction-actions'

type Props = {
  entry: Transaction | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called once with the entry the server deleted (the page offers Undo with it). */
  onDeleted: (deleted: Transaction) => void
  onCloseAutoFocus: (event: Event) => void
}

/** Confirms deleting one trade; focus starts on Cancel. The form mounts with the dialog, so each opening starts clean. */
export function TransactionDeleteDialog({ entry, open, onOpenChange, onDeleted, onCloseAutoFocus }: Props) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent onCloseAutoFocus={onCloseAutoFocus}>{entry ? <DeleteForm entry={entry} onDeleted={onDeleted} /> : null}</AlertDialogContent>
    </AlertDialog>
  )
}

function DeleteForm({ entry, onDeleted }: { entry: Transaction; onDeleted: (deleted: Transaction) => void }) {
  const { t, i18n } = useTranslation('shares')
  const lng = isLanguage(i18n.language) ? i18n.language : 'en'
  const fetcher = useFetcher<TransactionActionResult>()
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data
  const failure = result && !result.ok ? result.message : null
  const refused = result && !result.ok && result.code === 'negative_position'

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok) onDeleted(result.transaction)
  })

  const confirm = (event: React.MouseEvent) => {
    // Keep the dialog open until the action answers, and never send two requests.
    event.preventDefault()
    if (sending.current || refused) return
    sending.current = true
    void Promise.resolve(fetcher.submit({ intent: 'delete-transaction', transactionId: entry.id }, { method: 'post' })).catch(() => {
      sending.current = false
    })
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('delete.title')}</AlertDialogTitle>
        <AlertDialogDescription>
          {t('delete.body', {
            type: t(`types.${entry.type}`),
            shares: formatShares(entry.shares) ?? entry.shares,
            price: formatUnitMoney(entry.price, entry.currency) ?? entry.price,
            date: formatDay(entry.date, lng),
          })}
        </AlertDialogDescription>
      </AlertDialogHeader>
      {failure ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription className="text-foreground">{failure}</AlertDescription>
        </Alert>
      ) : null}
      <AlertDialogFooter>
        <AlertDialogCancel>{t('delete.cancel')}</AlertDialogCancel>
        <AlertDialogAction variant="destructive" className={SOLID_DESTRUCTIVE_LIGHT} aria-disabled={pending || refused} onClick={confirm}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {pending ? t('delete.deleting') : t('delete.delete')}
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  )
}
