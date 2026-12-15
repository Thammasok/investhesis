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
import { isLanguage } from '@/i18n/i18n'
import { formatDay } from '@/lib/format-date'
import { SOLID_DESTRUCTIVE_LIGHT } from '@/lib/solid-destructive'
import { asJson, type CashActionResult } from '../cash-data'
import { amountText, moneyText } from '../cash-model'
import type { CashRow, CashSnapshot } from '../cash-types'

type Props = {
  entry: CashRow | null
  portfolioId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called once with the entry the server deleted (the tab offers Undo with it). */
  onDeleted: (snapshot: CashSnapshot) => void
  onCloseAutoFocus: (event: Event) => void
}

/** Confirms deleting one cash entry; focus starts on Cancel. The form mounts with the dialog, so each opening starts clean. */
export function CashDeleteDialog({ entry, portfolioId, open, onOpenChange, onDeleted, onCloseAutoFocus }: Props) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent onCloseAutoFocus={onCloseAutoFocus}>{entry ? <DeleteForm entry={entry} portfolioId={portfolioId} onDeleted={onDeleted} /> : null}</AlertDialogContent>
    </AlertDialog>
  )
}

/** What the entry moved, in words a confirm can quote: the amount, a conversion's both sides, a dividend's stock. */
function whatOf(entry: CashRow): string {
  const paid = moneyText(entry.amount, entry.currency)
  if (entry.kind === 'conversion') return `${paid} → ${moneyText(entry.amountReceived ?? '0', entry.currency === 'THB' ? 'USD' : 'THB')}`
  return entry.kind === 'dividend' && entry.stock ? `${entry.stock.ticker} ${paid}` : paid
}

function DeleteForm({ entry, portfolioId, onDeleted }: { entry: CashRow; portfolioId: string; onDeleted: (snapshot: CashSnapshot) => void }) {
  const { t, i18n } = useTranslation('cash')
  const lng = isLanguage(i18n.language) ? i18n.language : 'en'
  const fetcher = useFetcher<CashActionResult>()
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data
  const failure = result && !result.ok ? (result.short ? t('delete.refused', { currency: result.short.currency, date: formatDay(result.short.date, lng), amount: amountText(result.short.missing) }) : result.message) : null
  const refused = result !== undefined && !result.ok && (result.short !== undefined || result.gone === true)

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok && result.intent === 'delete-cash') onDeleted(result.snapshot)
  })

  const confirm = (event: React.MouseEvent) => {
    // Keep the dialog open until the action answers, and never send two requests.
    event.preventDefault()
    if (sending.current || refused) return
    sending.current = true
    void Promise.resolve(fetcher.submit(asJson({ intent: 'delete-cash', portfolioId, entryId: entry.id }), { method: 'post', action: `/portfolios/${portfolioId}`, encType: 'application/json' })).catch(() => {
      sending.current = false
    })
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{t(`delete.title.${entry.kind}`)}</AlertDialogTitle>
        <AlertDialogDescription>{t('delete.body', { what: whatOf(entry), date: formatDay(entry.date, lng) })}</AlertDialogDescription>
      </AlertDialogHeader>
      {failure ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription className="text-foreground">{failure}</AlertDescription>
        </Alert>
      ) : null}
      <AlertDialogFooter>
        {refused ? (
          <AlertDialogCancel>{t('delete.close')}</AlertDialogCancel>
        ) : (
          <>
            <AlertDialogCancel>{t('delete.cancel')}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" className={SOLID_DESTRUCTIVE_LIGHT} aria-disabled={pending} onClick={confirm}>
              {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
              {pending ? t('delete.deleting') : t('delete.delete')}
            </AlertDialogAction>
          </>
        )}
      </AlertDialogFooter>
    </>
  )
}
