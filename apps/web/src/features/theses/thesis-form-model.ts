import { MESSAGES, THESIS_TYPES, parseDecimal, thesisInput, type ThesisInput } from '@investhesis/domain'
import { i18n } from '@/i18n/i18n'
import { validationText } from '@/i18n/messages'
import { decimalForInput } from '@/lib/number-format'
import type { ThesisField } from './thesis-actions'
import type { Thesis } from './types'

export type FormValues = {
  type: string
  date: string
  note: string
  targetPrice: string
  invalidation: string
}
export type FieldErrors = Partial<Record<ThesisField, string>>

export const FIELD_ORDER: readonly ThesisField[] = ['type', 'date', 'note', 'targetPrice', 'invalidation']

/** The browser's calendar day as `YYYY-MM-DD`. The API only refuses dates after UTC+14, so this is the strict bound. */
export function localToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export const emptyValues = (today: string): FormValues => ({ type: '', date: today, note: '', targetPrice: '', invalidation: '' })

export const valuesOf = (entry: Thesis): FormValues => ({
  type: entry.type,
  date: entry.date,
  note: entry.note,
  targetPrice: decimalForInput(entry.targetPrice),
  invalidation: entry.invalidation ?? '',
})

const label = (field: ThesisField) => i18n.t(`theses:fields.${field}`)
const problem = (field: ThesisField, message: string) =>
  i18n.t('stocks:form.problem', { field: label(field), message: validationText(message, i18n.t) })

const isField = (key: unknown): key is ThesisField => FIELD_ORDER.includes(key as ThesisField)

export type Checked = { ok: true; input: ThesisInput } | { ok: false; errors: FieldErrors }

/** Validates with the domain schema. Whitespace around the target price is dropped first (the domain does not trim it). */
export function checkValues(values: FormValues, today: string): Checked {
  const result = thesisInput({ today }).safeParse({
    type: values.type === '' ? undefined : values.type,
    date: values.date,
    note: values.note,
    targetPrice: values.targetPrice.trim() || null,
    invalidation: values.invalidation,
  })
  if (result.success) return { ok: true, input: result.data }
  const errors: FieldErrors = {}
  for (const issue of result.error.issues) {
    const key = issue.path[0]
    if (!isField(key) || errors[key]) continue
    errors[key] =
      key === 'date' && issue.message === MESSAGES.thesisDateFuture
        ? i18n.t('theses:dialog.dateFuture')
        : problem(key, issue.message)
  }
  // A blank choice reads "is required", not the enum's "must be one of".
  if (errors.type && values.type === '') errors.type = problem('type', MESSAGES.required)
  if (errors.date && values.date === '') errors.date = problem('date', MESSAGES.required)
  return { ok: false, errors }
}

export const firstInvalid = (errors: FieldErrors): ThesisField | undefined => FIELD_ORDER.find((f) => errors[f])

/** POST body: optional values that are not set are left out. */
export function createBody(input: ThesisInput): Record<string, string> {
  return {
    type: input.type,
    date: input.date,
    note: input.note,
    ...(input.targetPrice ? { targetPrice: input.targetPrice } : {}),
    ...(input.invalidation ? { invalidation: input.invalidation } : {}),
  }
}

const sameDecimal = (a: string | null, b: string | null) =>
  a === null || b === null ? a === b : parseDecimal(a, 4) === parseDecimal(b, 4)

/** PATCH body: only the fields that differ from the stored entry; `null` clears an optional one. Empty = nothing to save. */
export function patchBody(input: ThesisInput, entry: Thesis): Record<string, string | null> {
  const target = input.targetPrice ?? null
  const invalidation = input.invalidation ?? null
  return {
    ...(input.type !== entry.type ? { type: input.type } : {}),
    ...(input.date !== entry.date ? { date: input.date } : {}),
    ...(input.note !== entry.note ? { note: input.note } : {}),
    ...(!sameDecimal(target, entry.targetPrice) ? { targetPrice: target } : {}),
    ...(invalidation !== entry.invalidation ? { invalidation } : {}),
  }
}

export { THESIS_TYPES }
