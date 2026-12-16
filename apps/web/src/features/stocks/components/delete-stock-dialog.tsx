import type { TFunction } from 'i18next'
import { Loader2Icon } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useFetcher } from 'react-router'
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
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { amountText } from '@/features/cash/cash-model'
import { isLanguage } from '@/i18n/i18n'
import { formatDay } from '@/lib/format-date'
import { SOLID_DESTRUCTIVE_LIGHT } from '@/lib/solid-destructive'
import type { DetailActionResult } from '../stocks-data'
import type { Stock } from '../types'

type DeleteStockDialogProps = {
  stock: Stock
  /** Entries of the stock's thesis log once loaded; `null` while loading or after a failed read. */
  thesisCount: number | null
  /** Relations of the stock once loaded; `null` while loading or after a failed read (nothing is said then). */
  relationCount: number | null
  /** Financial periods of the stock once loaded; `null` while loading or after a failed read (nothing is said then). */
  financialPeriodCount?: number | null
  /** Notes of the stock once loaded; `null` while loading or after a failed read (nothing is said then). */
  noteCount?: number | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Focus returns here when the dialog closes (the menu button that opened it). */
  returnFocusTo: React.RefObject<HTMLElement | null>
}

/** Confirms deleting a stock; focus starts on Cancel. Success redirects to /stocks from the action. */
export function DeleteStockDialog({ stock, thesisCount, relationCount, financialPeriodCount = null, noteCount = null, open, onOpenChange, returnFocusTo }: DeleteStockDialogProps) {
  const { t, i18n } = useTranslation(['stocks', 'common', 'cash'])
  const lng = isLanguage(i18n.language) ? i18n.language : 'en'
  const alertRef = useRef<HTMLDivElement>(null)
  const fetcher = useFetcher<DetailActionResult>()
  const submitted = useRef(false)
  const pending = fetcher.state !== 'idle'
  const failure = fetcher.data && !fetcher.data.ok && fetcher.data.intent === 'delete' ? fetcher.data.message : null
  const refused = fetcher.data && !fetcher.data.ok && fetcher.data.intent === 'delete' ? (fetcher.data.refused ?? null) : null
  useEffect(() => {
    if (refused) alertRef.current?.focus()
  }, [refused])
  const lists = stock.listIds.length

  const confirm = (event: React.MouseEvent) => {
    // Keep the dialog open until the action answers, and never send two requests.
    event.preventDefault()
    if (submitted.current) return
    submitted.current = true
    void Promise.resolve(fetcher.submit({ intent: 'delete', ticker: stock.ticker }, { method: 'post' })).finally(() => {
      submitted.current = false
    })
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          returnFocusTo.current?.focus()
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{t('delete.title', { ticker: stock.ticker })}</AlertDialogTitle>
          <AlertDialogDescription>
            {[
              lists > 0 ? t('delete.fromLists', { count: lists }) : '',
              thesisSentence(thesisCount, t),
              relationCount ? t('delete.relations', { count: relationCount }) : '',
              noteCount ? t('delete.notes', { count: noteCount }) : '',
              financialPeriodCount ? t('delete.financialPeriods', { count: financialPeriodCount }) : '',
              t('delete.cantUndo'),
            ]
              .filter(Boolean)
              .join(' ')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {refused ? (
          <Alert ref={alertRef} variant="destructive" role="alert" tabIndex={-1} className="outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <AlertDescription className="text-foreground">
              {t('delete.stockRefused', { ns: 'cash', ticker: stock.ticker, currency: refused.currency, name: refused.portfolioName, amount: amountText(refused.missing), date: formatDay(refused.date, lng) })}
            </AlertDescription>
          </Alert>
        ) : failure ? (
          <Alert variant="destructive">
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}
        <AlertDialogFooter>
          {refused ? (
            <>
              <Button asChild variant="outline">
                <Link to={`/portfolios/${encodeURIComponent(refused.portfolioId)}?tab=cash`}>{t('delete.openCash', { ns: 'cash', name: refused.portfolioName })}</Link>
              </Button>
              <AlertDialogCancel>{t('delete.close', { ns: 'cash' })}</AlertDialogCancel>
            </>
          ) : (
            <>
          <AlertDialogCancel>{t('common:cancel')}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className={SOLID_DESTRUCTIVE_LIGHT}
            disabled={pending}
            onClick={confirm}
          >
            {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
            {pending ? t('delete.deleting') : t('detail.delete')}
          </AlertDialogAction>
            </>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** The thesis log goes with the stock: say so with the count when it is known, generically when it is not. */
function thesisSentence(count: number | null, t: TFunction<['stocks', 'common']>): string {
  if (count === null) return t('delete.thesesUnknown')
  if (count === 0) return ''
  return t('delete.theses', { count })
}
