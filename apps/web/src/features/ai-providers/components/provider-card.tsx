import { AlertTriangleIcon, CheckIcon, Loader2Icon, PlusIcon, TrashIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher, type FetcherWithComponents } from 'react-router'
import { toast } from 'sonner'
import type { AiProvider } from '@investhesis/domain'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader } from '@/components/ui/card'
import type { AiActionResult } from '../ai-data'
import { modelLabel, providerName, type AiConnectionView } from '../ai-model'
import { problemMessage, resultLine } from '../ai-text'
import { CheckStatus } from './check-status'
import { ConnectDialog } from './connect-dialog'
import { RemoveConnectionDialog } from './remove-connection-dialog'

type ProviderCardProps = {
  provider: AiProvider
  connection: AiConnectionView | undefined
  /** The page's polite live region. */
  announce: (text: string) => void
}

type Pending = 'after-save' | 'connect' | null

/** Calls `handle` once for each new answer of a fetcher (the fetcher keeps its data until the next submit). */
function useAnswer(fetcher: FetcherWithComponents<AiActionResult>, handle: (answer: AiActionResult) => void) {
  const handled = useRef<unknown>(fetcher.data)
  useEffect(() => {
    if (!fetcher.data || handled.current === fetcher.data) return
    handled.current = fetcher.data
    handle(fetcher.data)
  })
}

export function ProviderCard({ provider, connection, announce }: ProviderCardProps) {
  const { t } = useTranslation('ai')
  const name = providerName(provider)
  const headingId = useId()
  // One keyed fetcher per action, so an answer still lands when its dialog has gone (Esc does not cancel a save).
  const saveFetcher = useFetcher<AiActionResult>({ key: `ai-save-${provider}` })
  const checkFetcher = useFetcher<AiActionResult>({ key: `ai-check-${provider}` })
  const activateFetcher = useFetcher<AiActionResult>({ key: `ai-activate-${provider}` })
  const removeFetcher = useFetcher<AiActionResult>({ key: `ai-remove-${provider}` })

  const [connectOpen, setConnectOpen] = useState(false)
  const [removeOpen, setRemoveOpen] = useState(false)
  const openedFrom = useRef<'connect' | 'change'>('connect')
  const [unreadable, setUnreadable] = useState(false)
  const pending = useRef<Pending>(null)
  const pressed = useRef({ check: false, activate: false })

  const headingRef = useRef<HTMLHeadingElement>(null)
  const connectRef = useRef<HTMLButtonElement>(null)
  const testRef = useRef<HTMLButtonElement>(null)
  const changeRef = useRef<HTMLButtonElement>(null)
  const removeRef = useRef<HTMLButtonElement>(null)

  const checking = checkFetcher.state === 'submitting'
  const activating = activateFetcher.state === 'submitting'

  const openChange = () => {
    openedFrom.current = 'change'
    setConnectOpen(true)
  }

  const say = (line: string) => {
    announce(line)
  }

  const checked = (view: AiConnectionView) => {
    setUnreadable(false)
    const status = view.check?.status
    if (!status) return
    const line = resultLine(t, name, status)
    say(line)
    if (status === 'connected') toast.success(line)
    else if (status === 'key_refused') toast(`${line}. ${t('card.needsAttention')}`, { action: { label: t('card.change'), onClick: openChange } })
    else toast(line)
  }

  const failure = (answer: Extract<AiActionResult, { ok: false }>) => {
    const problem = answer.problem
    if (problem.kind === 'session') return
    if (problem.kind === 'unreadable') setUnreadable(true)
    if (problem.kind === 'invalid') return
    const text = problemMessage(problem, t)
    say(text)
    toast.error(text)
  }

  useAnswer(saveFetcher, (answer) => {
    if (answer.ok) {
      pending.current = 'after-save'
      if (answer.connection) checked(answer.connection)
    } else if (!connectOpen) failure(answer)
  })
  useAnswer(checkFetcher, (answer) => {
    pressed.current.check = false
    if (answer.ok && answer.connection) checked(answer.connection)
    else if (!answer.ok) failure(answer)
  })
  useAnswer(activateFetcher, (answer) => {
    pressed.current.activate = false
    if (answer.ok) {
      const line = t('result.activated', { provider: name })
      say(line)
      toast.success(line)
      headingRef.current?.focus()
    } else failure(answer)
  })
  useAnswer(removeFetcher, (answer) => {
    if (answer.ok) {
      const line = t('result.removed', { provider: name })
      say(line)
      toast.success(line)
      pending.current = 'connect'
      // The re-read may take the dialog away with the connection, so it cannot close itself.
      setRemoveOpen(false)
    }
  })

  // Focus that waits for the re-read to put its target on screen (Connect after Remove, Test connection after Connect).
  useEffect(() => {
    if (!pending.current || connectOpen || removeOpen) return
    const target =
      pending.current === 'connect' ? connectRef.current : openedFrom.current === 'change' ? changeRef.current : testRef.current
    if (target) {
      target.focus()
      pending.current = null
    }
  })

  const dialogClosed = (opener: 'connect' | 'change' | 'remove') => {
    if (pending.current) return
    const target = opener === 'remove' ? removeRef.current : opener === 'change' ? changeRef.current : connectRef.current
    target?.focus()
  }

  const submit = (fetcher: FetcherWithComponents<AiActionResult>, key: 'check' | 'activate', body: Record<string, string>) => {
    if (pressed.current[key]) return
    pressed.current[key] = true
    void Promise.resolve(fetcher.submit(body, { method: 'post', encType: 'application/json' })).catch(() => {
      pressed.current[key] = false
    })
  }

  const model = connection ? modelLabel(provider, connection.model) : null
  const status = connection?.check?.status
  const refused = status === 'key_refused'
  const statusLine = status === 'model_not_found' || status === 'rate_limited' || status === 'unavailable' ? t(`statusLine.${status}`) : null

  return (
    <section aria-labelledby={headingId}>
      <Card>
        <CardHeader>
          <h2 id={headingId} ref={headingRef} tabIndex={-1} className="font-heading text-base leading-snug font-medium outline-none">
            {name}
          </h2>
          {connection?.active ? (
            <CardAction>
              <Badge variant="secondary">
                <CheckIcon aria-hidden="true" />
                {t('card.active')}
              </Badge>
            </CardAction>
          ) : connection ? (
            <CardAction>
              <Button
                variant="outline"
                size="sm"
                aria-disabled={activating || undefined}
                onClick={() => submit(activateFetcher, 'activate', { intent: 'activate', provider })}
              >
                {activating ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                {t('card.use')}
              </Button>
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3">
          {connection && model ? (
            <>
              <dl className="grid gap-y-2 text-sm sm:grid-cols-[8rem_1fr] sm:gap-x-4">
                <dt className="text-muted-foreground">{t('card.model')}</dt>
                <dd className="min-w-0 break-words">
                  <span className={model.custom ? 'font-mono' : undefined}>{model.name}</span>
                  {model.custom ? <span className="ms-1 text-muted-foreground">{t('card.customId')}</span> : null}
                </dd>
                <dt className="text-muted-foreground">{t('card.apiKey')}</dt>
                <dd>
                  <span aria-hidden="true" className="font-mono tabular-nums">
                    •••• {connection.keyHint}
                  </span>
                  <span className="sr-only">{t('card.keyEnding', { hint: connection.keyHint })}</span>
                </dd>
                <dt className="text-muted-foreground">{t('card.status')}</dt>
                <dd>
                  <CheckStatus check={connection.check} />
                </dd>
              </dl>
              {statusLine ? <p className="text-sm text-muted-foreground">{statusLine}</p> : null}
              {refused || unreadable ? (
                <p className="flex items-start gap-2 text-sm">
                  <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                  <span>
                    <span className="font-medium">{t('card.needsAttention')}</span>
                    {' · '}
                    {unreadable ? t('problem.unreadable') : t('card.refusedLine')}
                  </span>
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2 max-sm:*:w-full">
                <Button
                  ref={testRef}
                  variant="outline"
                  size="sm"
                  aria-disabled={checking || undefined}
                  onClick={() => submit(checkFetcher, 'check', { intent: 'check', provider })}
                >
                  {checking ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                  {checking ? t('card.checking') : t('card.test')}
                </Button>
                <Button ref={changeRef} variant="outline" size="sm" onClick={openChange}>
                  {t('card.change')}
                </Button>
                <Button ref={removeRef} variant="ghost" size="sm" onClick={() => setRemoveOpen(true)}>
                  <TrashIcon aria-hidden="true" />
                  {t('card.remove')}
                </Button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">{t('card.notConnected')}</p>
              <Button
                ref={connectRef}
                size="sm"
                onClick={() => {
                  openedFrom.current = 'connect'
                  setConnectOpen(true)
                }}
              >
                <PlusIcon aria-hidden="true" />
                {t('card.connect')}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
      <ConnectDialog
        provider={provider}
        connection={connection ?? null}
        open={connectOpen}
        onOpenChange={setConnectOpen}
        fetcher={saveFetcher}
        onClosed={() => dialogClosed(openedFrom.current)}
      />
      {connection ? (
        <RemoveConnectionDialog
          provider={provider}
          active={connection.active}
          open={removeOpen}
          onOpenChange={setRemoveOpen}
          fetcher={removeFetcher}
          onClosed={() => dialogClosed('remove')}
        />
      ) : null}
    </section>
  )
}
