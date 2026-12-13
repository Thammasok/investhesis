import { Loader2Icon } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { FetcherWithComponents } from 'react-router'
import { AiConnectionPut, MODEL_ID_PATTERN, type AiProvider } from '@investhesis/domain'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { serverMessageText } from '@/i18n/messages'
import { loose } from '@/i18n/loose-t'
import type { AiActionResult } from '../ai-data'
import { defaultModel, modelLabel, providerKeyUrl, providerName, type AiConnectionView } from '../ai-model'
import { problemMessage } from '../ai-text'
import { ModelPicker, OTHER_MODEL } from './model-picker'

type ConnectDialogProps = {
  provider: AiProvider
  /** The saved connection when changing; `null` when connecting. */
  connection: AiConnectionView | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The card's keyed fetcher, so a save still lands when the dialog was closed (Esc does not cancel it). */
  fetcher: FetcherWithComponents<AiActionResult>
  /** Focus goes back through the card (the opener may be replaced by the re-read). */
  onClosed: () => void
}

/** A problem kept as data so it follows a language switch: one of this form's own checks, or the API's rule message. */
type FieldText = { own: 'keyRequired' | 'keyWhitespace' | 'keyLength' | 'modelRequired' | 'modelFormat' } | { server: string }

export function ConnectDialog({ open, onOpenChange, onClosed, ...rest }: ConnectDialogProps) {
  const keyRef = useRef<HTMLInputElement>(null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-lg"
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          keyRef.current?.focus()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          onClosed()
        }}
      >
        <ConnectForm {...rest} keyRef={keyRef} onDone={() => onOpenChange(false)} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

/** The form mounts with the dialog, so every opening starts empty: the key is never kept after a send or a close. */
function ConnectForm({
  provider,
  connection,
  fetcher,
  keyRef,
  onDone,
  onCancel,
}: Pick<ConnectDialogProps, 'provider' | 'connection' | 'fetcher'> & {
  keyRef: React.RefObject<HTMLInputElement | null>
  onDone: () => void
  onCancel: () => void
}) {
  const { t } = useTranslation(['ai', 'common'])
  const ids = useId()
  const name = providerName(provider)
  const changing = connection !== null
  // What the card's fetcher held when this dialog opened: only a newer answer is this dialog's.
  const [baseline] = useState(fetcher.data)
  const handled = useRef<unknown>(baseline)
  const sending = useRef(false)
  const customRef = useRef<HTMLInputElement>(null)
  const selectRef = useRef<HTMLButtonElement>(null)

  const initial = connection ? modelLabel(provider, connection.model) : null
  const [apiKey, setApiKey] = useState('')
  const [show, setShow] = useState(false)
  const [choice, setChoice] = useState(initial?.custom ? OTHER_MODEL : (connection?.model ?? defaultModel(provider)))
  const [customId, setCustomId] = useState(initial?.custom ? initial.name : '')
  const [keyProblem, setKeyProblem] = useState<FieldText | null>(null)
  const [modelProblem, setModelProblem] = useState<FieldText | null>(null)

  const saving = fetcher.state === 'submitting'
  const result = fetcher.data !== baseline ? fetcher.data : undefined
  const failed = result && !result.ok && result.intent === 'save' ? result.problem : null
  const fieldErrors = failed?.kind === 'invalid' ? failed.errors : []
  const serverKey = fieldErrors.find((e) => e.path === 'apiKey')?.message
  const serverModel = fieldErrors.find((e) => e.path === 'model')?.message
  const keyText: FieldText | null = keyProblem ?? (serverKey ? { server: serverKey } : null)
  const modelText: FieldText | null = modelProblem ?? (serverModel ? { server: serverModel } : null)
  const alert = failed && failed.kind !== 'session' && !(failed.kind === 'invalid' && (serverKey || serverModel)) ? failed : null

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok) onDone()
    else if (result.intent === 'save') {
      const problem = result.problem
      if (problem.kind === 'session') return
      const hasKey = problem.kind === 'invalid' && problem.errors.some((e) => e.path === 'apiKey')
      const hasModel = problem.kind === 'invalid' && problem.errors.some((e) => e.path === 'model')
      if (hasModel && !hasKey) (choice === OTHER_MODEL ? customRef : selectRef).current?.focus()
      else keyRef.current?.focus()
    }
  })

  const text = (problem: FieldText) => ('own' in problem ? loose(t)(`ai:validation.${problem.own}`) : serverMessageText(problem.server, t))
  const modelId = choice === OTHER_MODEL ? customId.trim() : choice

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving || sending.current) return
    const typedKey = apiKey.trim()
    let nextKey: FieldText | null = null
    let nextModel: FieldText | null = null
    if (typedKey === '') {
      if (!changing) nextKey = { own: 'keyRequired' }
    } else if (/\s/u.test(typedKey)) nextKey = { own: 'keyWhitespace' }
    else if (typedKey.length < 20 || typedKey.length > 300) nextKey = { own: 'keyLength' }
    if (modelId === '') nextModel = { own: 'modelRequired' }
    else if (!MODEL_ID_PATTERN.test(modelId.startsWith('models/') ? modelId.slice(7) : modelId)) nextModel = { own: 'modelFormat' }
    // Sent as typed (the API strips a `models/` prefix itself); a key is left out when empty, to keep the saved one.
    const body: Record<string, string> = typedKey === '' ? { model: modelId } : { apiKey: typedKey, model: modelId }
    // The domain schema has the last word: anything the checks above missed is refused here too.
    if (!nextKey && !nextModel && !AiConnectionPut.safeParse(body).success) nextModel = { own: 'modelFormat' }
    setKeyProblem(nextKey)
    setModelProblem(nextModel)
    if (nextKey || nextModel) {
      if (nextKey) keyRef.current?.focus()
      else (choice === OTHER_MODEL ? customRef : selectRef).current?.focus()
      return
    }
    // Forget the key now: from here it lives only in this request's JSON body (never a URL, storage or the page).
    setApiKey('')
    setShow(false)
    if (keyRef.current) keyRef.current.value = ''
    sending.current = true
    void Promise.resolve(fetcher.submit({ intent: 'save', provider, body }, { method: 'post', encType: 'application/json' })).catch(() => {
      sending.current = false
    })
  }

  const keyDesc = `${ids}-key-help`
  const keyErr = `${ids}-key-error`
  const modelErr = `${ids}-model-error`
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>{t(changing ? 'ai:dialog.changeTitle' : 'ai:dialog.connectTitle', { provider: name })}</DialogTitle>
      </DialogHeader>
      <Field data-invalid={keyText ? true : undefined}>
        <FieldLabel htmlFor={`${ids}-key`}>
          {t('ai:dialog.apiKey')}
          {changing ? null : <span aria-hidden="true"> *</span>}
        </FieldLabel>
        <InputGroup>
          <InputGroupInput
            id={`${ids}-key`}
            ref={keyRef}
            type={show ? 'text' : 'password'}
            value={apiKey}
            readOnly={saving}
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="none"
            className="font-mono"
            aria-required={changing ? undefined : true}
            aria-invalid={keyText ? true : undefined}
            aria-describedby={`${keyDesc}${keyText ? ` ${keyErr}` : ''}`}
            onChange={(e) => {
              setApiKey(e.target.value)
              setKeyProblem(null)
            }}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              aria-pressed={show}
              onClick={() => setShow((v) => !v)}
            >
              {t('ai:dialog.showKey')}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        <FieldDescription id={keyDesc}>
          {changing ? <span className="block">{t('ai:dialog.keepKey', { hint: connection.keyHint })}</span> : null}
          <a href={providerKeyUrl(provider)} target="_blank" rel="noopener noreferrer" className="underline underline-offset-3">
            {t('ai:dialog.createKey', { provider: name })}
          </a>{' '}
          {t('ai:dialog.keyStored')}
        </FieldDescription>
        {keyText ? <FieldError id={keyErr}>{text(keyText)}</FieldError> : null}
      </Field>
      <ModelPicker
        provider={provider}
        choice={choice}
        customId={customId}
        readOnly={saving}
        problem={modelText ? text(modelText) : null}
        describedBy={modelErr}
        customRef={customRef}
        selectRef={selectRef}
        onChoice={(next) => {
          setChoice(next)
          setModelProblem(null)
          if (next === OTHER_MODEL) setTimeout(() => customRef.current?.focus(), 0)
        }}
        onCustomId={(id) => {
          setCustomId(id)
          setModelProblem(null)
        }}
      />
      <p role="status" className="sr-only">
        {saving ? t('ai:dialog.savingNote', { provider: name }) : ''}
      </p>
      {alert ? (
        <Alert variant="destructive">
          <AlertDescription>{problemMessage(alert, t)}</AlertDescription>
        </Alert>
      ) : null}
      <DialogFooter className="flex-col gap-2 sm:flex-row">
        <Button
          type="submit"
          size="sm"
          aria-disabled={saving || undefined}
          className="w-full sm:order-2 sm:w-auto"
          onClick={(e) => {
            if (saving) e.preventDefault()
          }}
        >
          {saving ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {saving ? t('ai:dialog.saving') : t('ai:dialog.save')}
        </Button>
        <Button type="button" variant="outline" size="sm" className="w-full sm:order-1 sm:w-auto" onClick={onCancel}>
          {t('common:cancel')}
        </Button>
      </DialogFooter>
    </form>
  )
}
