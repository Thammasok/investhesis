import { ChainDescription, ChainName, CHAIN_LIMITS, decideEdit, type ChainEditTarget } from '@investhesis/domain'
import { Loader2Icon, TriangleAlertIcon } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher } from 'react-router'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { i18n } from '@/i18n/i18n'
import { serverMessageText } from '@/i18n/messages'
import { asJson, type ChainsActionResult } from '../chains-data'

export const CHAIN_NAME_MAX = 60

export type ChainSaved = Extract<ChainsActionResult, { intent: 'create-chain' | 'edit-chain'; ok: true }>

/** A chain of the investor's, with the ids of its stocks (all of them, in view or not) so a merge's overlap is known before sending. */
export type ChainChoice = ChainEditTarget & { stockIds: readonly string[] }

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: 'create' | 'edit'
  /** The chain being edited; kept while the dialog closes so its content does not change under the animation. */
  chain: ChainChoice | null
  /** Every chain of the investor. */
  all: readonly ChainChoice[]
  /** Focus returns here on cancel. After a save the page moves focus itself, so it clears this first. */
  returnFocusTo: React.RefObject<HTMLElement | null>
  onSaved: (result: ChainSaved) => void
  /** Create, name taken: "Open it" closes the dialog and shows that chain. */
  onOpenExisting: (chainId: string) => void
}

type Other = { id: string; name: string; count: number; overlap: number; description: string | null }
type Step = { kind: 'name' } | { kind: 'merge'; other: Other } | { kind: 'gone' }
/** The text is kept as data so it follows a language switch. */
type Problem = { text: { own: 'nameError' | 'limit' } | { server: string } | { literal: string }; field: 'name' | 'description' | null }
type EditResult = Extract<ChainsActionResult, { intent: 'create-chain' | 'edit-chain' }>

const cut = (text: string, max: number) => Array.from(text).slice(0, max).join('')
const codePoints = (text: string) => Array.from(text).length

/** New chain / Edit chain, with the merge confirmation as a second step. The form mounts with the dialog, so every opening starts clean. */
export function ChainDialog({ open, onOpenChange, mode, chain, all, returnFocusTo, onSaved, onOpenExisting }: Props) {
  // A request in flight keeps the dialog open: closing would unmount the fetcher and drop its answer.
  const busyRef = useRef(false)
  return (
    <Dialog open={open} onOpenChange={(next) => (next || !busyRef.current) && onOpenChange(next)}>
      <DialogContent
        className="sm:max-w-md"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          returnFocusTo.current?.focus()
        }}
      >
        {mode === 'create' || chain ? (
          <ChainForm
            mode={mode}
            chain={chain}
            all={all}
            busyRef={busyRef}
            onClose={() => onOpenChange(false)}
            onSaved={(result) => {
              onSaved(result)
              onOpenChange(false)
            }}
            onOpenExisting={(id) => {
              onOpenExisting(id)
              onOpenChange(false)
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function ChainForm({
  mode,
  chain,
  all,
  busyRef,
  onClose,
  onSaved,
  onOpenExisting,
}: {
  mode: 'create' | 'edit'
  chain: ChainChoice | null
  all: readonly ChainChoice[]
  busyRef: React.RefObject<boolean>
  onClose: () => void
  onSaved: (result: ChainSaved) => void
  onOpenExisting: (chainId: string) => void
}) {
  const { t } = useTranslation(['chains', 'stocks'])
  const stocks = (count: number) => t('stocks:count', { count })
  const fetcher = useFetcher<ChainsActionResult>()
  const inputRef = useRef<HTMLInputElement>(null)
  const mergeTitleRef = useRef<HTMLHeadingElement>(null)
  const handled = useRef<unknown>(null)
  const returning = useRef(false)
  const [name, setName] = useState(chain?.name ?? '')
  const [description, setDescription] = useState(chain?.description ?? '')
  // The step the form moved to by itself (decideEdit), and the problem it found before sending anything.
  const [localStep, setLocalStep] = useState<Step>({ kind: 'name' })
  const [localProblem, setLocalProblem] = useState<Problem | null>(null)
  // The answer the investor has moved past (typed again, went Back, or sent again): it no longer shows.
  const [dismissed, setDismissed] = useState<unknown>(null)
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data && (fetcher.data.intent === 'create-chain' || fetcher.data.intent === 'edit-chain') ? (fetcher.data as EditResult) : undefined

  useEffect(() => {
    inputRef.current?.focus()
    if (mode === 'edit') inputRef.current?.select()
  }, [mode])

  const typedDescription = description.trim() === '' ? null : description

  // What the action's answer says, derived on every render (no state to keep in step with it).
  const live = result && result !== dismissed && !result.ok ? result : undefined
  const needsMerge = live && 'needsMerge' in live ? live.needsMerge : undefined
  const serverStep: Step | null = needsMerge
    ? { kind: 'merge', other: { ...needsMerge, description: all.find((c) => c.id === needsMerge.id)?.description ?? null } }
    : live && 'gone' in live && live.gone
      ? { kind: 'gone' }
      : null
  const step: Step = serverStep ?? localStep
  const exists = live && 'exists' in live && live.exists ? live.exists : null
  const serverError = live?.errors?.find((e) => e.path === 'name' || e.path === 'description')
  const serverProblem: Problem | null =
    !live || serverStep || exists
      ? null
      : 'limit' in live && live.limit
        ? { text: { own: 'limit' }, field: null }
        : serverError
          ? { text: { server: serverError.message }, field: serverError.path === 'name' ? 'name' : 'description' }
          : { text: { literal: live.message }, field: null }
  const problem = localProblem ?? serverProblem

  useEffect(() => {
    if (step.kind === 'merge') mergeTitleRef.current?.focus()
    else if (step.kind === 'name' && returning.current) {
      returning.current = false
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [step.kind])

  // Side effects only: release the busy flag, report a save, move focus to a field with an error.
  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    busyRef.current = false
    if (result.ok) return onSaved(result)
    if ('exists' in result && result.exists) inputRef.current?.focus()
    else if (result.errors?.some((e) => e.path === 'name')) inputRef.current?.focus()
  })

  const send = (body: Record<string, unknown>) => {
    busyRef.current = true
    setLocalProblem(null)
    // A merge in flight keeps showing its step, and the answer before this one no longer shows.
    if (step.kind === 'merge') setLocalStep(step)
    setDismissed(result ?? null)
    void fetcher.submit(asJson(body), { method: 'post', encType: 'application/json' })
  }

  const nameInvalid = () => {
    setLocalProblem({ text: { own: 'nameError' }, field: 'name' })
    inputRef.current?.focus()
  }

  const mergeTotal = (other: Other) => (chain?.stockCount ?? 0) + other.count - other.overlap

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (busyRef.current) return
    if (step.kind === 'merge') {
      if (!chain) return
      const parsedName = ChainName.safeParse(name)
      const body: Record<string, unknown> = { intent: 'edit-chain', chainId: chain.id, merge: true, total: mergeTotal(step.other) }
      if (parsedName.success) body.name = parsedName.data
      const parsedDescription = ChainDescription.safeParse(typedDescription ?? '')
      if (parsedDescription.success && parsedDescription.data !== chain.description) body.description = parsedDescription.data
      return send(body)
    }
    const parsedName = ChainName.safeParse(name)
    if (!parsedName.success) return nameInvalid()
    if (mode === 'create') {
      const body: Record<string, unknown> = { intent: 'create-chain', name: parsedName.data }
      const parsed = ChainDescription.safeParse(typedDescription ?? '')
      if (parsed.success && parsed.data !== null) body.description = parsed.data
      return send(body)
    }
    if (!chain) return
    const decision = decideEdit({ chain, name, description: typedDescription, chains: all })
    if (decision.kind === 'invalid') return nameInvalid()
    if (decision.kind === 'unchanged') {
      toast(i18n.t('stocks:form.noChanges'))
      return onClose()
    }
    if (decision.kind === 'merge') {
      setLocalProblem(null)
      const target = decision.target
      return setLocalStep({ kind: 'merge', other: { id: target.id, name: target.name, count: decision.targetCount, overlap: decision.overlap, description: target.description } })
    }
    const body: Record<string, unknown> = { intent: 'edit-chain', chainId: chain.id, total: chain.stockCount }
    if (parsedName.data !== chain.name) body.name = parsedName.data
    const parsed = ChainDescription.safeParse(typedDescription ?? '')
    if (parsed.success && parsed.data !== chain.description) body.description = parsed.data
    send(body)
  }

  const back = () => {
    setLocalProblem(null)
    setLocalStep({ kind: 'name' })
    setDismissed(result ?? null)
    returning.current = true
  }

  const spinner = pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null
  const title = mode === 'create' ? t('chains:dialog.createTitle') : t('chains:dialog.editTitle')

  if (step.kind === 'gone')
    return (
      <div className="grid gap-4">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">{t('chains:dialog.goneHidden')}</DialogDescription>
        </DialogHeader>
        <Alert variant="destructive">
          <TriangleAlertIcon className="text-destructive" aria-hidden="true" />
          <AlertTitle className="text-foreground">{t('chains:dialog.goneTitle')}</AlertTitle>
          <AlertDescription className="text-foreground">{t('chains:dialog.goneBody')}</AlertDescription>
        </Alert>
        <DialogFooter>
          <Button type="button" onClick={onClose} autoFocus>
            {t('chains:dialog.close')}
          </Button>
        </DialogFooter>
      </div>
    )

  const problemText = (p: Problem) =>
    'own' in p.text ? t(`chains:dialog.${p.text.own}`) : 'server' in p.text ? serverMessageText(p.text.server, t) : p.text.literal
  const formAlert = problem && problem.field === null ? problemText(problem) : null
  const nameError = problem?.field === 'name' ? problemText(problem) : null
  const descriptionError = problem?.field === 'description' ? problemText(problem) : null
  const alert = formAlert ? (
    <Alert variant="destructive">
      <TriangleAlertIcon className="text-destructive" aria-hidden="true" />
      <AlertDescription className="text-foreground">{formAlert}</AlertDescription>
    </Alert>
  ) : null

  if (step.kind === 'merge' && chain) {
    const { other } = step
    const keptDescription = typedDescription !== null && other.description === null
    return (
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <DialogHeader>
          <DialogTitle ref={mergeTitleRef} tabIndex={-1} className="outline-none">
            {t('chains:dialog.mergeTitle', { name: other.name })}
          </DialogTitle>
          <DialogDescription>
            {[
              t('chains:dialog.mergeBody', {
                from: chain.name,
                fromStocks: stocks(chain.stockCount),
                other: other.name,
                otherStocks: stocks(other.count),
                to: name.trim() || other.name,
              }),
              other.overlap > 0 ? t('chains:dialog.mergeOverlap', { count: other.overlap, other: other.name }) : null,
              keptDescription ? t('chains:dialog.mergeKeptDescription', { from: chain.name }) : null,
              t('chains:dialog.mergeNoSplit'),
            ]
              .filter(Boolean)
              .join(' ')}
          </DialogDescription>
        </DialogHeader>
        {alert}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={back} disabled={pending}>
            {t('chains:dialog.back')}
          </Button>
          <Button type="submit" disabled={pending}>
            {spinner}
            {t('chains:dialog.merge', { stocks: stocks(mergeTotal(other)) })}
          </Button>
        </DialogFooter>
      </form>
    )
  }

  const nameMessage = exists ? t('chains:dialog.exists', { name: exists.name }) : nameError
  const near = codePoints(description) >= CHAIN_LIMITS.descriptionMax - 50
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className={mode === 'edit' && (chain?.stockCount ?? 0) > 0 ? undefined : 'sr-only'}>
          {mode === 'edit' && (chain?.stockCount ?? 0) > 0 ? t('chains:dialog.renameHint', { stocks: stocks(chain?.stockCount ?? 0) }) : title}
        </DialogDescription>
      </DialogHeader>
      {alert}
      <Field data-invalid={nameMessage ? true : undefined}>
        <FieldLabel htmlFor="chain-name">{t('chains:dialog.name')}</FieldLabel>
        <Input
          id="chain-name"
          ref={inputRef}
          value={name}
          autoComplete="off"
          readOnly={pending}
          aria-invalid={nameMessage ? true : undefined}
          aria-describedby={nameMessage ? 'chain-name-error' : undefined}
          onChange={(e) => {
            // The limit counts code points (60 emoji fit), like the domain rule, so it is cut here, not by maxLength.
            setName(cut(e.target.value, CHAIN_NAME_MAX))
            setLocalProblem(null)
            setDismissed(result ?? null)
          }}
        />
        {nameMessage ? (
          <FieldError id="chain-name-error">
            {nameMessage}
            {exists ? (
              <Button type="button" variant="link" size="sm" className="ml-2 h-auto p-0" onClick={() => onOpenExisting(exists.id)}>
                {t('chains:dialog.openIt')}
              </Button>
            ) : null}
          </FieldError>
        ) : null}
      </Field>
      <Field data-invalid={descriptionError ? true : undefined}>
        <FieldLabel htmlFor="chain-description">{t('chains:dialog.descriptionLabel')}</FieldLabel>
        <Textarea
          id="chain-description"
          value={description}
          className="min-h-24 resize-y"
          readOnly={pending}
          aria-invalid={descriptionError ? true : undefined}
          aria-describedby={descriptionError ? 'chain-description-error chain-description-count' : 'chain-description-count'}
          onChange={(e) => {
            setDescription(cut(e.target.value, CHAIN_LIMITS.descriptionMax))
            setLocalProblem(null)
            setDismissed(result ?? null)
          }}
        />
        {descriptionError ? <FieldError id="chain-description-error">{descriptionError}</FieldError> : null}
        <FieldDescription id="chain-description-count" className="text-right tabular-nums" aria-live={near ? 'polite' : 'off'}>
          {t('chains:dialog.counter', { count: codePoints(description), max: CHAIN_LIMITS.descriptionMax })}
        </FieldDescription>
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
          {t('chains:dialog.cancel')}
        </Button>
        <Button type="submit" disabled={pending}>
          {spinner}
          {mode === 'create' ? t('chains:dialog.create') : t('chains:dialog.save')}
        </Button>
      </DialogFooter>
    </form>
  )
}
