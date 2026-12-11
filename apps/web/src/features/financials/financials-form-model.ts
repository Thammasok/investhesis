import {
  canonicalValue,
  financialPeriodInput,
  MESSAGES,
  STARTER_TREES,
  type FinancialCurrency,
  type FinancialPeriodInput,
  type Frequency,
  type Statement,
} from '@investhesis/domain'
import { i18n } from '@/i18n/i18n'
import { validationText } from '@/i18n/messages'
import { loose } from '@/i18n/loose-t'
import type { FinancialItem, FinancialPeriodHeader, FinancialsRead, FrequencyBlock } from './types'

export type FormValues = {
  statement: Statement
  frequency: Frequency
  ttm: boolean
  /** `YYYY-MM-DD`, or `''` for a TTM period. */
  periodEnd: string
  currency: FinancialCurrency
  fiscalLabel: string
  /** Item key -> the text typed, in full units. Empty text means "no value". */
  values: Record<string, string>
}

export type FieldErrors = {
  period?: string
  fiscalLabel?: string
  values: Record<string, string>
}

/** The fields a request carries, as stored or as typed: what `patchBody` compares. */
export type Normalized = {
  periodEnd: string | null
  currency: FinancialCurrency
  fiscalLabel: string | null
  values: Record<string, string>
}

export const emptyErrors = (): FieldErrors => ({ values: {} })

/** The browser's calendar day as `YYYY-MM-DD` (a period may end today at the latest). */
export function localToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export const hasTtm = (block: FrequencyBlock, exceptId?: string) => block.periods.some((p) => p.ttm && p.id !== exceptId)
export const hasDate = (block: FrequencyBlock, periodEnd: string, exceptId?: string) =>
  block.periods.some((p) => !p.ttm && p.periodEnd === periodEnd && p.id !== exceptId)

/** The stored values of one period (canonical decimals, absent ones left out). */
export function storedValues(block: FrequencyBlock, index: number): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, column] of Object.entries(block.values)) {
    const value = column[index]
    if (value !== null && value !== undefined) out[key] = canonicalValue(value)
  }
  return out
}

export function storedOf(period: FinancialPeriodHeader, values: Record<string, string>): Normalized {
  return { periodEnd: period.ttm ? null : period.periodEnd, currency: period.currency, fiscalLabel: period.fiscalLabel, values }
}

export function valuesOf(period: FinancialPeriodHeader, statement: Statement, frequency: Frequency, values: Record<string, string>): FormValues {
  return {
    statement,
    frequency,
    ttm: period.ttm,
    periodEnd: period.periodEnd ?? '',
    currency: period.currency,
    fiscalLabel: period.fiscalLabel ?? '',
    values,
  }
}

export const emptyValues = (statement: Statement, frequency: Frequency, currency: FinancialCurrency): FormValues => ({
  statement,
  frequency,
  ttm: false,
  periodEnd: '',
  currency,
  fiscalLabel: '',
  values: {},
})

// ---------------------------------------------------------------------------------------------
// Validation

export type CheckContext = {
  today: string
  /** The statement's period list for the chosen frequency (the period being edited is `exceptId`). */
  block: FrequencyBlock
  exceptId?: string
}

export type Checked = { ok: true; input: FinancialPeriodInput } | { ok: false; errors: FieldErrors }

const t = (key: string, options?: Record<string, unknown>) => loose(i18n.t.bind(i18n))(key, options)

/** The first field with an error, in screen order (the dialog focuses it). */
export type FirstInvalid = { kind: 'period' } | { kind: 'fiscalLabel' } | { kind: 'value'; key: string }

export function firstInvalid(errors: FieldErrors, order: readonly string[]): FirstInvalid | undefined {
  if (errors.period) return { kind: 'period' }
  if (errors.fiscalLabel) return { kind: 'fiscalLabel' }
  const key = order.find((k) => errors.values[k]) ?? Object.keys(errors.values)[0]
  return key === undefined ? undefined : { kind: 'value', key }
}

/** Validates with the domain schema, and refuses a period the statement already has before anything is sent. */
export function checkValues(form: FormValues, { today, block, exceptId }: CheckContext): Checked {
  const typed: Record<string, string> = {}
  for (const [key, text] of Object.entries(form.values)) if (text.trim() !== '') typed[key] = text.trim()
  const result = financialPeriodInput({ today }).safeParse({
    statement: form.statement,
    frequency: form.frequency,
    ttm: form.ttm,
    ...(form.ttm ? {} : { periodEnd: form.periodEnd === '' ? undefined : form.periodEnd }),
    currency: form.currency,
    fiscalLabel: form.fiscalLabel.trim() === '' ? null : form.fiscalLabel,
    values: typed,
  })
  const errors = emptyErrors()
  if (!result.success) {
    for (const issue of result.error.issues) {
      const [head, key] = issue.path
      if (head === 'values' && typeof key === 'string') errors.values[key] ??= t('financials:dialog.valueFormat')
      else if (head === 'periodEnd') {
        errors.period ??=
          form.periodEnd === '' ? validationText(MESSAGES.required, i18n.t) : issue.message === MESSAGES.thesisDateFuture ? t('financials:dialog.dateFuture') : validationText(issue.message, i18n.t)
      } else if (head === 'fiscalLabel') errors.fiscalLabel ??= validationText(issue.message, i18n.t)
    }
  }
  if (!errors.period) {
    if (form.ttm && hasTtm(block, exceptId)) errors.period = t('financials:dialog.ttmTakenError')
    else if (!form.ttm && form.periodEnd !== '' && hasDate(block, form.periodEnd, exceptId)) errors.period = t('financials:dialog.taken', { date: form.periodEnd })
  }
  const bad = errors.period || errors.fiscalLabel || Object.keys(errors.values).length > 0
  return result.success && !bad ? { ok: true, input: result.data } : { ok: false, errors }
}

export const normalizedOf = (input: FinancialPeriodInput): Normalized => ({
  periodEnd: input.periodEnd,
  currency: input.currency ?? 'USD',
  fiscalLabel: input.fiscalLabel,
  values: input.values,
})

// ---------------------------------------------------------------------------------------------
// Bodies

/** POST body: unset optional fields are left out. */
export function createBody(input: FinancialPeriodInput): Record<string, unknown> {
  return {
    statement: input.statement,
    frequency: input.frequency,
    ttm: input.ttm,
    ...(input.ttm || input.periodEnd === null ? {} : { periodEnd: input.periodEnd }),
    ...(input.currency ? { currency: input.currency } : {}),
    ...(input.fiscalLabel ? { fiscalLabel: input.fiscalLabel } : {}),
    values: input.values,
  }
}

export type PatchBody = {
  periodEnd?: string
  currency?: FinancialCurrency
  fiscalLabel?: string | null
  values?: Record<string, string | null>
}

/** PATCH body: only what changed. A cleared field is `null`; an absent key keeps its value on the server. */
export function patchBody(next: Normalized, stored: Normalized): PatchBody {
  const body: PatchBody = {}
  if (next.periodEnd !== null && next.periodEnd !== stored.periodEnd) body.periodEnd = next.periodEnd
  if (next.currency !== stored.currency) body.currency = next.currency
  if (next.fiscalLabel !== stored.fiscalLabel) body.fiscalLabel = next.fiscalLabel
  const values: Record<string, string | null> = {}
  for (const [key, value] of Object.entries(next.values)) if (stored.values[key] !== value) values[key] = value
  for (const key of Object.keys(stored.values)) if (!(key in next.values)) values[key] = null
  if (Object.keys(values).length > 0) body.values = values
  return body
}

// ---------------------------------------------------------------------------------------------
// The item list

export type ItemRow = { key: string; label: string; depth: number; hasChildren: boolean; header: boolean; parent: string | null }

const fold = (text: string) => text.trim().toLocaleLowerCase('en')

/**
 * The tree of a statement as rows for the dialog: the stored tree, or the starter tree (named by `starterLabel`) when the
 * stock has none. A section heading has children and no value in either frequency; it is text, not an input.
 */
export function itemRows(data: FinancialsRead, statement: Statement, starterLabel: (key: string, english: string) => string): ItemRow[] {
  const read = data.statements[statement]
  if (read.items.length === 0) {
    return STARTER_TREES[statement].map((item) => ({ key: item.key, label: starterLabel(item.key, item.label), depth: 0, hasChildren: false, header: false, parent: null }))
  }
  return treeRowsOf(read.items, (key) => key in read.annual.values || key in read.quarterly.values)
}

function treeRowsOf(items: readonly FinancialItem[], hasValue: (key: string) => boolean): ItemRow[] {
  const depthOf = new Map<string, number>()
  const parents = new Set<string>()
  for (const item of items) {
    depthOf.set(item.key, item.parent === null ? 0 : (depthOf.get(item.parent) ?? 0) + 1)
    if (item.parent !== null) parents.add(item.parent)
  }
  return items.map((item) => ({
    key: item.key,
    label: item.label,
    depth: depthOf.get(item.key) ?? 0,
    hasChildren: parents.has(item.key),
    header: parents.has(item.key) && !hasValue(item.key),
    parent: item.parent,
  }))
}

/** The rows whose label contains the query, each with its ancestors, in tree order. An empty query shows every row. */
export function filterRows(rows: readonly ItemRow[], query: string): ItemRow[] {
  const needle = fold(query)
  if (needle === '') return [...rows]
  const byKey = new Map(rows.map((row) => [row.key, row]))
  const keep = new Set<string>()
  for (const row of rows) {
    if (!fold(row.label).includes(needle)) continue
    for (let at: ItemRow | undefined = row; at && !keep.has(at.key); at = at.parent === null ? undefined : byKey.get(at.parent)) keep.add(at.key)
  }
  return rows.filter((row) => keep.has(row.key))
}
