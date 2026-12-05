import { Loader2Icon, TriangleAlertIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher } from 'react-router'
import { tickerParts } from '@investhesis/domain'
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
import { Field, FieldLabel } from '@/components/ui/field'
import type { RelationActionResult } from '../relations-actions'
import type { PartyChoice } from '../relations-model'
import type { CompanyParty, RelationReads } from '../types'
import { PartyCombobox } from './party-combobox'

type Props = {
  company: CompanyParty | null
  reads: RelationReads
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called once with the stock the company now is. */
  onLinked: (linked: { company: CompanyParty; stockName: string; stockTicker: string; stockId: string }) => void
  onCloseAutoFocus: (event: Event) => void
}

export function LinkCompanyDialog({ company, open, onOpenChange, onCloseAutoFocus, ...rest }: Props) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="sm:max-w-md" onCloseAutoFocus={onCloseAutoFocus}>
        {company ? <LinkForm company={company} {...rest} /> : null}
      </AlertDialogContent>
    </AlertDialog>
  )
}

type Figures = { status: 'idle' | 'counting' | 'error' } | { status: 'ready'; moved: number; merged: number; dropped: number }

function LinkForm({ company, reads, onLinked }: Pick<Props, 'reads' | 'onLinked'> & { company: CompanyParty }) {
  const { t } = useTranslation('relations')
  const fetcher = useFetcher<RelationActionResult>()
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const [stock, setStock] = useState<Extract<PartyChoice, { type: 'stock' }> | null>(null)
  const [tickerOf, setTickerOf] = useState('')
  const [figures, setFigures] = useState<Figures>({ status: 'idle' })
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data
  const failure = result && !result.ok ? result.message : null

  useEffect(() => {
    if (!stock) return
    let current = true
    setFigures({ status: 'counting' })
    reads.previewLink(company.id, stock.id).then(
      (f) => current && setFigures({ status: 'ready', ...f }),
      () => current && setFigures({ status: 'error' }),
    )
    return () => {
      current = false
    }
  }, [reads, company.id, stock])

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok && result.intent === 'link-company' && stock) onLinked({ company, stockName: stock.name, stockTicker: tickerOf, stockId: stock.id })
  })

  const confirm = (event: React.MouseEvent) => {
    // Keep the dialog open until the action answers, and never send two requests.
    event.preventDefault()
    if (sending.current || !stock || figures.status !== 'ready') return
    sending.current = true
    void Promise.resolve(fetcher.submit({ intent: 'link-company', companyId: company.id, stockId: stock.id }, { method: 'post' })).catch(() => {
      sending.current = false
    })
  }

  const prefer = tickerParts(company.tickerText).map((p) => p.ticker)
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('link.title', { name: company.name })}</AlertDialogTitle>
        <AlertDialogDescription className="sr-only">{t('link.pick')}</AlertDialogDescription>
      </AlertDialogHeader>
      <Field>
        <FieldLabel htmlFor="link-stock">{t('link.stock')}</FieldLabel>
        <PartyCombobox
          id="link-stock"
          reads={reads}
          stocksOnly
          autoFocus
          preferTickers={prefer}
          disabled={pending}
          value={stock}
          onChange={(choice) => {
            if (choice.type !== 'stock') return
            setStock(choice)
            // The combobox hands over the name only; the figures line names the ticker, so look it up.
            void reads.readParties().then((d) => setTickerOf(d.stocks.find((s) => s.id === choice.id)?.ticker ?? choice.name))
          }}
        />
      </Field>
      <p aria-live="polite" className="min-h-10 text-sm">
        {figures.status === 'counting' ? (
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <Loader2Icon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            {t('link.counting')}
          </span>
        ) : figures.status === 'ready' && stock ? (
          t('link.figures', { moved: figures.moved, merged: figures.merged, dropped: figures.dropped, ticker: tickerOf || stock.name, name: company.name })
        ) : figures.status === 'error' ? (
          t('link.failed')
        ) : null}
      </p>
      {failure ? (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertDescription className="text-foreground">{failure}</AlertDescription>
        </Alert>
      ) : null}
      <AlertDialogFooter>
        <AlertDialogCancel>{t('link.cancel')}</AlertDialogCancel>
        <AlertDialogAction aria-disabled={pending || figures.status !== 'ready'} disabled={figures.status !== 'ready'} onClick={confirm}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {t('link.confirm')}
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  )
}
