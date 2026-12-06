import {
  MESSAGES,
  TRANSACTION_TYPES,
  firstNegative,
  orderTransactions,
  parseDecimal,
  positionOf,
  transactionInput,
  type SharePosition,
  type Transaction,
  type TransactionCurrency,
  type TransactionInput,
} from '@investhesis/domain'
import { i18n } from '@/i18n/i18n'
import { validationText } from '@/i18n/messages'
import { decimalForInput } from '@/lib/number-format'

export type TransactionField = 'type' | 'date' | 'time' | 'shares' | 'price' | 'fee' | 'currency' | 'note'
export const FIELD_ORDER: readonly TransactionField[] = ['type', 'date', 'time', 'shares', 'price', 'fee', 'currency', 'note']

export type FormValues = {
  type: string
  date: string
  time: string
  shares: string
  price: string
  fee: string
  currency: TransactionCurrency
  note: string
}
export type FieldErrors = Partial<Record<TransactionField, string>>

/** The browser's calendar day as `YYYY-MM-DD`; the API only refuses dates after UTC+14, so this is the strict bound. */
export function localToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export const emptyValues = (today: string, currency: TransactionCurrency): FormValues => ({
  type: 'buy',
  date: today,
  time: '',
  shares: '',
  price: '',
  fee: '',
  currency,
  note: '',
})

export const valuesOf = (entry: Transaction): FormValues => ({
  type: entry.type,
  date: entry.date,
  time: entry.time ?? '',
  shares: decimalForInput(entry.shares),
  price: decimalForInput(entry.price),
  fee: decimalForInput(entry.fee),
  currency: entry.currency,
  note: entry.note ?? '',
})

const label = (field: TransactionField) => i18n.t(`shares:fields.${field}`)
const problem = (field: TransactionField, message: string) =>
  i18n.t('stocks:form.problem', { field: label(field), message: validationText(message, i18n.t) })
const isField = (key: unknown): key is TransactionField => FIELD_ORDER.includes(key as TransactionField)

export type Checked = { ok: true; input: TransactionInput } | { ok: false; errors: FieldErrors }

/** Validates with the domain schema; spaces around the numbers are dropped first (the domain does not trim them). */
export function checkValues(values: FormValues, today: string): Checked {
  const result = transactionInput({ today }).safeParse({
    type: values.type === '' ? undefined : values.type,
    date: values.date,
    time: values.time.trim() || null,
    shares: values.shares.trim(),
    price: values.price.trim(),
    fee: values.fee.trim() || null,
    currency: values.currency,
    note: values.note,
  })
  if (result.success) return { ok: true, input: result.data }
  const errors: FieldErrors = {}
  for (const issue of result.error.issues) {
    const key = issue.path[0]
    if (!isField(key) || errors[key]) continue
    errors[key] = key === 'date' && issue.message === MESSAGES.thesisDateFuture ? i18n.t('shares:errors.dateFuture') : problem(key, issue.message)
  }
  for (const key of ['shares', 'price', 'date'] as const) {
    if (errors[key] && values[key].trim() === '') errors[key] = problem(key, MESSAGES.required)
  }
  return { ok: false, errors }
}

export const firstInvalid = (errors: FieldErrors): TransactionField | undefined => FIELD_ORDER.find((f) => errors[f])

type Entry = Pick<Transaction, 'type' | 'date' | 'time' | 'shares' | 'price' | 'fee' | 'currency' | 'seq'>

/** The draft as a log entry, to be added to the saved log for the preview and the negative check. */
export function draftEntry(input: TransactionInput, currency: TransactionCurrency, seq: number): Entry {
  return {
    type: input.type,
    date: input.date,
    time: input.time ?? null,
    shares: input.shares,
    price: input.price,
    fee: input.fee ?? null,
    currency,
    seq,
  }
}

export type Negative = { date: string; held: string }

/** The first day the total goes below zero and the shares held just before the entry that does it, or null. */
export function negativeOf(log: readonly Entry[]): Negative | null {
  if (firstNegative(log) === null) return null
  const ordered = orderTransactions(log)
  for (let i = 1; i <= ordered.length; i++) {
    const date = firstNegative(ordered.slice(0, i))
    if (date !== null) return { date, held: positionOf(ordered.slice(0, i - 1)).shares }
  }
  return null
}

export type Preview = { kind: 'after'; position: SharePosition } | { kind: 'negative'; negative: Negative }

/** What the log looks like with the draft in it; `null` while the draft is invalid. */
export function previewOf(others: readonly Entry[], input: TransactionInput, currency: TransactionCurrency): Preview {
  const seq = others.reduce((m, e) => Math.max(m, e.seq), 0) + 1
  const full = [...others, draftEntry(input, currency, seq)]
  const negative = negativeOf(full)
  return negative ? { kind: 'negative', negative } : { kind: 'after', position: positionOf(full) }
}

/** POST body: decimal strings only; optional values that are not set are left out. */
export function createBody(input: TransactionInput, currency: TransactionCurrency): Record<string, string> {
  return {
    type: input.type,
    date: input.date,
    shares: input.shares,
    price: input.price,
    currency,
    ...(input.time ? { time: input.time } : {}),
    ...(input.fee ? { fee: input.fee } : {}),
    ...(input.note ? { note: input.note } : {}),
  }
}

const sameDecimal = (a: string | null, b: string | null) => (a === null || b === null ? a === b : parseDecimal(a, 4) === parseDecimal(b, 4))

/** PATCH body: only the changed fields; `null` clears time, fee or note. Empty = nothing to save. */
export function patchBody(input: TransactionInput, entry: Transaction, currency: TransactionCurrency): Record<string, string | null> {
  const time = input.time ?? null
  const fee = input.fee ?? null
  const note = input.note ?? null
  return {
    ...(input.type !== entry.type ? { type: input.type } : {}),
    ...(input.date !== entry.date ? { date: input.date } : {}),
    ...(time !== entry.time ? { time } : {}),
    ...(!sameDecimal(input.shares, entry.shares) ? { shares: input.shares } : {}),
    ...(!sameDecimal(input.price, entry.price) ? { price: input.price } : {}),
    ...(!sameDecimal(fee, entry.fee) ? { fee } : {}),
    ...(currency !== entry.currency ? { currency } : {}),
    ...(note !== entry.note ? { note } : {}),
  }
}

export { TRANSACTION_TYPES }
