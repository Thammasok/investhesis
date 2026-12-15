import { Loader2Icon, TriangleAlertIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher } from 'react-router'
import { CASH_NOTE_MAX, conversionReceived } from '@investhesis/domain'
import { DatePicker } from '@/components/date-picker'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '@/components/ui/input-group'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { localToday } from '@/features/transactions/transaction-form-model'
import { asJson, shortText, type CashActionResult } from '../cash-data'
import { ADD_KINDS, check, emptyValues, FIELD_ORDER, firstInvalid, valuesOf, amountKey, type AddKind, type CashField, type CashFormValues, type FieldErrors } from '../cash-form-model'
import { moneyText, project } from '../cash-model'
import type { CashCurrency, CashPortfolio, CashRead, CashRow, CashSnapshot, StockRef } from '../cash-types'
import { StockCombobox } from './stock-combobox'

export type CashSaved = { kind: 'added' | 'updated'; entry: CashSnapshot } | { kind: 'unchanged' }

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  portfolio: CashPortfolio
  /** The loaded log: the preview, the live problem and the stocks of a dividend come from it. `null` before it is read. */
  read: CashRead | null
  /** The entry being edited; without one the dialog adds. */
  entry?: CashRow | undefined
  /** What a caller (the Add cash button of a trade) starts the form with; the investor can still change all of it. */
  preset?: { kind?: AddKind; currency?: CashCurrency; amount?: string; date?: string } | undefined
  onSaved: (saved: CashSaved) => void
  onCloseAutoFocus?: (event: Event) => void
  /** Called by Set currency (a dividend needs the portfolio's currency); the caller closes this dialog and opens its own. */
  onSetCurrency?: (() => void) | undefined
}

/**
 * Add or edit one cash entry: Deposit, Withdraw, Convert or Dividend (an opening balance edits only its date, amount and note).
 * The form mounts with the dialog, so every opening starts from the stored values or the preset. It posts to the cash action
 * of `/portfolios/:id`, so any page can open it.
 */
export function CashEntryDialog({ open, onOpenChange, onCloseAutoFocus, ...form }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg" onCloseAutoFocus={onCloseAutoFocus}>
        <CashEntryForm {...form} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

const count = (s: string) => [...s].length
const symbolOf = (currency: CashCurrency | null) => (currency === 'THB' ? '฿' : currency === 'USD' ? '$' : null)
const SIMPLE = /^\d+(\.\d+)?$/

/** The stocks a dividend can name: every stock the portfolio has traded, sold out ones included. */
function tradedStocks(read: CashRead | null): StockRef[] {
  const byId = new Map<string, StockRef>()
  for (const row of read?.entries ?? []) if (row.source === 'trade' && row.stock) byId.set(row.stock.id, row.stock)
  return [...byId.values()].sort((a, b) => (a.ticker < b.ticker ? -1 : a.ticker > b.ticker ? 1 : 0))
}

function CashEntryForm({ portfolio, read, entry, preset, onSaved, onCancel, onSetCurrency }: Omit<Props, 'open' | 'onOpenChange' | 'onCloseAutoFocus'> & { onCancel: () => void }) {
  const { t } = useTranslation('cash')
  const fetcher = useFetcher<CashActionResult>()
  const formRef = useRef<HTMLFormElement>(null)
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const refs = useRef<Partial<Record<CashField, HTMLElement | null>>>({})
  const [today] = useState(() => localToday())
  const [original] = useState(entry ?? null)
  const [values, setValues] = useState<CashFormValues>(() => {
    if (original) return valuesOf(original)
    const kind = preset?.kind ?? 'deposit'
    const start = emptyValues(preset?.date ?? today, kind, kind === 'conversion' ? 'THB' : (preset?.currency ?? portfolio.currency ?? 'THB'))
    return { ...start, amount: preset?.amount ?? '' }
  })
  const [clientErrors, setClientErrors] = useState<FieldErrors>({})
  // What the server answered, as field problems; a field the investor has edited since drops its problem.
  const result = fetcher.data
  const [cleared, setCleared] = useState<{ result: unknown; fields: readonly CashField[] }>({ result: null, fields: [] })
  const pending = fetcher.state !== 'idle'
  const kind = values.kind
  const editing = original !== null
  const stocks = useMemo(() => tradedStocks(read), [read])
  // A dividend is paid in the portfolio's currency; every other entry has its own currency in the form.
  const dividendHere = kind === 'dividend' && !editing
  const currency: CashCurrency | null = dividendHere ? portfolio.currency : values.currency
  const noCurrency = dividendHere && portfolio.currency === null

  const focusField = (field: CashField) => {
    if (field === 'currency') formRef.current?.querySelector<HTMLElement>('[data-field="currency"] [role="radio"][aria-checked="true"], [data-field="currency"] [role="radio"]')?.focus()
    else refs.current[field]?.focus()
  }

  const refused = result && !result.ok ? result : null
  const fromServer: FieldErrors = {}
  for (const e of refused?.errors ?? []) fromServer[e.field] ??= e.message
  if (refused?.short) {
    // A moved date is the likelier culprit when the edit changed it; otherwise the amount is.
    fromServer[original !== null && values.date !== original.date ? 'date' : 'amount'] = shortText(refused.short)
  }
  const serverErrors: FieldErrors = Object.fromEntries(Object.entries(fromServer).filter(([field]) => cleared.result !== result || !cleared.fields.includes(field as CashField)))
  const alert = refused && Object.keys(fromServer).length === 0 ? refused.message : null

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok) {
      if (result.intent !== 'delete-cash') onSaved({ kind: result.intent === 'add-cash' ? 'added' : 'updated', entry: result.entry })
      return
    }
    const first = firstInvalid(fromServer)
    if (first) focusField(first)
  })

  const set = <K extends keyof CashFormValues>(key: K, value: CashFormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }))
    const field: CashField | null = key === 'stockId' ? 'stock' : key === 'kind' ? null : (key as CashField)
    if (field) {
      setClientErrors(({ [field]: _gone, ...rest }) => rest)
      setCleared((c) => ({ result, fields: [...(c.result === result ? c.fields : []), field] }))
    }
    if (key === 'kind') {
      setClientErrors({})
      setCleared({ result, fields: [...FIELD_ORDER] })
    }
  }

  const checked = check(values, today, original)
  // The ledger answers with and without the request: the balances after, and the first day a currency would go below zero.
  const projection = checked.ok && read && currency !== null && !noCurrency ? project(read, { candidate: { ...checked.candidate, currency } }) : null
  const problem = projection?.problem ?? null
  const problemText = problem ? shortText(problem) : null
  const errors: FieldErrors = { ...serverErrors, ...clientErrors, ...(problemText ? { amount: problemText } : {}) }

  const received = useMemo(() => {
    if (kind !== 'conversion') return null
    const [amount, rate] = [values.amount.trim(), values.rate.trim()]
    if (!SIMPLE.test(amount) || !SIMPLE.test(rate) || !/[1-9]/.test(rate)) return null
    try {
      const out = conversionReceived(values.currency, amount, rate)
      return moneyText(out, values.currency === 'THB' ? 'USD' : 'THB')
    } catch {
      return null
    }
  }, [kind, values.amount, values.rate, values.currency])

  const submit = () => {
    if (pending || sending.current) return
    if (!checked.ok) {
      setClientErrors(checked.errors)
      const first = firstInvalid(checked.errors)
      if (first) focusField(first)
      return
    }
    if (noCurrency) return
    if (problemText) {
      focusField('amount')
      return
    }
    setClientErrors({})
    if (original && Object.keys(checked.body).length === 0) return onSaved({ kind: 'unchanged' })
    sending.current = true
    const payload = original ? { intent: 'edit-cash', portfolioId: portfolio.id, entryId: original.id, body: checked.body } : { intent: 'add-cash', portfolioId: portfolio.id, body: checked.body }
    void Promise.resolve(fetcher.submit(asJson(payload), { method: 'post', action: `/portfolios/${portfolio.id}`, encType: 'application/json' })).catch(() => {
      sending.current = false
    })
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    submit()
  }
  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      submit()
    }
  }

  const describe = (field: CashField, extra = '') => [extra, errors[field] ? `cash-${field}-error` : ''].filter(Boolean).join(' ') || undefined
  const symbol = symbolOf(currency)
  const noteCount = count(values.note.trim())
  const title = editing ? t(`dialog.editTitle.${original.kind}`) : t('dialog.addTitle')
  const submitLabel = editing ? t('dialog.submit.edit') : t(`dialog.submit.${kind as AddKind}`)
  const opening = editing && original.kind === 'opening'
  const amountLabel = t(`dialog.${amountKey(kind)}`)
  const preview = projection ? t('dialog.preview', { thb: moneyText(projection.balances.THB, 'THB'), usd: moneyText(projection.balances.USD, 'USD') }) : ''
  const radios = (field: 'currency', ariaLabelledBy: string, options: { value: CashCurrency; label: string }[]) => (
    <RadioGroup value={values[field]} onValueChange={(v) => set(field, v as CashCurrency)} aria-labelledby={ariaLabelledBy} disabled={pending} className="flex flex-wrap gap-x-4 gap-y-2">
      {options.map((o) => (
        <Field key={o.value} orientation="horizontal" className="w-auto">
          <RadioGroupItem value={o.value} id={`cash-currency-${o.value}`} />
          <FieldLabel htmlFor={`cash-currency-${o.value}`} className="font-normal">
            {o.label}
          </FieldLabel>
        </Field>
      ))}
    </RadioGroup>
  )

  return (
    <form ref={formRef} onSubmit={onSubmit} onKeyDown={onKeyDown} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="sr-only">{t('dialog.description', { name: portfolio.name })}</DialogDescription>
      </DialogHeader>
      {alert ? (
        <Alert variant="destructive" role="alert">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertDescription className="text-foreground">{alert}</AlertDescription>
        </Alert>
      ) : null}

      {editing ? null : (
        <FieldSet data-field="kind">
          <FieldLegend variant="label" id="cash-kind-legend">
            {t('dialog.kind')}
          </FieldLegend>
          <RadioGroup value={kind} onValueChange={(v) => set('kind', v as AddKind)} aria-labelledby="cash-kind-legend" disabled={pending} className="flex flex-wrap gap-x-4 gap-y-2">
            {ADD_KINDS.map((k) => (
              <Field key={k} orientation="horizontal" className="w-auto">
                <RadioGroupItem value={k} id={`cash-kind-${k}`} autoFocus={values.kind === k} />
                <FieldLabel htmlFor={`cash-kind-${k}`} className="font-normal">
                  {t(`actions.${k === 'withdrawal' ? 'withdraw' : k === 'conversion' ? 'convert' : k}`)}
                </FieldLabel>
              </Field>
            ))}
          </RadioGroup>
        </FieldSet>
      )}

      <div className={cn('grid gap-4', !opening && 'sm:grid-cols-2')}>
        <Field data-invalid={errors.date ? true : undefined}>
          <FieldLabel htmlFor="cash-date">{t('dialog.date')}</FieldLabel>
          <DatePicker id="cash-date" triggerRef={(el) => void (refs.current.date = el)} max={today} value={values.date} disabled={pending} onChange={(v) => set('date', v)} aria-invalid={errors.date ? true : undefined} aria-describedby={describe('date')} />
          {errors.date ? <FieldError id="cash-date-error">{errors.date}</FieldError> : null}
        </Field>
        {opening ? null : (
          <Field data-invalid={errors.time ? true : undefined}>
            <FieldLabel htmlFor="cash-time">{t('dialog.time')}</FieldLabel>
            <Input
              id="cash-time"
              ref={(el) => void (refs.current.time = el)}
              type="time"
              step={60}
              value={values.time}
              disabled={pending}
              onChange={(e) => set('time', e.target.value)}
              className="w-32 appearance-none bg-background tabular-nums [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none"
              aria-invalid={errors.time ? true : undefined}
              aria-describedby={describe('time')}
            />
            {errors.time ? <FieldError id="cash-time-error">{errors.time}</FieldError> : null}
          </Field>
        )}
      </div>

      {(kind === 'deposit' || kind === 'withdrawal') && !opening ? (
        <FieldSet data-field="currency">
          <FieldLegend variant="label" id="cash-currency-legend">
            {t('dialog.currency')}
          </FieldLegend>
          {radios('currency', 'cash-currency-legend', [
            { value: 'THB', label: 'THB' },
            { value: 'USD', label: 'USD' },
          ])}
        </FieldSet>
      ) : null}
      {kind === 'conversion' ? (
        <FieldSet data-field="currency">
          <FieldLegend variant="label" id="cash-currency-legend">
            {t('dialog.pay')}
          </FieldLegend>
          {radios('currency', 'cash-currency-legend', [
            { value: 'THB', label: t('dialog.payTHB') },
            { value: 'USD', label: t('dialog.payUSD') },
          ])}
        </FieldSet>
      ) : null}

      {kind === 'dividend' ? (
        <Field data-invalid={errors.stock ? true : undefined}>
          <FieldLabel htmlFor="cash-stock">{t('dialog.stock')}</FieldLabel>
          <StockCombobox
            id="cash-stock"
            triggerRef={(el) => void (refs.current.stock = el)}
            stocks={stocks}
            value={values.stockId}
            fallback={editing && original.stock === null ? t('dialog.deletedStock') : null}
            onChange={(id) => set('stockId', id)}
            invalid={Boolean(errors.stock)}
            describedBy={describe('stock')}
            disabled={pending}
          />
          {errors.stock ? <FieldError id="cash-stock-error">{errors.stock}</FieldError> : null}
        </Field>
      ) : null}

      <Field data-invalid={errors.amount ? true : undefined}>
        <FieldLabel htmlFor="cash-amount">{amountLabel}</FieldLabel>
        <InputGroup>
          {symbol ? (
            <InputGroupAddon>
              <span aria-hidden="true">{symbol}</span>
            </InputGroupAddon>
          ) : null}
          <InputGroupInput
            id="cash-amount"
            ref={(el) => void (refs.current.amount = el)}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={values.amount}
            disabled={pending}
            onChange={(e) => set('amount', e.target.value)}
            className="tabular-nums"
            aria-invalid={errors.amount ? true : undefined}
            aria-describedby={describe('amount')}
          />
        </InputGroup>
        {errors.amount ? (
          <FieldError id="cash-amount-error">
            {errors.amount}
            {problem?.sameDaySell && errors.amount === problemText ? <span className="block">{t('problem.sameDay')}</span> : null}
          </FieldError>
        ) : null}
      </Field>

      {kind === 'conversion' ? (
        <>
          <Field data-invalid={errors.rate ? true : undefined}>
            <FieldLabel htmlFor="cash-rate">{t('dialog.rate')}</FieldLabel>
            <InputGroup className="h-auto flex-wrap sm:h-8 sm:flex-nowrap">
              <InputGroupInput
                id="cash-rate"
                ref={(el) => void (refs.current.rate = el)}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={values.rate}
                disabled={pending}
                onChange={(e) => set('rate', e.target.value)}
                className="tabular-nums"
                aria-invalid={errors.rate ? true : undefined}
                aria-describedby={describe('rate')}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupText>{t('dialog.rateUnit')}</InputGroupText>
              </InputGroupAddon>
            </InputGroup>
            {errors.rate ? <FieldError id="cash-rate-error">{errors.rate}</FieldError> : null}
          </Field>
          <output htmlFor="cash-amount cash-rate" className="block font-medium tabular-nums">
            {received ? t('dialog.receive', { amount: received }) : ''}
          </output>
        </>
      ) : null}

      {noCurrency ? (
        <Alert variant="destructive" role="alert">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-foreground">
            <span>{t('dialog.noCurrency', { name: portfolio.name })}</span>
            {onSetCurrency ? (
              <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={onSetCurrency}>
                {t('dialog.setCurrency')}
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      <Field data-invalid={errors.note ? true : undefined}>
        <FieldLabel htmlFor="cash-note">{t('dialog.note')}</FieldLabel>
        <Textarea
          id="cash-note"
          ref={(el) => void (refs.current.note = el)}
          rows={2}
          value={values.note}
          disabled={pending}
          onChange={(e) => set('note', e.target.value)}
          aria-invalid={errors.note ? true : undefined}
          aria-describedby={describe('note', 'cash-note-count')}
        />
        <p id="cash-note-count" aria-live="off" className={cn('text-right text-xs tabular-nums text-muted-foreground', noteCount > CASH_NOTE_MAX && 'font-medium text-foreground')}>
          {t('dialog.noteCount', { count: noteCount, max: CASH_NOTE_MAX })}
        </p>
        {errors.note ? <FieldError id="cash-note-error">{errors.note}</FieldError> : null}
      </Field>

      <p aria-live="polite" className="min-h-5 text-sm tabular-nums text-muted-foreground">
        {preview}
      </p>

      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('dialog.cancel')}
        </Button>
        <Button type="submit" aria-disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  )
}
