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
import { asJson, type PortfolioActionResult } from '../portfolios-data'

type Props = {
  portfolio: { id: string; name: string } | null
  open: boolean
  onOpenChange: (open: boolean) => void
  returnFocusTo: React.RefObject<HTMLElement | null>
  /** The page raises the Undo toast, since the dialog is gone by then. */
  onDeleted: (result: Extract<PortfolioActionResult, { intent: 'delete'; ok: true }>) => void
}

/** Confirms deleting an empty portfolio; focus starts on Cancel. */
export function DeletePortfolioDialog({ portfolio, open, onOpenChange, returnFocusTo, onDeleted }: Props) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          returnFocusTo.current?.focus()
        }}
      >
        {portfolio ? <Body portfolio={portfolio} onDone={() => onOpenChange(false)} onDeleted={onDeleted} /> : null}
      </AlertDialogContent>
    </AlertDialog>
  )
}

function Body({ portfolio, onDone, onDeleted }: { portfolio: { id: string; name: string }; onDone: () => void; onDeleted: Props['onDeleted'] }) {
  const { t } = useTranslation(['portfolios', 'common'])
  const fetcher = useFetcher<PortfolioActionResult>()
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data?.intent === 'delete' ? fetcher.data : undefined

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok) {
      onDone()
      onDeleted(result)
    }
  })

  const confirm = (event: React.MouseEvent) => {
    event.preventDefault()
    if (sending.current) return
    sending.current = true
    void fetcher.submit(asJson({ intent: 'delete', portfolioId: portfolio.id }), { method: 'post', encType: 'application/json' })
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('portfolios:delete.title', { name: portfolio.name })}</AlertDialogTitle>
        <AlertDialogDescription>{t('portfolios:delete.body')}</AlertDialogDescription>
      </AlertDialogHeader>
      {result && !result.ok ? (
        <Alert variant="destructive">
          <AlertDescription className="text-foreground">{result.message}</AlertDescription>
        </Alert>
      ) : null}
      <AlertDialogFooter>
        <AlertDialogCancel>{t('common:cancel')}</AlertDialogCancel>
        <AlertDialogAction variant="destructive" className={SOLID_DESTRUCTIVE_LIGHT} aria-disabled={pending ? true : undefined} onClick={confirm}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {pending ? t('portfolios:delete.deleting') : t('portfolios:delete.delete')}
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  )
}
