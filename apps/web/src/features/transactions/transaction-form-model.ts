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

export type TransactionField = 'type' | 'portfolio' | 'date' | 'time' | 'shares' | 'price' | 'fee' | 'note'
export const FIELD_ORDER: readonly TransactionField[] = ['type', 'portfolio', 'date', 'time', 'shares', 'price', 'fee', 'note']

export type FormValues = {
  type: string
  /** A portfolio id; `''` is "Main (new)" (none exists yet). */
  portfolioId: string
  date: string
  time: string
  shares: string
  price: string
  fee: string
  note: string
}
export type FieldErrors = Partial<Record<TransactionField, string>>

/** The browser's calendar day as `YYYY-MM-DD`; the API only refuses dates after UTC+14, so this is the strict bound. */
export function localToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export const emptyValues = (today: string, portfolioId = ''): FormValues => ({
  type: 'buy',
  portfolioId,
  date: today,
  time: '',
  shares: '',
  price: '',
  fee: '',
  note: '',
})

export const valuesOf = (entry: Transaction): FormValues => ({
  type: entry.type,
  portfolioId: entry.portfolioId,
  date: entry.date,
  time: entry.time ?? '',
  shares: decimalForInput(entry.shares),
  price: decimalForInput(entry.price),
  fee: decimalForInput(entry.fee),
  note: entry.note ?? '',
})

const label = (field: TransactionField) => i18n.t(`shares:fields.${field}`)
const problem = (field: TransactionField, message: string) =>
  i18n.t('stocks:form.problem', { field: label(field), message: validationText(message, i18n.t) })
const isField = (key: unknown): key is TransactionField => FIELD_ORDER.includes(key as TransactionField)

export type Checked = { ok: true; input: TransactionInput } | { ok: false; errors: FieldErrors }

/** What the domain schema is asked to check; spaces around the numbers are dropped first (the domain does not trim them). */
function candidate(values: FormValues) {
  return {
    type: values.type === '' ? undefined : values.type,
    date: values.date,
    time: values.time.trim() || null,
    shares: values.shares.trim(),
    price: values.price.trim(),
    fee: values.fee.trim() || null,
    note: values.note,
  }
}

/** The domain's own rule messages per field (English, as raised), for a form that words them at render. */
export function checkRaw(values: FormValues, today: string): { ok: true; input: TransactionInput } | { ok: false; errors: FieldErrors } {
  const result = transactionInput({ today }).safeParse(candidate(values))
  if (result.success) return { ok: true, input: result.data }
  const errors: FieldErrors = {}
  for (const issue of result.error.issues) {
    const key = issue.path[0]
    if (isField(key) && !errors[key]) errors[key] = issue.message
  }
  for (const key of ['shares', 'price', 'date'] as const) {
    if (errors[key] && values[key].trim() === '') errors[key] = MESSAGES.required
  }
  return { ok: false, errors }
}

/** Validates with the domain schema and words the problems for this dialog. */
export function checkValues(values: FormValues, today: string): Checked {
  const raw = checkRaw(values, today)
  if (raw.ok) return raw
  const errors: FieldErrors = {}
  for (const [key, message] of Object.entries(raw.errors) as [TransactionField, string][]) {
    errors[key] = key === 'date' && message === MESSAGES.thesisDateFuture ? i18n.t('shares:errors.dateFuture') : problem(key, message)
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

/** POST body: decimal strings only, never a currency (the API takes it from the portfolio); optional values that are not set are left out. */
export function createBody(input: TransactionInput, portfolioId = ''): Record<string, string> {
  return {
    type: input.type,
    ...(portfolioId ? { portfolioId } : {}),
    date: input.date,
    shares: input.shares,
    price: input.price,
    ...(input.time ? { time: input.time } : {}),
    ...(input.fee ? { fee: input.fee } : {}),
    ...(input.note ? { note: input.note } : {}),
  }
}

const sameDecimal = (a: string | null, b: string | null) => (a === null || b === null ? a === b : parseDecimal(a, 4) === parseDecimal(b, 4))

/** PATCH body: only the changed fields; `null` clears time, fee or note. Empty = nothing to save. */
export function patchBody(input: TransactionInput, entry: Transaction, portfolioId = entry.portfolioId): Record<string, string | null> {
  const time = input.time ?? null
  const fee = input.fee ?? null
  const note = input.note ?? null
  return {
    ...(input.type !== entry.type ? { type: input.type } : {}),
    ...(portfolioId !== entry.portfolioId ? { portfolioId } : {}),
    ...(input.date !== entry.date ? { date: input.date } : {}),
    ...(time !== entry.time ? { time } : {}),
    ...(!sameDecimal(input.shares, entry.shares) ? { shares: input.shares } : {}),
    ...(!sameDecimal(input.price, entry.price) ? { price: input.price } : {}),
    ...(!sameDecimal(fee, entry.fee) ? { fee } : {}),
    ...(note !== entry.note ? { note } : {}),
  }
}

export { TRANSACTION_TYPES }

type Choice = { id: string; name: string; currency?: TransactionCurrency | null }

/**
 * The currency a new trade will be in: the portfolio's, or the stock's own while there are no portfolios (Main is then
 * created with it). `null` = the picked portfolio has no currency yet.
 */
export function pickedCurrency(portfolios: readonly Choice[], portfolioId: string, stockCurrency: TransactionCurrency): TransactionCurrency | null {
  if (portfolios.length === 0) return stockCurrency
  return portfolios.find((p) => p.id === portfolioId)?.currency ?? null
}

/** The portfolio problem of an add: the picked portfolio has no currency, or its currency is not the one the log already has. */
export type PortfolioIssue = { kind: 'unset'; portfolioId: string; name: string } | { kind: 'mismatch'; name: string; log: TransactionCurrency; currency: TransactionCurrency }

export function portfolioIssue(portfolios: readonly Choice[], portfolioId: string, logCurrency: TransactionCurrency | null): PortfolioIssue | null {
  const picked = portfolios.find((p) => p.id === portfolioId)
  if (!picked) return null
  const currency = picked.currency ?? null
  if (currency === null) return { kind: 'unset', portfolioId: picked.id, name: picked.name }
  if (logCurrency && logCurrency !== currency) return { kind: 'mismatch', name: picked.name, log: logCurrency, currency }
  return null
}
