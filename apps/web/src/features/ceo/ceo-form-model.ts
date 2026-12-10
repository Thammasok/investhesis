import { CEO_STYLES, MESSAGES, ceoYearInput, type CeoYearInput } from '@investhesis/domain'
import { i18n } from '@/i18n/i18n'
import { validationText } from '@/i18n/messages'
import type { CeoField } from './ceo-actions'
import type { CeoYear } from './types'

export type FormValues = { year: string; ceoName: string; style: string; note: string }
export type FieldErrors = Partial<Record<CeoField, string>>

export const FIELD_ORDER: readonly CeoField[] = ['year', 'ceoName', 'style', 'note']

export const emptyValues = (year: number): FormValues => ({ year: String(year), ceoName: '', style: '', note: '' })

export const valuesOf = (entry: CeoYear): FormValues => ({
  year: String(entry.year),
  ceoName: entry.ceoName,
  style: entry.style,
  note: entry.note ?? '',
})

const label = (field: CeoField) => i18n.t(`ceo:fields.${field}`)
const problem = (field: CeoField, message: string) =>
  i18n.t('stocks:form.problem', { field: label(field), message: validationText(message, i18n.t) })

const isField = (key: unknown): key is CeoField => FIELD_ORDER.includes(key as CeoField)

export type Checked = { ok: true; input: CeoYearInput } | { ok: false; errors: FieldErrors }

/** Validates with the domain schema. The year box holds digits only, so an empty box is "no year". */
export function checkValues(values: FormValues, currentYear: number): Checked {
  const result = ceoYearInput({ currentYear }).safeParse({
    year: values.year === '' ? undefined : Number(values.year),
    ceoName: values.ceoName,
    style: values.style === '' ? undefined : values.style,
    note: values.note,
  })
  if (result.success) return { ok: true, input: result.data }
  const errors: FieldErrors = {}
  for (const issue of result.error.issues) {
    const key = issue.path[0]
    if (!isField(key) || errors[key]) continue
    errors[key] = problem(key, issue.message)
  }
  // A blank choice reads "is required", not the enum's "must be one of".
  if (errors.style && values.style === '') errors.style = problem('style', MESSAGES.required)
  if (errors.ceoName && values.ceoName.trim() === '') errors.ceoName = problem('ceoName', MESSAGES.required)
  return { ok: false, errors }
}

export const firstInvalid = (errors: FieldErrors): CeoField | undefined => FIELD_ORDER.find((f) => errors[f])

/** POST body: an empty note is left out. */
export function createBody(input: CeoYearInput): Record<string, string | number> {
  return {
    year: input.year,
    ceoName: input.ceoName,
    style: input.style,
    ...(input.note ? { note: input.note } : {}),
  }
}

/** PATCH body: only the fields that differ from the stored row; `null` clears the note. Empty = nothing to save. */
export function patchBody(input: CeoYearInput, entry: CeoYear): Record<string, string | number | null> {
  const note = input.note ?? null
  return {
    ...(input.year !== entry.year ? { year: input.year } : {}),
    ...(input.ceoName !== entry.ceoName ? { ceoName: input.ceoName } : {}),
    ...(input.style !== entry.style ? { style: input.style } : {}),
    ...(note !== entry.note ? { note } : {}),
  }
}

export { CEO_STYLES }
