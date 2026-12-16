import { Loader2Icon, TriangleAlertIcon } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useFetcher } from 'react-router'
import { TRANSACTION_NOTE_MAX, type Transaction, type TransactionCurrency } from '@investhesis/domain'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { DatePicker } from '@/components/date-picker'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { isLanguage } from '@/i18n/i18n'
import { formatDay } from '@/lib/format-date'
import { formatExactMoney, formatShares } from '@/lib/number-format'
import { cn } from '@/lib/utils'
import { CashEntryDialog } from '@/features/cash/components/cash-entry-dialog'
import { typedDecimal } from '@/features/cash/cash-model'
import { shortText } from '@/features/cash/cash-data'
import type { CashReader } from '@/features/cash/use-portfolio-cash'
import type { TransactionActionResult } from '../transaction-actions'
import { defaultPortfolioId, type PortfolioChoice } from '../types'
import { PortfolioOption } from './portfolio-option'
import { useLanguageKey } from './use-language-key'
import { issueText, PortfolioProblem } from './portfolio-problem'
import { SetCurrencyDialog } from './set-currency-dialog'
import { TradeCashLine, useShortText, useTradeCash, type TradeCashProblem } from './trade-cash'
import {
  checkValues,
  createBody,
  emptyValues,
  firstInvalid,
  localToday,
  patchBody,
  portfolioIssue,
  pickedCurrency,
  previewOf,
  valuesOf,
  type FieldErrors,
  type FormValues,
  type TransactionField,
} from '../transaction-form-model'

export type TransactionSaved = { kind: 'added' | 'updated'; transaction: Transaction } | { kind: 'unchanged' }

type Props = {
  mode: 'add' | 'edit'
  stock: { ticker: string; currency: TransactionCurrency }
  /** The investor's portfolios; none yet means the first trade creates Main. */
  portfolios: readonly PortfolioChoice[]
  /** The saved log, newest first. */
  entries: readonly Transaction[]
  /** The trade being edited. */
  entry?: Transaction | undefined
  /** Reads a portfolio's cash for the cash line; without it the dialog says nothing about cash. */
  cashRead?: CashReader | undefined
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: (saved: TransactionSaved) => void
  onCloseAutoFocus: (event: Event) => void
}

/** Add or edit one trade. The form mounts with the dialog, so every opening starts from the stored values. */
export function TransactionDialog({ mode, stock, portfolios, entries, entry, cashRead, open, onOpenChange, onSaved, onCloseAutoFocus }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg" onCloseAutoFocus={onCloseAutoFocus}>
        <TransactionForm mode={mode} stock={stock} portfolios={portfolios} entries={entries} entry={entry} cashRead={cashRead} onSaved={onSaved} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

const count = (s: string) => [...s].length
const NEW_PORTFOLIO = '__new__'

function TransactionForm({ mode, stock, portfolios, entries, entry, cashRead, onSaved, onCancel }: Omit<Props, 'open' | 'onOpenChange' | 'onCloseAutoFocus'> & { onCancel: () => void }) {
  const { t, i18n } = useTranslation(['shares', 'portfolios'])
  const { t: tc } = useTranslation('cash')
  const lng = isLanguage(i18n.language) ? i18n.language : 'en'
  const fetcher = useFetcher<TransactionActionResult>()
  const formRef = useRef<HTMLFormElement>(null)
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const refs = useRef<Partial<Record<TransactionField, HTMLElement | null>>>({})
  const [today] = useState(() => localToday())
  const [original] = useState(entry)
  const others = entries.filter((e) => e.id !== original?.id)
  // The log's currency: the other trades fix it, and a new trade must match (FR-007).
  const logCurrency = others[0]?.currency ?? null
  const [values, setValues] = useState<FormValues>(() => (original ? valuesOf(original) : emptyValues(today, defaultPortfolioId(entries, portfolios))))
  const [clientErrors, setClientErrors] = useState<FieldErrors>({})
  const [settingCurrency, setSettingCurrency] = useState<PortfolioChoice | null>(null)
  const [cashDialog, setCashDialog] = useState<{ open: boolean; target: TradeCashProblem | null; date: string }>({ open: false, target: null, date: '' })
  // The server's refusal stays until the investor changes the trade or adds cash.
  const [cashCleared, setCashCleared] = useState<unknown>(null)
  const selectRef = useRef<HTMLElement | null>(null)
  const languageKey = useLanguageKey(selectRef)
  // Edit keeps the stored currency; a new trade takes the portfolio's, or the stock's while Main is yet to be made. null = unknown.
  const currency: TransactionCurrency | null = original ? original.currency : pickedCurrency(portfolios, values.portfolioId, stock.currency)
  const issue = original ? null : portfolioIssue(portfolios, values.portfolioId, logCurrency)
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data
  const serverErrors: FieldErrors = {}
  const portfolioName = (id: string) => portfolios.find((p) => p.id === id)?.name
  if (result && !result.ok) {
    for (const e of result.errors ?? []) serverErrors[e.field] ??= e.message
    if (result.code === 'portfolio_currency_unset') {
      const name = portfolioName(result.portfolioId ?? values.portfolioId)
      if (name) serverErrors.portfolio = t('dialog.portfolioUnset', { name })
    }
    if (result.code === 'currency_mismatch') {
      // The same sentence as at pick time, on the same field (ux-design.md), when the picked portfolio is known.
      const picked = portfolios.find((p) => p.id === values.portfolioId)
      const log = result.logCurrency
      if (picked?.currency && (log === 'USD' || log === 'THB')) serverErrors.portfolio = issueText({ kind: 'mismatch', name: picked.name, log, currency: picked.currency })
    }
    const named = result.code === 'negative_position' && result.portfolioId ? portfolioName(result.portfolioId) : undefined
    if (named) serverErrors.shares = t('errors.negativeIn', { portfolio: named, date: formatDay(result.date ?? '', lng) })
  }
  const errors: FieldErrors = { ...serverErrors, ...clientErrors }
  const issueMessage = issue ? issueText(issue) : null
  const portfolioMessage = issueMessage ?? errors.portfolio
  const unsetPortfolio = issue?.kind === 'unset' ? (portfolios.find((p) => p.id === issue.portfolioId) ?? null) : null
  const alert = result && !result.ok && !result.errors && result.code !== 'insufficient_cash' ? result.message : null
  const gone = result && !result.ok && result.gone === true

  const focusField = (field: TransactionField) => {
    if (field === 'portfolio') refs.current.portfolio?.focus()
    else if (field === 'type') formRef.current?.querySelector<HTMLElement>(`[data-field="${field}"] [role="radio"][aria-checked="true"], [data-field="${field}"] [role="radio"]`)?.focus()
    else refs.current[field]?.focus()
  }

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok) onSaved({ kind: result.intent === 'add-transaction' ? 'added' : 'updated', transaction: result.transaction })
    else if (result.code === 'insufficient_cash') focusField('shares')
    else if (result.errors?.length) {
      const first = firstInvalid(Object.fromEntries(result.errors.map((e) => [e.field, e.message])))
      if (first) focusField(first)
    }
  })

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }))
    if (key !== 'note') setCashCleared(result)
    setClientErrors(({ [key]: _gone, ...rest }) => rest)
  }

  const checked = checkValues(values, today)
  // The position and the "can't go below 0" rule are per portfolio: only the chosen one's trades count.
  const chosen = portfolioName(values.portfolioId)
  const scoped = values.portfolioId ? others.filter((e) => e.portfolioId === values.portfolioId) : others
  const preview = checked.ok && currency && !issue ? previewOf(scoped, checked.input, currency) : null
  const negativeText =
    preview?.kind === 'negative'
      ? chosen
        ? t('errors.negativeIn', { portfolio: chosen, date: formatDay(preview.negative.date, lng) })
        : t('errors.negative', { held: formatShares(preview.negative.held) ?? preview.negative.held, date: formatDay(preview.negative.date, lng) })
      : null

  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(values.date) ? values.date : null
  const pendingTrade = checked.ok ? { type: checked.input.type, date: checked.input.date, time: checked.input.time ?? null, shares: checked.input.shares, price: checked.input.price, fee: checked.input.fee ?? null } : null
  const cash = useTradeCash({
    cashRead,
    portfolios,
    portfolioId: values.portfolioId,
    original: original ? { id: original.id, portfolioId: original.portfolioId, currency: original.currency } : null,
    date: dateOk,
    pending: pendingTrade,
  })
  const shortFor = useShortText()
  const serverShort = result && !result.ok && result.code === 'insufficient_cash' && result.short && cashCleared !== result ? result : null
  const serverPortfolio = serverShort ? portfolios.find((p) => p.id === (serverShort.portfolioId ?? values.portfolioId)) : undefined
  const cashTarget: TradeCashProblem | null =
    cash.problem ?? (serverShort?.short && serverPortfolio ? { portfolioId: serverPortfolio.id, name: serverPortfolio.name, currency: serverShort.short.currency, date: serverShort.short.date, missing: serverShort.short.missing } : null)
  const clientCashText = cash.problem ? shortFor(cash.problem, dateOk, cash.items.length > 1) : null
  const cashMessage = clientCashText ?? (serverShort?.short ? shortText(serverShort.short) : null)

  const submit = () => {
    if (pending || sending.current) return
    if (!checked.ok) {
      setClientErrors(checked.errors)
      const first = firstInvalid(issue ? { ...checked.errors, portfolio: issueMessage ?? '' } : checked.errors)
      if (first) focusField(first)
      return
    }
    if (issue) {
      focusField('portfolio')
      return
    }
    if (negativeText) {
      setClientErrors({ shares: negativeText })
      focusField('shares')
      return
    }
    if (clientCashText) {
      focusField('shares')
      return
    }
    setClientErrors({})
    if (mode === 'edit' && original) {
      const body = patchBody(checked.input, original, values.portfolioId || original.portfolioId)
      if (Object.keys(body).length === 0) return onSaved({ kind: 'unchanged' })
      send('edit-transaction', body, original.id)
    } else send('add-transaction', createBody(checked.input, values.portfolioId))
  }

  const send = (intent: string, body: unknown, transactionId = '') => {
    sending.current = true
    void Promise.resolve(fetcher.submit({ intent, transactionId, payload: JSON.stringify(body) }, { method: 'post' })).catch(() => {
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

  const symbol = currency === 'THB' ? '฿' : currency === 'USD' ? '$' : null
  const noteCount = count(values.note.trim())
  const describe = (field: TransactionField, extra = '') =>
    [extra, errors[field] ? `tx-${field}-error` : '', cashMessage && (field === 'shares' || field === 'price') ? 'tx-cash-error' : ''].filter(Boolean).join(' ') || undefined

  return (
    <>
    <form ref={formRef} onSubmit={onSubmit} onKeyDown={onKeyDown} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>{t('dialog.heading', { label: mode === 'add' ? t('dialog.addTitle') : t('dialog.editTitle'), ticker: stock.ticker })}</DialogTitle>
        <DialogDescription className="sr-only">{t('dialog.description')}</DialogDescription>
      </DialogHeader>
      {alert ? (
        <Alert variant="destructive" role="alert">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-foreground">
            <span>{alert}</span>
            {gone ? (
              <Link to="/stocks" className="underline underline-offset-4">
                {t('dialog.backToStocks')}
              </Link>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      <FieldSet data-field="type" data-invalid={errors.type ? true : undefined}>
        <FieldLegend variant="label" id="tx-type-legend">
          {t('dialog.type')}
        </FieldLegend>
        <RadioGroup value={values.type} onValueChange={(v) => set('type', v)} aria-labelledby="tx-type-legend" disabled={pending} className="flex gap-4">
          {(['buy', 'sell'] as const).map((type) => (
            <Field key={type} orientation="horizontal" className="w-auto">
              <RadioGroupItem value={type} id={`tx-type-${type}`} autoFocus={mode === 'add' && values.type === type} />
              <FieldLabel htmlFor={`tx-type-${type}`} className="font-normal">
                {t(`types.${type}`)}
              </FieldLabel>
            </Field>
          ))}
        </RadioGroup>
        {errors.type ? <FieldError id="tx-type-error">{errors.type}</FieldError> : null}
      </FieldSet>

      <Field data-invalid={portfolioMessage ? true : undefined}>
        <FieldLabel htmlFor="tx-portfolio">{t('dialog.portfolio')}</FieldLabel>
        {/* keyed by language: Radix builds its hidden native <option> texts once, so a switch must rebuild them */}
        <Select
          key={languageKey}
          value={values.portfolioId || NEW_PORTFOLIO}
          onValueChange={(v) => set('portfolioId', v === NEW_PORTFOLIO ? '' : v)}
          disabled={pending || portfolios.length === 0}
        >
          <SelectTrigger
            id="tx-portfolio"
            ref={(el) => void (refs.current.portfolio = selectRef.current = el)}
            className="w-full"
            aria-invalid={portfolioMessage ? true : undefined}
            aria-describedby={[portfolios.length === 0 ? 'tx-portfolio-hint' : '', portfolioMessage ? 'tx-portfolio-error' : ''].filter(Boolean).join(' ') || undefined}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {portfolios.length === 0 ? (
              <SelectItem value={NEW_PORTFOLIO}>{t('dialog.portfolioNew')}</SelectItem>
            ) : (
              portfolios.map((p) => <PortfolioOption key={p.id} portfolio={p} />)
            )}
          </SelectContent>
        </Select>
        {portfolios.length === 0 ? <FieldDescription id="tx-portfolio-hint">{t('dialog.portfolioNewHint', { currency: stock.currency })}</FieldDescription> : null}
        {portfolioMessage ? <PortfolioProblem id="tx-portfolio-error" message={portfolioMessage} onSetCurrency={unsetPortfolio ? () => setSettingCurrency(unsetPortfolio) : undefined} /> : null}
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field data-invalid={errors.date ? true : undefined}>
          <FieldLabel htmlFor="tx-date">{t('dialog.date')}</FieldLabel>
          <DatePicker
            id="tx-date"
            triggerRef={(el) => void (refs.current.date = el)}
            max={today}
            value={values.date}
            disabled={pending}
            onChange={(v) => set('date', v)}
            aria-invalid={errors.date ? true : undefined}
            aria-describedby={describe('date')}
          />
          {errors.date ? <FieldError id="tx-date-error">{errors.date}</FieldError> : null}
        </Field>
        <Field data-invalid={errors.time ? true : undefined}>
          <FieldLabel htmlFor="tx-time">{t('dialog.time')}</FieldLabel>
          <Input
            id="tx-time"
            ref={(el) => void (refs.current.time = el)}
            type="time"
            step={60}
            value={values.time}
            disabled={pending}
            onChange={(e) => set('time', e.target.value)}
            className="appearance-none bg-background tabular-nums [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none"
            aria-invalid={errors.time ? true : undefined}
            aria-describedby={describe('time')}
          />
          {errors.time ? <FieldError id="tx-time-error">{errors.time}</FieldError> : null}
        </Field>
      </div>

      <Field data-invalid={errors.shares ? true : undefined}>
        <FieldLabel htmlFor="tx-shares">{t('dialog.shares')}</FieldLabel>
        <Input
          id="tx-shares"
          ref={(el) => void (refs.current.shares = el)}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          autoFocus={mode === 'edit'}
          value={values.shares}
          disabled={pending}
          onChange={(e) => set('shares', e.target.value)}
          className="tabular-nums"
          aria-invalid={errors.shares ? true : undefined}
          aria-describedby={describe('shares')}
        />
        {errors.shares ? <FieldError id="tx-shares-error">{errors.shares}</FieldError> : null}
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        {(['price', 'fee'] as const).map((key) => (
          <Field key={key} data-invalid={errors[key] ? true : undefined}>
            <FieldLabel htmlFor={`tx-${key}`}>{t(`dialog.${key}`)}</FieldLabel>
            <InputGroup>
              {symbol ? (
                <InputGroupAddon>
                  <span aria-hidden="true">{symbol}</span>
                </InputGroupAddon>
              ) : null}
              <InputGroupInput
                id={`tx-${key}`}
                ref={(el) => void (refs.current[key] = el)}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={values[key]}
                disabled={pending}
                onChange={(e) => set(key, e.target.value)}
                className="tabular-nums"
                aria-invalid={errors[key] ? true : undefined}
                aria-describedby={describe(key)}
              />
            </InputGroup>
            {errors[key] ? <FieldError id={`tx-${key}-error`}>{errors[key]}</FieldError> : null}
          </Field>
        ))}
      </div>

      <div className="space-y-2">
        <TradeCashLine cash={cash} date={dateOk} />
        {cashMessage ? (
          <FieldError id="tx-cash-error" role={undefined}>
            {cashMessage}
            {cashTarget ? (
              <Button type="button" variant="link" size="sm" className="ml-2 h-auto p-0" onClick={() => setCashDialog({ open: true, target: cashTarget, date: values.date })}>
                {tc('trade.add')}
              </Button>
            ) : null}
          </FieldError>
        ) : null}
      </div>

      <Field data-invalid={errors.note ? true : undefined}>
        <FieldLabel htmlFor="tx-note">{t('dialog.note')}</FieldLabel>
        <Textarea
          id="tx-note"
          ref={(el) => void (refs.current.note = el)}
          rows={3}
          value={values.note}
          disabled={pending}
          onChange={(e) => set('note', e.target.value)}
          aria-invalid={errors.note ? true : undefined}
          aria-describedby={describe('note', 'tx-note-count')}
        />
        <p id="tx-note-count" aria-live="off" className={cn('text-right text-xs tabular-nums text-muted-foreground', noteCount > TRANSACTION_NOTE_MAX && 'font-medium text-foreground')}>
          {noteCount.toLocaleString('en-US')} / {TRANSACTION_NOTE_MAX.toLocaleString('en-US')}
        </p>
        {errors.note ? <FieldError id="tx-note-error">{errors.note}</FieldError> : null}
      </Field>

      <div role="status" className={cn('rounded-md bg-muted p-3 text-sm', preview?.kind !== 'after' && 'sr-only')}>
        {preview?.kind === 'after'
          ? preview.position.soldOut || preview.position.shares === '0.0000'
            ? chosen
              ? t('preview.soldOutIn', { kind: t(`preview.kind_${checked.ok ? checked.input.type : 'buy'}`), portfolio: chosen })
              : t('preview.soldOut')
            : chosen
              ? t('preview.afterIn', {
                  kind: t(`preview.kind_${checked.ok ? checked.input.type : 'buy'}`),
                  portfolio: chosen,
                  shares: formatShares(preview.position.shares) ?? '',
                  average: formatExactMoney(preview.position.averageCost, currency ?? stock.currency) ?? '',
                })
              : t('preview.after', { shares: formatShares(preview.position.shares) ?? '', average: formatExactMoney(preview.position.averageCost, currency ?? stock.currency) ?? '' })
          : ''}
      </div>

      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('dialog.cancel')}
        </Button>
        <Button type="submit" aria-disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {mode === 'add' ? t('dialog.add') : t('dialog.save')}
        </Button>
      </DialogFooter>
    </form>
    {cashDialog.target ? (
      <CashEntryDialog
        open={cashDialog.open}
        onOpenChange={(open) => setCashDialog((d) => ({ ...d, open }))}
        portfolio={{ id: cashDialog.target.portfolioId, name: cashDialog.target.name, currency: portfolios.find((p) => p.id === cashDialog.target?.portfolioId)?.currency ?? cashDialog.target.currency }}
        read={cash.readOf(cashDialog.target.portfolioId)}
        preset={{ kind: 'deposit', currency: cashDialog.target.currency, amount: typedDecimal(cashDialog.target.missing), date: cashDialog.date }}
        onSaved={() => {
          const id = cashDialog.target?.portfolioId
          setCashDialog((d) => ({ ...d, open: false }))
          setCashCleared(result)
          if (id) cash.reload(id)
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          refs.current.shares?.focus()
        }}
      />
    ) : null}
    <SetCurrencyDialog portfolio={settingCurrency} onOpenChange={(open) => !open && setSettingCurrency(null)} returnFocusTo={selectRef} />
    </>
  )
}
