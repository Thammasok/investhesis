import { PORTFOLIO_DESCRIPTION_MAX, PORTFOLIO_NAME_MAX } from '@investhesis/domain'
import { Loader2Icon } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useFetcher } from 'react-router'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { asJson, checkPortfolio, type PortfolioActionResult } from '../portfolios-data'

type Target = { id: string; name: string; description: string | null }

type Props = {
  mode: 'create' | 'edit'
  portfolio?: Target | undefined
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Focus returns here when the dialog closes without saving (New portfolio, or the menu button). */
  returnFocusTo: React.RefObject<HTMLElement | null>
  onSaved: (result: Extract<PortfolioActionResult, { ok: true }>) => void
}

const cut = (text: string, max: number) => [...text].slice(0, max).join('')

/** New portfolio / Edit portfolio. The form mounts with the dialog, so every opening starts clean. */
export function PortfolioDialog({ mode, portfolio, open, onOpenChange, returnFocusTo, onSaved }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-md"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          returnFocusTo.current?.focus()
        }}
      >
        <Form mode={mode} portfolio={portfolio} onDone={() => onOpenChange(false)} onSaved={onSaved} />
      </DialogContent>
    </Dialog>
  )
}

function Form({ mode, portfolio, onDone, onSaved }: { mode: Props['mode']; portfolio: Target | undefined; onDone: () => void; onSaved: Props['onSaved'] }) {
  const { t } = useTranslation(['portfolios', 'common'])
  const fetcher = useFetcher<PortfolioActionResult>()
  const nameRef = useRef<HTMLInputElement>(null)
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const [name, setName] = useState(portfolio?.name ?? '')
  const [description, setDescription] = useState(portfolio?.description ?? '')
  const [clientError, setClientError] = useState<{ field: 'name' | 'description'; message: string } | null>(null)
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data && fetcher.data.intent === mode ? fetcher.data : undefined
  const serverError = result && !result.ok ? result : undefined
  const problem = clientError ?? (serverError?.field ? { field: serverError.field, message: serverError.message } : null)
  const formError = serverError && !serverError.field ? serverError.message : null

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok) {
      onDone()
      onSaved(result)
    } else if (result.field === 'name') nameRef.current?.focus()
  })

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (sending.current) return
    const checked = checkPortfolio({ name, description })
    if (!checked.ok) {
      setClientError({ field: checked.field, message: checked.message })
      if (checked.field === 'name') nameRef.current?.focus()
      return
    }
    setClientError(null)
    const body: Record<string, unknown> = { intent: mode, portfolioId: portfolio?.id ?? '' }
    if (mode === 'create') {
      body.name = checked.name
      if (checked.description !== null) body.description = checked.description
    } else {
      if (checked.name !== portfolio?.name) body.name = checked.name
      if (checked.description !== (portfolio?.description ?? null)) body.description = checked.description
      if (!('name' in body) && !('description' in body)) {
        toast(t('portfolios:results.noChanges'))
        return onDone()
      }
    }
    sending.current = true
    void fetcher.submit(asJson(body), { method: 'post', encType: 'application/json' })
  }

  const nameError = problem?.field === 'name' ? problem.message : null
  const descriptionError = problem?.field === 'description' ? problem.message : null
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{mode === 'create' ? t('portfolios:dialog.newTitle') : t('portfolios:dialog.editTitle')}</DialogTitle>
      </DialogHeader>
      {formError ? (
        <Alert variant="destructive">
          <AlertDescription className="text-foreground">{formError}</AlertDescription>
        </Alert>
      ) : null}
      <Field data-invalid={nameError ? true : undefined}>
        <FieldLabel htmlFor="portfolio-name">{t('portfolios:dialog.name')}</FieldLabel>
        <Input
          id="portfolio-name"
          ref={nameRef}
          autoFocus
          autoComplete="off"
          value={name}
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? 'portfolio-name-error' : undefined}
          onChange={(event) => {
            setName(cut(event.target.value, PORTFOLIO_NAME_MAX))
            setClientError(null)
          }}
        />
        {nameError ? (
          <FieldError id="portfolio-name-error">
            {nameError}
            {serverError?.exists ? (
              <Button asChild variant="link" size="sm" className="ml-2 h-auto p-0">
                <Link to={`/portfolios/${serverError.exists.id}`}>{t('portfolios:dialog.open', { name: serverError.exists.name })}</Link>
              </Button>
            ) : null}
          </FieldError>
        ) : null}
      </Field>
      <Field data-invalid={descriptionError ? true : undefined}>
        <FieldLabel htmlFor="portfolio-description">{t('portfolios:dialog.description')}</FieldLabel>
        <Textarea
          id="portfolio-description"
          rows={3}
          value={description}
          aria-invalid={descriptionError ? true : undefined}
          aria-describedby="portfolio-description-counter"
          onChange={(event) => {
            setDescription(event.target.value)
            setClientError(null)
          }}
        />
        <FieldDescription id="portfolio-description-counter" className="text-right tabular-nums">
          {t('portfolios:dialog.counter', { count: [...description].length, max: PORTFOLIO_DESCRIPTION_MAX })}
        </FieldDescription>
        {descriptionError ? <FieldError>{descriptionError}</FieldError> : null}
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          {t('common:cancel')}
        </Button>
        <Button type="submit" aria-disabled={pending ? true : undefined}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {mode === 'create'
            ? pending
              ? t('portfolios:dialog.creating')
              : t('portfolios:dialog.create')
            : pending
              ? t('portfolios:dialog.saving')
              : t('portfolios:dialog.save')}
        </Button>
      </DialogFooter>
    </form>
  )
}
