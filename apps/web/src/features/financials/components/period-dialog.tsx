import { FINANCIAL_CURRENCIES, FREQUENCIES, STATEMENTS, type FinancialCurrency, type Frequency, type Statement } from '@investhesis/domain'
import { InfoIcon, Loader2Icon, SearchIcon, TriangleAlertIcon } from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useFetcher } from 'react-router'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { DatePicker } from '@/components/date-picker'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet, FieldTitle } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { i18n } from '@/i18n/i18n'
import { loose } from '@/i18n/loose-t'
import {
  checkValues,
  createBody,
  emptyErrors,
  emptyValues,
  filterRows,
  firstInvalid,
  hasTtm,
  itemRows,
  localToday,
  normalizedOf,
  patchBody,
  storedOf,
  storedValues,
  valuesOf,
  type FieldErrors,
  type FormValues,
  type ItemRow,
} from '../financials-form-model'
import type { PeriodActionResult } from '../financials-actions'
import type { FinancialPeriodHeader, FinancialsRead } from '../types'

export type PeriodSaved = { kind: 'added' | 'updated'; periodId: string } | { kind: 'unchanged' }

export type PeriodTarget = { period: FinancialPeriodHeader; statement: Statement; frequency: Frequency }

type PeriodDialogProps = {
  mode: 'add' | 'edit'
  data: FinancialsRead
  /** Add: the statement and frequency on screen. Edit: the period being edited. */
  initial: { statement: Statement; frequency: Frequency }
  target?: PeriodTarget | undefined
  defaultCurrency: FinancialCurrency
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: (saved: PeriodSaved) => void
  /** Focus goes here on close; the panel decides after a save, because the opener may be replaced. */
  onCloseAutoFocus: (event: Event) => void
}

/** Add or edit one period. The form mounts with the dialog, so every opening starts from the stored values. */
export function PeriodDialog({ open, onOpenChange, onCloseAutoFocus, ...rest }: PeriodDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90svh] flex-col gap-4 sm:max-w-xl" onCloseAutoFocus={onCloseAutoFocus}>
        <PeriodForm {...rest} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

type RowProps = { row: ItemRow; value: string; error: string | undefined; first: boolean; onChange: (key: string, value: string) => void; disabled: boolean }

const ItemInput = memo(function ItemInput({ row, value, error, first, onChange, disabled }: RowProps) {
  const style = { '--depth': row.depth } as React.CSSProperties
  const indent = 'ps-[calc(var(--depth)*0.75rem)]'
  if (row.header) {
    return (
      <p style={style} className={`${indent} pt-2 text-sm font-medium`}>
        {row.label}
      </p>
    )
  }
  const id = `fin-v-${row.key}`
  return (
    <Field data-invalid={error ? true : undefined} className="grid gap-1 sm:grid-cols-[1fr_11rem] sm:items-center sm:gap-3">
      <FieldLabel htmlFor={id} style={style} className={`${indent} font-normal`}>
        {row.label}
      </FieldLabel>
      <div className="space-y-1">
        <Input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          disabled={disabled}
          data-first-value={first ? '' : undefined}
          onChange={(event) => onChange(row.key, event.target.value)}
          className="text-right tabular-nums"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
      </div>
    </Field>
  )
})

function PeriodForm({
  mode,
  data,
  initial,
  target,
  defaultCurrency,
  onSaved,
  onCancel,
}: Omit<PeriodDialogProps, 'open' | 'onOpenChange' | 'onCloseAutoFocus'> & { onCancel: () => void }) {
  const { t } = useTranslation('financials')
  const lt = loose(t)
  const fetcher = useFetcher<PeriodActionResult>()
  const formRef = useRef<HTMLFormElement>(null)
  const periodRef = useRef<HTMLButtonElement>(null)
  const labelRef = useRef<HTMLInputElement>(null)
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const [today] = useState(() => localToday())
  const editing = mode === 'edit' && target !== undefined
  const [original] = useState(() => {
    if (!editing) return null
    const block = data.statements[target.statement][target.frequency]
    const index = block.periods.findIndex((p) => p.id === target.period.id)
    const values = index < 0 ? {} : storedValues(block, index)
    return { stored: storedOf(target.period, values), form: valuesOf(target.period, target.statement, target.frequency, values) }
  })
  const [form, setForm] = useState<FormValues>(() => original?.form ?? emptyValues(initial.statement, initial.frequency, defaultCurrency))
  const [query, setQuery] = useState('')
  // Add is two steps (the period, then the line items); Edit opens on the values and stays one page.
  const split = !editing
  const [step, setStep] = useState<'details' | 'values'>('details')
  const onDetails = !split || step === 'details'
  const onValues = !split || step === 'values'
  const [clientErrors, setClientErrors] = useState<FieldErrors>(emptyErrors)
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data

  const block = data.statements[form.statement][form.frequency]
  const exceptId = editing ? target.period.id : undefined
  const ttmTaken = hasTtm(block, exceptId)
  const ttm = form.ttm && !(ttmTaken && !editing)
  const starterLabel = useCallback((key: string, english: string) => (i18n_has(key) ? lt(`starter.${key}`) : english), [lt])
  const rows = useMemo(() => itemRows(data, form.statement, starterLabel), [data, form.statement, starterLabel])
  const shown = useMemo(() => filterRows(rows, query), [rows, query])
  const firstWithValue = editing ? rows.find((r) => !r.header && (original?.form.values[r.key] ?? '') !== '')?.key : undefined

  const serverErrors = useMemo<FieldErrors>(() => {
    const out = emptyErrors()
    if (!result || result.ok) return out
    if (result.taken) out.period = ttm ? t('dialog.ttmTakenError') : t('dialog.taken', { date: form.periodEnd })
    for (const e of result.errors ?? []) {
      if (e.path === 'periodEnd') out.period ??= e.message
      else if (e.path === 'fiscalLabel') out.fiscalLabel ??= e.message
      else if (e.path.startsWith('values.')) out.values[e.path.slice(7)] ??= t('dialog.valueFormat')
    }
    return out
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the typed period only words a `taken` answer
  }, [result, t])
  const errors: FieldErrors = { period: clientErrors.period ?? serverErrors.period, fiscalLabel: clientErrors.fiscalLabel ?? serverErrors.fiscalLabel, values: { ...serverErrors.values, ...clientErrors.values } }
  const alert = result && !result.ok && !result.errors && !result.taken ? result.message : null
  const gone = result && !result.ok && result.gone === true

  const focusFirst = useCallback(
    (found: FieldErrors) => {
      const first = firstInvalid(found, rows.map((r) => r.key))
      if (!first) return
      if (first.kind === 'period') periodRef.current?.focus()
      else if (first.kind === 'fiscalLabel') labelRef.current?.focus()
      else document.getElementById(`fin-v-${first.key}`)?.focus()
    },
    [rows],
  )

  // The first item with a value is where Edit starts.
  useEffect(() => {
    if (!firstWithValue) return
    const input = formRef.current?.querySelector<HTMLElement>('[data-first-value]')
    input?.focus()
    input?.scrollIntoView({ block: 'center' })
  }, [firstWithValue])

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok) onSaved({ kind: result.intent === 'add-period' ? 'added' : 'updated', periodId: result.period.id })
    else {
      // A failed submit clears the search so the field in error is on screen.
      setQuery('')
      const found = emptyErrors()
      if (result.taken) found.period = 'taken'
      for (const e of result.errors ?? []) {
        if (e.path === 'periodEnd') found.period = e.message
        else if (e.path === 'fiscalLabel') found.fiscalLabel = e.message
        else if (e.path.startsWith('values.')) found.values[e.path.slice(7)] = e.message
      }
      if (found.period || found.fiscalLabel) setStep('details')
      setTimeout(() => focusFirst(found), 0)
    }
  })

  // Step 2 starts at the find box; Back returns to the date.
  const stepped = useRef(false)
  useEffect(() => {
    if (!split) return
    if (step === 'values') document.getElementById('fin-find')?.focus()
    else if (stepped.current) periodRef.current?.focus()
    stepped.current = true
  }, [split, step])

  const setField = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    setClientErrors((e) => (key === 'periodEnd' || key === 'ttm' || key === 'frequency' || key === 'statement' ? { ...e, period: undefined } : key === 'fiscalLabel' ? { ...e, fiscalLabel: undefined } : e))
  }
  const setStatement = (statement: Statement) => {
    setForm((f) => ({ ...f, statement, values: {} }))
    setClientErrors(emptyErrors())
    setQuery('')
  }
  const setValue = useCallback((key: string, value: string) => {
    setForm((f) => ({ ...f, values: { ...f.values, [key]: value } }))
    setClientErrors((e) => {
      if (!(key in e.values)) return e
      const { [key]: _gone, ...rest } = e.values
      return { ...e, values: rest }
    })
  }, [])

  const send = (intent: string, body: unknown, periodId = '') => {
    sending.current = true
    void Promise.resolve(fetcher.submit({ intent, periodId, payload: JSON.stringify(body) }, { method: 'post' })).catch(() => {
      sending.current = false
    })
  }

  /** Step 1 -> 2: only the period and the label are checked here; the values are checked on Add. */
  const next = () => {
    const checked = checkValues({ ...form, ttm }, { today, block, ...(exceptId ? { exceptId } : {}) })
    const found = checked.ok ? emptyErrors() : { ...checked.errors, values: {} }
    if (found.period || found.fiscalLabel) {
      setClientErrors(found)
      setTimeout(() => focusFirst(found), 0)
      return
    }
    setClientErrors(emptyErrors())
    setStep('values')
  }

  const submit = () => {
    if (pending || sending.current) return
    if (split && step === 'details') return next()
    const current: FormValues = { ...form, ttm }
    // Only the items of the chosen statement are sent (typed values of another statement were cleared with the switch).
    const checked = checkValues(current, { today, block, ...(exceptId ? { exceptId } : {}) })
    if (!checked.ok) {
      setClientErrors(checked.errors)
      if (split && (checked.errors.period || checked.errors.fiscalLabel)) setStep('details')
      setQuery('')
      setTimeout(() => focusFirst(checked.errors), 0)
      return
    }
    setClientErrors(emptyErrors())
    if (editing && original) {
      const body = patchBody(normalizedOf(checked.input), original.stored)
      if (Object.keys(body).length === 0) {
        onSaved({ kind: 'unchanged' })
        return
      }
      send('edit-period', body, target.period.id)
    } else send('add-period', createBody(checked.input))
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

  const statementText = (s: Statement) => lt(`statements.${s}`)
  const frequencyText = (f: Frequency) => lt(`frequencies.${f}`)

  return (
    <form ref={formRef} onSubmit={onSubmit} onKeyDown={onKeyDown} noValidate className="flex min-h-0 flex-1 flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{mode === 'add' ? t('dialog.addTitle') : t('dialog.editTitle')}</DialogTitle>
        <DialogDescription className="sr-only">{t('dialog.description')}</DialogDescription>
      </DialogHeader>
      {alert ? (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertDescription>{alert}</AlertDescription>
        </Alert>
      ) : null}
      {gone ? (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>{result && !result.ok ? result.message : ''}</span>
            <Link to="/stocks" className="underline underline-offset-4">
              {t('dialog.backToStocks')}
            </Link>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="space-y-3" hidden={!onDetails}>
        {editing ? (
          <p className="text-sm">
            <span className="font-medium">{statementText(form.statement)}</span> · {frequencyText(form.frequency)}
          </p>
        ) : (
          <>
            <FieldSet>
              <FieldLegend variant="label">{t('dialog.statement')}</FieldLegend>
              <RadioGroup value={form.statement} onValueChange={(v) => setStatement(v as Statement)} disabled={pending} className="grid gap-2 sm:grid-cols-3">
                {STATEMENTS.map((s) => (
                  <FieldLabel key={s} htmlFor={`fin-statement-${s}`} className="font-normal">
                    <Field orientation="horizontal">
                      <FieldContent>
                        <FieldTitle>{statementText(s)}</FieldTitle>
                      </FieldContent>
                      <RadioGroupItem value={s} id={`fin-statement-${s}`} aria-label={statementText(s)} />
                    </Field>
                  </FieldLabel>
                ))}
              </RadioGroup>
            </FieldSet>
          </>
        )}

        {editing ? null : (
          <FieldSet>
            <FieldLegend variant="label">{t('dialog.frequency')}</FieldLegend>
            <RadioGroup value={form.frequency} onValueChange={(v) => setField('frequency', v as Frequency)} disabled={pending} className="flex flex-wrap gap-x-4 gap-y-2">
              {FREQUENCIES.map((f) => (
                <Field key={f} orientation="horizontal" className="w-auto">
                  <RadioGroupItem value={f} id={`fin-frequency-${f}`} />
                  <FieldLabel htmlFor={`fin-frequency-${f}`} className="font-normal">
                    {frequencyText(f)}
                  </FieldLabel>
                </Field>
              ))}
            </RadioGroup>
          </FieldSet>
        )}

        <FieldSet data-invalid={errors.period ? true : undefined}>
          <FieldLegend variant="label">{t('dialog.period')}</FieldLegend>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {editing && target.period.ttm ? (
              <p className="text-sm">{t('dialog.ttm')}</p>
            ) : (
              <>
                {editing ? null : (
                  <RadioGroup
                    value={ttm ? 'ttm' : 'ending'}
                    onValueChange={(v) => setField('ttm', v === 'ttm')}
                    disabled={pending}
                    aria-label={t('dialog.period')}
                    className="flex flex-wrap gap-x-4 gap-y-2"
                  >
                    <Field orientation="horizontal" className="w-auto">
                      <RadioGroupItem value="ending" id="fin-period-ending" autoFocus />
                      <FieldLabel htmlFor="fin-period-ending" className="font-normal">
                        {t('dialog.ending')}
                      </FieldLabel>
                    </Field>
                    <Field orientation="horizontal" className="w-auto">
                      <RadioGroupItem value="ttm" id="fin-period-ttm" disabled={ttmTaken} aria-describedby={ttmTaken ? 'fin-ttm-taken' : undefined} />
                      <FieldLabel htmlFor="fin-period-ttm" className="font-normal">
                        {t('dialog.ttm')}
                      </FieldLabel>
                    </Field>
                  </RadioGroup>
                )}
                <div className="w-52">
                  <DatePicker
                    id="fin-period-date"
                    triggerRef={periodRef}
                    aria-label={t('dialog.date')}
                    captionLayout="dropdown"
                    max={today}
                    value={form.periodEnd}
                    disabled={pending || ttm}
                    onChange={(value) => setField('periodEnd', value)}
                    aria-invalid={errors.period ? true : undefined}
                    aria-describedby={errors.period ? 'fin-period-error' : undefined}
                  />
                </div>
              </>
            )}
          </div>
          {!editing && ttmTaken ? (
            <FieldDescription id="fin-ttm-taken">{t('dialog.ttmTaken')}</FieldDescription>
          ) : null}
          {errors.period ? <FieldError id="fin-period-error">{errors.period}</FieldError> : null}
        </FieldSet>

        <Field className="w-36">
          <FieldLabel htmlFor="fin-currency">{t('dialog.currency')}</FieldLabel>
          <Select value={form.currency} onValueChange={(v) => setField('currency', v as FinancialCurrency)} disabled={pending}>
            <SelectTrigger id="fin-currency" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FINANCIAL_CURRENCIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field data-invalid={errors.fiscalLabel ? true : undefined}>
          <FieldLabel htmlFor="fin-label">{t('dialog.fiscalLabel')}</FieldLabel>
          <Input
            id="fin-label"
            ref={labelRef}
            value={form.fiscalLabel}
            maxLength={20}
            disabled={pending}
            onChange={(event) => setField('fiscalLabel', event.target.value)}
            className="w-full"
            aria-invalid={errors.fiscalLabel ? true : undefined}
            aria-describedby={errors.fiscalLabel ? 'fin-label-error' : undefined}
          />
          {errors.fiscalLabel ? <FieldError id="fin-label-error">{errors.fiscalLabel}</FieldError> : null}
        </Field>
      </div>

      {split && step === 'values' ? (
        <Alert role="status">
          <InfoIcon aria-hidden="true" />
          <AlertTitle>
            {statementText(form.statement)} · {frequencyText(form.frequency)}
          </AlertTitle>
          <AlertDescription>
            {ttm ? t('dialog.ttm') : form.periodEnd} · {form.currency}
          </AlertDescription>
        </Alert>
      ) : null}
      <FieldDescription hidden={!onValues}>{t('dialog.fullUnits')}</FieldDescription>
      <InputGroup hidden={!onValues}>
        <InputGroupAddon>
          <SearchIcon aria-hidden="true" />
        </InputGroupAddon>
        <InputGroupInput id="fin-find" type="search" aria-label={t('dialog.find')} placeholder={t('dialog.find')} value={query} onChange={(event) => setQuery(event.target.value)} />
      </InputGroup>
      <div role="group" hidden={!onValues} aria-label={t('dialog.items')} className="min-h-40 flex-1 space-y-2 overflow-y-auto border-y py-2 pe-1">
        {shown.length === 0 ? (
          <p role="status" className="py-4 text-center text-sm text-muted-foreground">
            {t('dialog.noMatch')}
          </p>
        ) : (
          shown.map((row) => <ItemInput key={row.key} row={row} value={form.values[row.key] ?? ''} error={errors.values[row.key]} first={row.key === firstWithValue} onChange={setValue} disabled={pending} />)
        )}
      </div>

      <DialogFooter className="gap-2">
        {split && step === 'values' ? (
          <Button type="button" variant="outline" aria-disabled={pending} onClick={() => setStep('details')}>
            {t('import.actions.back')}
          </Button>
        ) : null}
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('dialog.cancel')}
        </Button>
        <Button type="submit" aria-disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {split && step === 'details' ? t('dialog.next') : mode === 'add' ? t('dialog.add') : t('dialog.save')}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** Whether the catalogue names a starter item (the Thai names live there under the same keys). */
const i18n_has = (key: string) => i18n.exists(`financials:starter.${key}`)
