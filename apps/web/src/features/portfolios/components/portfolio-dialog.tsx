import { PORTFOLIO_CURRENCIES, PORTFOLIO_DESCRIPTION_MAX, PORTFOLIO_NAME_MAX, type PortfolioCurrency } from '@investhesis/domain'
import { Command as CommandPrimitive } from 'cmdk'
import { ChevronDownIcon, Loader2Icon } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useFetcher } from 'react-router'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Command, CommandItem, CommandList } from '@/components/ui/command'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import { asJson, checkPortfolio, type PortfolioActionResult } from '../portfolios-data'

type Target = { id: string; name: string; description: string | null; currency?: PortfolioCurrency | null; transactions?: number }

type Props = {
  mode: 'create' | 'edit'
  portfolio?: Target | undefined
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Focus returns here when the dialog closes without saving (New portfolio, or the menu button). */
  returnFocusTo: React.RefObject<HTMLElement | null>
  onSaved: (result: Extract<PortfolioActionResult, { ok: true }>) => void
  /** Where the form submits: omit on the Portfolios pages; another route (the trade dialog) passes `/portfolios`. */
  action?: string | undefined
  /** `currency` opens with the Currency control focused instead of Name (Set currency). */
  focus?: 'currency' | undefined
}

const cut = (text: string, max: number) => [...text].slice(0, max).join('')

/** New portfolio / Edit portfolio. The form mounts with the dialog, so every opening starts clean. */
export function PortfolioDialog({ mode, portfolio, open, onOpenChange, returnFocusTo, onSaved, action, focus }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-md"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          returnFocusTo.current?.focus()
        }}
      >
        <Form mode={mode} portfolio={portfolio} onDone={() => onOpenChange(false)} onSaved={onSaved} action={action} focus={focus} />
      </DialogContent>
    </Dialog>
  )
}

function Form({ mode, portfolio, onDone, onSaved, action, focus }: { mode: Props['mode']; portfolio: Target | undefined; onDone: () => void; onSaved: Props['onSaved']; action: string | undefined; focus: 'currency' | undefined }) {
  const { t } = useTranslation(['portfolios', 'common'])
  const fetcher = useFetcher<PortfolioActionResult>()
  const nameRef = useRef<HTMLInputElement>(null)
  const currencyRef = useRef<HTMLButtonElement>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const [name, setName] = useState(portfolio?.name ?? '')
  const [description, setDescription] = useState(portfolio?.description ?? '')
  const stored = portfolio?.currency ?? null
  const [currency, setCurrency] = useState<PortfolioCurrency | ''>(stored ?? '')
  type Field = 'name' | 'description' | 'currency'
  const [clientErrors, setClientErrors] = useState<Partial<Record<Field, string>>>({})
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data && fetcher.data.intent === mode ? fetcher.data : undefined
  const serverError = result && !result.ok ? result : undefined
  const problems: Partial<Record<Field, string>> = { ...(serverError?.field ? { [serverError.field]: serverError.message } : {}), ...clientErrors }
  const formError = serverError && !serverError.field ? serverError.message : null
  // Locked: the portfolio has trades and a currency, or the server just said so (a trade landed while the dialog was open).
  const raceLocked = serverError?.locked === true
  const locked = mode === 'edit' && ((stored !== null && (portfolio?.transactions ?? 0) > 0) || raceLocked)
  const shownCurrency = raceLocked ? (stored ?? '') : currency
  const label = t('portfolios:currency.label')
  const hint = locked ? t('portfolios:currency.locked') : mode === 'edit' && stored === null ? t('portfolios:currency.notSetHint') : t('portfolios:currency.hint')

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok) {
      onDone()
      onSaved(result)
    } else if (result.field === 'name') nameRef.current?.focus()
    // The control is disabled after a lock race, so its error text takes focus (tabIndex -1).
    else if (result.locked) document.getElementById('portfolio-currency-error')?.focus()
  })

  useEffect(() => {
    if (focus === 'currency') currencyRef.current?.focus()
  }, [focus])

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (sending.current) return
    const checked = checkPortfolio({ name, description })
    const missingCurrency = mode === 'create' && currency === ''
    if (!checked.ok || missingCurrency) {
      // Every problem shows at once; focus goes to the first invalid field in order (Name, Description, Currency).
      setClientErrors({
        ...(checked.ok ? {} : { [checked.field]: checked.message }),
        ...(missingCurrency ? { currency: t('portfolios:currency.required') } : {}),
      })
      if (!checked.ok) {
        if (checked.field === 'name') nameRef.current?.focus()
      } else currencyRef.current?.focus()
      return
    }
    setClientErrors({})
    const body: Record<string, unknown> = { intent: mode, portfolioId: portfolio?.id ?? '' }
    if (mode === 'create') {
      body.name = checked.name
      body.currency = currency
      if (checked.description !== null) body.description = checked.description
    } else {
      if (checked.name !== portfolio?.name) body.name = checked.name
      if (checked.description !== (portfolio?.description ?? null)) body.description = checked.description
      if (!locked && currency !== '' && currency !== stored) body.currency = currency
      if (!('name' in body) && !('description' in body) && !('currency' in body)) {
        toast(t('portfolios:results.noChanges'))
        return onDone()
      }
    }
    sending.current = true
    void fetcher.submit(asJson(body), { method: 'post', encType: 'application/json', ...(action ? { action } : {}) })
  }

  const nameError = problems.name ?? null
  const descriptionError = problems.description ?? null
  const currencyError = problems.currency ?? null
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
          autoFocus={focus !== 'currency'}
          autoComplete="off"
          value={name}
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? 'portfolio-name-error' : undefined}
          onChange={(event) => {
            setName(cut(event.target.value, PORTFOLIO_NAME_MAX))
            setClientErrors({})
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
      <Field data-invalid={currencyError ? true : undefined}>
        <FieldLabel htmlFor="portfolio-currency">{label}</FieldLabel>
        <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
          <PopoverTrigger asChild>
            <Button
              id="portfolio-currency"
              ref={currencyRef}
              type="button"
              role="combobox"
              variant="outline"
              aria-expanded={pickerOpen}
              aria-invalid={currencyError ? true : undefined}
              aria-describedby={currencyError ? 'portfolio-currency-hint portfolio-currency-error' : 'portfolio-currency-hint'}
              disabled={locked || pending}
              className="w-full justify-between font-normal"
            >
              <span className={shownCurrency ? '' : 'text-muted-foreground'}>{shownCurrency || t('portfolios:currency.select')}</span>
              <ChevronDownIcon aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start" aria-label={label}>
            <Command>
              {/* No visible search for two options; the hidden input keeps arrow keys and typeahead (U, T) working. */}
              <CommandPrimitive.Input className="sr-only" aria-label={label} />
              <CommandList label={label}>
                  {PORTFOLIO_CURRENCIES.map((c) => (
                    <CommandItem
                      key={c}
                      value={c}
                      data-checked={shownCurrency === c}
                      onSelect={() => {
                        setCurrency(c)
                        setClientErrors({})
                        setPickerOpen(false)
                      }}
                    >
                      {c}
                    </CommandItem>
                  ))}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        <FieldDescription id="portfolio-currency-hint">{hint}</FieldDescription>
        {currencyError ? <FieldError id="portfolio-currency-error" role={undefined} tabIndex={-1} className="outline-none">
            {currencyError}
          </FieldError> : null}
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
            setClientErrors({})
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
