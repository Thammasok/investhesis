import { Loader2Icon, TriangleAlertIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useFetcher } from 'react-router'
import { CEO_NAME_MAX, CEO_NOTE_MAX, CEO_STYLES } from '@investhesis/domain'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useLensLabels } from '@/i18n/labels'
import { cn } from '@/lib/utils'
import type { CeoActionResult, CeoField } from '../ceo-actions'
import {
  checkValues,
  createBody,
  emptyValues,
  firstInvalid,
  patchBody,
  valuesOf,
  type FieldErrors,
  type FormValues,
} from '../ceo-form-model'
import { defaultYear, localYear } from '../format'
import type { CeoYear } from '../types'

export type CeoSaved = { kind: 'added' | 'updated'; entry: CeoYear } | { kind: 'unchanged' }

type CeoDialogProps = {
  mode: 'add' | 'edit'
  stock: { ticker: string }
  /** The row being edited. */
  entry?: CeoYear | undefined
  /** The rows on screen: a year one of them holds is refused before anything is sent. */
  entries: readonly CeoYear[]
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called once per successful save, or with `unchanged` when an edit changed nothing (no request is sent). */
  onSaved: (saved: CeoSaved) => void
  /** Focus goes here on close; the panel decides after a save, because the opener may be replaced. */
  onCloseAutoFocus: (event: Event) => void
}

/** Add or edit one year. The form mounts with the dialog, so every opening starts from the stored values. */
export function CeoDialog({ mode, stock, entry, entries, open, onOpenChange, onSaved, onCloseAutoFocus }: CeoDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-md" onCloseAutoFocus={onCloseAutoFocus}>
        <CeoForm mode={mode} stock={stock} entry={entry} entries={entries} onSaved={onSaved} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

const count = (s: string) => [...s].length

function Counter({ id, value, max }: { id: string; value: string; max: number }) {
  const n = count(value)
  return (
    <p id={id} aria-live="off" className={cn('text-right text-xs tabular-nums text-muted-foreground', n > max && 'font-medium text-foreground')}>
      {n.toLocaleString('en-US')} / {max.toLocaleString('en-US')}
    </p>
  )
}

function CeoForm({
  mode,
  stock,
  entry,
  entries,
  onSaved,
  onCancel,
}: Pick<CeoDialogProps, 'mode' | 'stock' | 'entry' | 'entries' | 'onSaved'> & { onCancel: () => void }) {
  const { t, i18n } = useTranslation('ceo')
  const labels = useLensLabels()
  const fetcher = useFetcher<CeoActionResult>()
  const formRef = useRef<HTMLFormElement>(null)
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const yearRef = useRef<HTMLInputElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const styleRef = useRef<HTMLButtonElement>(null)
  const noteRef = useRef<HTMLTextAreaElement>(null)
  // Fixed while the dialog is open, so the year limit does not move at midnight under the investor's hands.
  const [currentYear] = useState(() => localYear())
  const [original] = useState(entry)
  const [values, setValues] = useState<FormValues>(() =>
    original ? valuesOf(original) : emptyValues(defaultYear(entries.map((e) => e.year), currentYear)),
  )
  // The values of the last refused submit and the fields edited since: the messages are worded again on each
  // render (and on a language switch) from these, so an open dialog follows the language.
  const [attempt, setAttempt] = useState<{ values: FormValues; fixed: readonly CeoField[] } | null>(null)
  const clientErrors = useMemo<FieldErrors>(() => {
    if (!attempt) return {}
    const checked = checkValues(attempt.values, currentYear)
    return checked.ok ? {} : Object.fromEntries(Object.entries(checked.errors).filter(([field]) => !attempt.fixed.includes(field as CeoField)))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the language is read through `i18n.t` inside `checkValues`
  }, [attempt, currentYear, i18n.language])
  const sentYear = useRef('')
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data

  const takenText = (year: string, row: CeoYear | undefined) =>
    row ? t('dialog.yearTaken', { year, name: row.ceoName }) : t('dialog.yearTakenGeneric', { year })
  // A year another row holds, known from the rows on screen: shown as soon as it is typed.
  const takenBy = values.year === '' ? undefined : entries.find((e) => e.year === Number(values.year) && e.id !== original?.id)
  const serverErrors: FieldErrors = {}
  if (result && !result.ok) {
    for (const e of result.errors ?? []) serverErrors[e.field] ??= e.message
    // A 409 for a year the list did not show: kept only while the box still holds the year that was sent.
    if (result.existingId !== undefined && sentYear.current === values.year) {
      serverErrors.year = takenText(values.year, entries.find((e) => e.id === result.existingId))
    }
  }
  const errors: FieldErrors = { ...serverErrors, ...(takenBy ? { year: takenText(values.year, takenBy) } : {}), ...clientErrors }
  const alert = result && !result.ok && !result.errors && result.existingId === undefined ? result.message : null
  const gone = result && !result.ok && result.gone === true

  function focusField(field: CeoField) {
    if (field === 'year') yearRef.current?.focus()
    else if (field === 'ceoName') nameRef.current?.focus()
    else if (field === 'style') styleRef.current?.focus()
    else noteRef.current?.focus()
  }

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok) onSaved({ kind: result.intent === 'add-ceo-year' ? 'added' : 'updated', entry: result.entry })
    else if (result.errors?.length) {
      const first = firstInvalid(Object.fromEntries(result.errors.map((e) => [e.field, e.message])))
      if (first) focusField(first)
    } else if (result.existingId !== undefined) focusField('year')
  })

  const set = (key: keyof FormValues, value: string) => {
    setValues((v) => ({ ...v, [key]: value }))
    setAttempt((a) => (a ? { ...a, fixed: [...a.fixed, key as CeoField] } : a))
  }

  const submit = () => {
    if (pending || sending.current) return
    const checked = checkValues(values, currentYear)
    if (!checked.ok || takenBy) {
      setAttempt({ values, fixed: [] })
      const first = firstInvalid({ ...(checked.ok ? {} : checked.errors), ...(takenBy ? { year: 'taken' } : {}) })
      if (first) focusField(first)
      return
    }
    setAttempt(null)
    if (mode === 'edit' && original) {
      const body = patchBody(checked.input, original)
      if (Object.keys(body).length === 0) {
        onSaved({ kind: 'unchanged' })
        return
      }
      send('edit-ceo-year', body, original.id)
    } else send('add-ceo-year', createBody(checked.input))
  }

  const send = (intent: string, body: unknown, ceoYearId = '') => {
    sending.current = true
    sentYear.current = values.year
    void Promise.resolve(fetcher.submit({ intent, ceoYearId, payload: JSON.stringify(body) }, { method: 'post' })).catch(() => {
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

  const label = mode === 'add' ? t('dialog.addTitle') : t('dialog.editTitle')

  return (
    <form ref={formRef} onSubmit={onSubmit} onKeyDown={onKeyDown} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>{t('dialog.heading', { label, ticker: stock.ticker })}</DialogTitle>
        <DialogDescription className="sr-only">{t('dialog.description')}</DialogDescription>
      </DialogHeader>
      {alert ? (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>{alert}</span>
            {gone ? (
              <Link to="/stocks" className="underline underline-offset-4">
                {t('dialog.backToStocks')}
              </Link>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      <Field data-invalid={errors.year ? true : undefined}>
        <FieldLabel htmlFor="ceo-year">{t('fields.year')}</FieldLabel>
        <Input
          id="ceo-year"
          ref={yearRef}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={values.year}
          disabled={pending}
          autoFocus={mode === 'add'}
          onChange={(e) => set('year', e.target.value.replace(/\D/g, ''))}
          className="w-28 tabular-nums"
          aria-invalid={errors.year ? true : undefined}
          aria-describedby={errors.year ? 'ceo-year-error' : undefined}
        />
        {errors.year ? <FieldError id="ceo-year-error">{errors.year}</FieldError> : null}
      </Field>

      <Field data-invalid={errors.ceoName ? true : undefined}>
        <FieldLabel htmlFor="ceo-name">{t('fields.ceoName')}</FieldLabel>
        <Input
          id="ceo-name"
          ref={nameRef}
          type="text"
          autoComplete="off"
          value={values.ceoName}
          disabled={pending}
          autoFocus={mode === 'edit'}
          onChange={(e) => set('ceoName', e.target.value)}
          aria-invalid={errors.ceoName ? true : undefined}
          aria-describedby={`ceo-name-count${errors.ceoName ? ' ceo-name-error' : ''}`}
        />
        <Counter id="ceo-name-count" value={values.ceoName.trim()} max={CEO_NAME_MAX} />
        {errors.ceoName ? <FieldError id="ceo-name-error">{errors.ceoName}</FieldError> : null}
      </Field>

      <Field data-invalid={errors.style ? true : undefined}>
        <FieldLabel htmlFor="ceo-style">{t('fields.style')}</FieldLabel>
        <Select value={values.style} onValueChange={(next) => set('style', next)} disabled={pending}>
          <SelectTrigger
            id="ceo-style"
            ref={styleRef}
            className="w-full"
            aria-invalid={errors.style ? true : undefined}
            aria-describedby={errors.style ? 'ceo-style-error' : undefined}
          >
            <SelectValue placeholder={t('dialog.stylePlaceholder')} />
          </SelectTrigger>
          <SelectContent>
            {CEO_STYLES.map((style) => (
              <SelectItem key={style} value={style}>
                {labels.lensValue('ceoStyle', style)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors.style ? <FieldError id="ceo-style-error">{errors.style}</FieldError> : null}
      </Field>

      <Field data-invalid={errors.note ? true : undefined}>
        <FieldLabel htmlFor="ceo-note">{t('dialog.note')}</FieldLabel>
        <Textarea
          id="ceo-note"
          ref={noteRef}
          value={values.note}
          disabled={pending}
          onChange={(e) => set('note', e.target.value)}
          className="min-h-24"
          aria-invalid={errors.note ? true : undefined}
          aria-describedby={`ceo-note-count${errors.note ? ' ceo-note-error' : ''}`}
        />
        <Counter id="ceo-note-count" value={values.note.trim()} max={CEO_NOTE_MAX} />
        {errors.note ? <FieldError id="ceo-note-error">{errors.note}</FieldError> : null}
      </Field>

      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('dialog.cancel')}
        </Button>
        <Button type="submit" aria-disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {mode === 'add' ? t('dialog.addYear') : t('dialog.save')}
        </Button>
      </DialogFooter>
    </form>
  )
}
