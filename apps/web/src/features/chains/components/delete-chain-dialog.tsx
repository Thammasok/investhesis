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
import type { ChainsActionResult } from '../chains-data'

export type ChainDeleted = Extract<ChainsActionResult, { intent: 'delete-chain'; ok: true }>

type Props = {
  chain: { id: string; name: string; stockCount: number } | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Focus returns here when the dialog closes without a delete (the menu button that opened it). */
  returnFocusTo: React.RefObject<HTMLElement | null>
  /** The chain was deleted: the page raises the Undo toast and places focus. */
  onDeleted: (result: ChainDeleted) => void
}

/** Confirms deleting a chain; focus starts on Cancel. The page keeps the snapshot for Undo. */
export function DeleteChainDialog({ chain, open, onOpenChange, returnFocusTo, onDeleted }: Props) {
  const busy = useRef(false)
  return (
    <AlertDialog open={open} onOpenChange={(next) => (next || !busy.current) && onOpenChange(next)}>
      <AlertDialogContent
        className="sm:max-w-md"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          returnFocusTo.current?.focus()
        }}
      >
        {chain ? (
          <Body
            chain={chain}
            busyRef={busy}
            onDone={(result) => {
              onDeleted(result)
              onOpenChange(false)
            }}
          />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  )
}

function Body({ chain, busyRef, onDone }: { chain: { id: string; name: string; stockCount: number }; busyRef: React.RefObject<boolean>; onDone: (result: ChainDeleted) => void }) {
  const { t } = useTranslation(['chains', 'common'])
  const fetcher = useFetcher<ChainsActionResult>()
  const handled = useRef<unknown>(null)
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data?.intent === 'delete-chain' ? fetcher.data : undefined

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    busyRef.current = false
    if (result.ok) onDone(result)
  })

  const confirm = (event: React.MouseEvent) => {
    // Keep the dialog open until the action answers, and never send two requests.
    event.preventDefault()
    if (busyRef.current) return
    busyRef.current = true
    void fetcher.submit({ intent: 'delete-chain', chainId: chain.id }, { method: 'post', encType: 'application/json' })
  }

  const problem = result && !result.ok ? (result.gone ? t('chains:dialog.goneTitle') : result.message) : null
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('chains:deleteDialog.title', { name: chain.name })}</AlertDialogTitle>
        <AlertDialogDescription>
          {chain.stockCount === 0 ? t('chains:deleteDialog.bodyEmpty') : t('chains:deleteDialog.body', { count: chain.stockCount })}
        </AlertDialogDescription>
      </AlertDialogHeader>
      {problem ? (
        <Alert variant="destructive">
          <AlertDescription className="text-foreground">{problem}</AlertDescription>
        </Alert>
      ) : null}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={pending}>{t('common:cancel')}</AlertDialogCancel>
        <AlertDialogAction variant="destructive" className={SOLID_DESTRUCTIVE_LIGHT} disabled={pending} onClick={confirm}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {pending ? t('chains:deleteDialog.deleting') : t('chains:deleteDialog.delete')}
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  )
}
