import { CashEntryInput, CashPatch, parseDecimal, type CashCurrency, type CashKind } from '@investhesis/domain'
import { i18n } from '@/i18n/i18n'
import { validationText } from '@/i18n/messages'
import { decimalForInput } from '@/lib/number-format'
import { typedDecimal, type Candidate } from './cash-model'
import type { CashRow } from './cash-types'

/** The kinds a client adds; `opening` only ever appears as an entry being edited. */
export const ADD_KINDS = ['deposit', 'withdrawal', 'conversion', 'dividend'] as const
export type AddKind = (typeof ADD_KINDS)[number]

export type CashField = 'date' | 'time' | 'currency' | 'amount' | 'rate' | 'stock' | 'note'
/** The order focus moves in when several fields have a problem. */
export const FIELD_ORDER: readonly CashField[] = ['date', 'time', 'currency', 'amount', 'rate', 'stock', 'note']
export type FieldErrors = Partial<Record<CashField, string>>

export type CashFormValues = {
  kind: CashKind
  date: string
  time: string
  /** Deposit and withdrawal: the currency. Conversion: the currency paid. */
  currency: CashCurrency
  amount: string
  rate: string
  stockId: string
  note: string
}

export const emptyValues = (today: string, kind: AddKind, currency: CashCurrency): CashFormValues => ({ kind, date: today, time: '', currency, amount: '', rate: '', stockId: '', note: '' })

export const valuesOf = (entry: CashRow): CashFormValues => ({
  kind: entry.kind,
  date: entry.date,
  time: entry.time ?? '',
  currency: entry.currency,
  amount: decimalForInput(entry.amount),
  rate: entry.rate === null ? '' : typedDecimal(entry.rate),
  stockId: entry.stock?.id ?? '',
  note: entry.note ?? '',
})

/** The label of a field in the sentence of its problem, which depends on the kind (Amount, Amount paid, Amount received). */
export const amountKey = (kind: CashKind) => (kind === 'conversion' ? 'amountPaid' : kind === 'dividend' ? 'amountReceived' : 'amount')
const label = (field: CashField, kind: CashKind) => i18n.t(`cash:dialog.${field === 'amount' ? amountKey(kind) : field === 'currency' && kind === 'conversion' ? 'pay' : field}`)
const isField = (key: unknown): key is CashField => FIELD_ORDER.includes(key as CashField)
const problem = (field: CashField, kind: CashKind, message: string) => i18n.t('stocks:form.problem', { field: label(field, kind), message: validationText(message, i18n.t) })
const fieldOf = (path: unknown): CashField | null => {
  if (path === 'from') return 'currency'
  if (path === 'stockId') return 'stock'
  return isField(path) ? path : null
}

const common = (v: CashFormValues) => ({ date: v.date, ...(v.time.trim() ? { time: v.time.trim() } : {}), ...(v.note.trim() ? { note: v.note } : {}) })

/** The body of a new entry, the keys of its kind only; empty Time and Note are left out. */
export function createBody(v: CashFormValues): Record<string, unknown> {
  const amount = v.amount.trim()
  if (v.kind === 'conversion') return { kind: 'conversion', from: v.currency, amount, rate: v.rate.trim(), ...common(v) }
  if (v.kind === 'dividend') return { kind: 'dividend', stockId: v.stockId, amount, ...common(v) }
  return { kind: v.kind, currency: v.currency, amount, ...common(v) }
}

const same = (a: string, b: string, scale: number) => {
  const [x, y] = [parseDecimal(a.trim(), scale), parseDecimal(b.trim(), scale)]
  return x !== null && y !== null ? x === y : a.trim() === b.trim()
}

/** The PATCH body of an edit: only what differs from the stored entry; `{}` means nothing changed. */
export function patchBody(v: CashFormValues, o: CashRow): Record<string, unknown> {
  const body: Record<string, unknown> = {}
  if (v.date !== o.date) body.date = v.date
  if (o.kind !== 'opening' && v.time.trim() !== (o.time ?? '')) body.time = v.time.trim() || null
  if (!same(v.amount, o.amount, 4)) body.amount = v.amount.trim()
  if (v.note.trim() !== (o.note ?? '')) body.note = v.note.trim() === '' ? null : v.note
  if ((o.kind === 'deposit' || o.kind === 'withdrawal') && v.currency !== o.currency) body.currency = v.currency
  if (o.kind === 'conversion') {
    if (v.currency !== o.currency) body.from = v.currency
    if (!same(v.rate, o.rate ?? '', 6)) body.rate = v.rate.trim()
  }
  if (o.kind === 'dividend' && v.stockId !== '' && v.stockId !== (o.stock?.id ?? '')) body.stockId = v.stockId
  return body
}

export type Checked = { ok: true; body: Record<string, unknown>; candidate: Candidate } | { ok: false; errors: FieldErrors }

/**
 * Checks the form as the API will (the domain schemas), so a problem shows without a request. A new entry is checked whole,
 * an edit as the patch of what changed. `candidate` is what the ledger preview works on.
 */
export function check(v: CashFormValues, today: string, original: CashRow | null): Checked {
  const body = original ? patchBody(v, original) : createBody(v)
  const parsed = original ? CashPatch({ today, kind: original.kind }).safeParse(body) : CashEntryInput({ today }).safeParse(body)
  if (!parsed.success) {
    const errors: FieldErrors = {}
    for (const issue of parsed.error.issues) {
      const field = fieldOf(issue.path[0])
      if (field) errors[field] ??= problem(field, v.kind, issue.message)
    }
    return { ok: false, errors }
  }
  return { ok: true, body, candidate: { id: original?.id ?? null, kind: v.kind, date: v.date, time: v.time.trim() || null, currency: v.currency, amount: v.amount.trim(), rate: v.kind === 'conversion' ? v.rate.trim() : null } }
}

/** The first field in focus order that has a problem. */
export const firstInvalid = (errors: FieldErrors): CashField | null => FIELD_ORDER.find((f) => errors[f]) ?? null
