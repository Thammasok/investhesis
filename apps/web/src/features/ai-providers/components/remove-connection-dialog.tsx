import { Loader2Icon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FetcherWithComponents } from 'react-router'
import type { AiProvider } from '@investhesis/domain'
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
import type { AiActionResult } from '../ai-data'
import { providerName } from '../ai-model'
import { problemMessage } from '../ai-text'

type RemoveConnectionDialogProps = {
  provider: AiProvider
  active: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The card's keyed fetcher (the card words the result and moves focus). */
  fetcher: FetcherWithComponents<AiActionResult>
  onClosed: () => void
}

/** Confirms removing a saved key. There is no Undo (FR-008); focus starts on Cancel. */
export function RemoveConnectionDialog({ open, onOpenChange, onClosed, ...rest }: RemoveConnectionDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          onClosed()
        }}
      >
        <Body {...rest} onDone={() => onOpenChange(false)} />
      </AlertDialogContent>
    </AlertDialog>
  )
}

function Body({ provider, active, fetcher, onDone }: Pick<RemoveConnectionDialogProps, 'provider' | 'active' | 'fetcher'> & { onDone: () => void }) {
  const { t } = useTranslation(['ai', 'common'])
  const name = providerName(provider)
  const [baseline] = useState(fetcher.data)
  const handled = useRef<unknown>(baseline)
  const sending = useRef(false)
  const pending = fetcher.state === 'submitting'
  const result = fetcher.data !== baseline ? fetcher.data : undefined
  const failed = result && !result.ok && result.intent === 'remove' && result.problem.kind !== 'session' ? result.problem : null

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok) onDone()
  })

  const confirm = (event: React.MouseEvent) => {
    // Keep the dialog open until the action answers, and never send two requests.
    event.preventDefault()
    if (pending || sending.current) return
    sending.current = true
    void Promise.resolve(fetcher.submit({ intent: 'remove', provider }, { method: 'post', encType: 'application/json' })).catch(() => {
      sending.current = false
    })
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('ai:remove.title', { provider: name })}</AlertDialogTitle>
        <AlertDialogDescription>
          {t('ai:remove.body', { provider: name })}
          {active ? <> {t('ai:remove.active')}</> : null}
        </AlertDialogDescription>
      </AlertDialogHeader>
      {failed ? (
        <Alert variant="destructive">
          <AlertDescription>{problemMessage(failed, t)}</AlertDescription>
        </Alert>
      ) : null}
      <AlertDialogFooter>
        <AlertDialogCancel>{t('common:cancel')}</AlertDialogCancel>
        <AlertDialogAction variant="destructive" className={SOLID_DESTRUCTIVE_LIGHT} aria-disabled={pending || undefined} onClick={confirm}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {pending ? t('ai:remove.removing') : t('ai:remove.confirm')}
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  )
}
