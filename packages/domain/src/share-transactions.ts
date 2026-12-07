import { z } from 'zod'
import { parseDecimal } from './decimal.ts'
import { oneOf } from './fields.ts'
import { MESSAGES } from './messages.ts'
import { add, div, mul, rat, roundHalfUp, sub, ZERO } from './rational.ts'
import type { Rational } from './rational.ts'
import { rejectUnknownKeys } from './reject-unknown.ts'
import { charLength } from './vocabulary.ts'

export const TRANSACTION_TYPES = ['buy', 'sell'] as const
export type TransactionType = (typeof TRANSACTION_TYPES)[number]
const CURRENCIES = ['USD', 'THB'] as const
export const MAX_TRANSACTIONS_PER_STOCK = 1000
export const TRANSACTION_NOTE_MAX = 500

export type TransactionCurrency = 'USD' | 'THB'

/** A stored entry as the API returns it and the backup holds it (time is HH:mm). */
export interface Transaction {
  id: string
  /** Optional only until the API stores it (portfolios T-003 makes it required). */
  portfolioId?: string
  type: TransactionType
  date: string
  time: string | null
  shares: string
  price: string
  fee: string | null
  currency: TransactionCurrency
  note: string | null
  openingBalance: boolean
  seq: number
  createdAt: string
  updatedAt: string
}

export interface Position {
  shares: string
  averageCost: string | null
  costBasis: string | null
  minBuyPrice: string | null
  maxBuyPrice: string | null
  count: number
  firstDate: string | null
  lastDate: string | null
  currency: TransactionCurrency | null
  soldOut: boolean
}

/** The v1.0 holding shape the cache row and the stock list carry. */
export interface PositionHolding {
  shares: string
  averageCost: string
  costCurrency: TransactionCurrency
}

type Ordered = Pick<Transaction, 'date' | 'time' | 'seq'>
type Entry = Pick<Transaction, 'type' | 'date' | 'time' | 'shares' | 'price' | 'fee' | 'currency' | 'seq'>

const SCALE = 4
const UNIT = 10n ** BigInt(SCALE)

/** Chronological order: date, then time (untimed first), then creation order. */
export function orderTransactions<T extends Ordered>(log: readonly T[]): T[] {
  return [...log].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1
    const ta = a.time ?? ''
    const tb = b.time ?? ''
    if (ta !== tb) return ta < tb ? -1 : 1
    return a.seq - b.seq
  })
}

const scaled = (text: string): bigint => parseDecimal(text, SCALE) ?? 0n

/** Shares as text without trailing zeros ("20", "12.5"). */
function sharesText(units: bigint): string {
  const whole = (units / UNIT).toString()
  const frac = (units % UNIT).toString().padStart(SCALE, '0').replace(/0+$/, '')
  return frac === '' ? whole : `${whole}.${frac}`
}

interface Mark {
  units: bigint
  text: string
}

/** The exact state of one ordered walk (no rounding yet). */
interface Walk {
  held: bigint // shares x 10^4
  basis: Rational // currency units
  minBuy: Mark | null
  maxBuy: Mark | null
}

function walk(ordered: readonly Entry[]): Walk {
  let held = 0n
  let basis: Rational = ZERO
  let minBuy: Mark | null = null
  let maxBuy: Mark | null = null
  for (const e of ordered) {
    const shares = scaled(e.shares)
    if (e.type === 'buy') {
      const price = scaled(e.price)
      const cost = rat(shares * price, UNIT * UNIT)
      basis = add(basis, add(cost, rat(scaled(e.fee ?? '0'), UNIT)))
      held += shares
      if (minBuy === null || price < minBuy.units) minBuy = { units: price, text: e.price }
      if (maxBuy === null || price > maxBuy.units) maxBuy = { units: price, text: e.price }
    } else if (held > 0n) {
      const sold = shares > held ? held : shares
      basis = sub(basis, div(mul(basis, rat(sold)), rat(held)))
      held -= sold
    }
    if (held === 0n) basis = ZERO
  }
  return { held, basis, minBuy, maxBuy }
}

function render(w: Walk, ordered: readonly Entry[]): Position {
  const count = ordered.length
  const open = w.held > 0n
  return {
    shares: sharesText(w.held),
    averageCost: open ? roundHalfUp(div(w.basis, rat(w.held, UNIT)), SCALE) : null,
    costBasis: open ? roundHalfUp(w.basis, 2) : null,
    minBuyPrice: w.minBuy?.text ?? null,
    maxBuyPrice: w.maxBuy?.text ?? null,
    count,
    firstDate: ordered[0]?.date ?? null,
    lastDate: ordered[count - 1]?.date ?? null,
    currency: ordered[0]?.currency ?? null,
    soldOut: count > 0 && !open,
  }
}

export function positionOf(log: readonly Entry[]): Position {
  const ordered = orderTransactions(log)
  return render(walk(ordered), ordered)
}

export interface Positions {
  /** Every portfolio with at least one entry (sold-out ones included). Order is the caller's concern. */
  byPortfolio: Map<string, Position>
  total: Position
}

/**
 * The position in each portfolio and the total. The total is built from the exact fractions of
 * the per-portfolio walks, never from rounded outputs, so for a one-portfolio log it equals
 * `positionOf` exactly.
 */
export function positionsOf(log: readonly (Entry & { portfolioId: string })[]): Positions {
  const ordered = orderTransactions(log)
  const groups = new Map<string, (Entry & { portfolioId: string })[]>()
  for (const e of ordered) {
    const g = groups.get(e.portfolioId)
    if (g) g.push(e)
    else groups.set(e.portfolioId, [e])
  }
  const byPortfolio = new Map<string, Position>()
  const total: Walk = { held: 0n, basis: ZERO, minBuy: null, maxBuy: null }
  for (const [id, entries] of groups) {
    const w = walk(entries)
    byPortfolio.set(id, render(w, entries))
    total.held += w.held
    total.basis = add(total.basis, w.basis)
    if (w.minBuy && (total.minBuy === null || w.minBuy.units < total.minBuy.units)) total.minBuy = w.minBuy
    if (w.maxBuy && (total.maxBuy === null || w.maxBuy.units > total.maxBuy.units)) total.maxBuy = w.maxBuy
  }
  return { byPortfolio, total: render(total, ordered) }
}

/** The date of the first entry after which the running share total is below 0, or null. */
export function firstNegative(log: readonly Entry[]): string | null {
  let held = 0n
  for (const e of orderTransactions(log)) {
    held += e.type === 'buy' ? scaled(e.shares) : -scaled(e.shares)
    if (held < 0n) return e.date
  }
  return null
}

/** The first entry after which a portfolio's running share total is below 0, or null. */
export function firstNegativeByPortfolio(
  log: readonly (Entry & { portfolioId: string })[],
): { portfolioId: string; date: string } | null {
  const held = new Map<string, bigint>()
  for (const e of orderTransactions(log)) {
    const next = (held.get(e.portfolioId) ?? 0n) + (e.type === 'buy' ? scaled(e.shares) : -scaled(e.shares))
    held.set(e.portfolioId, next)
    if (next < 0n) return { portfolioId: e.portfolioId, date: e.date }
  }
  return null
}

/** The one currency of the log, or null when it is empty. */
export function logCurrency(log: readonly Pick<Transaction, 'currency'>[]): TransactionCurrency | null {
  return log[0]?.currency ?? null
}

/** The holding cache for a position: null when not held (empty or sold out). */
export function holdingOfPosition(position: Position): PositionHolding | null {
  if (position.averageCost === null || position.currency === null) return null
  return { shares: position.shares, averageCost: position.averageCost, costCurrency: position.currency }
}

// ---- schemas ----

const DECIMAL = /^\d{1,14}(\.\d{1,4})?$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/

const isRealDate = (s: string): boolean => {
  const m = DATE.exec(s)
  if (!m) return false
  const [y, mo, d] = [parseInt(m[1] ?? '', 10), parseInt(m[2] ?? '', 10), parseInt(m[3] ?? '', 10)]
  const date = new Date(Date.UTC(y, mo - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d
}

const text = (message: string) => z.string({ error: () => message })

const sharesField = text(MESSAGES.decimalString).refine((s) => DECIMAL.test(s) && /[1-9]/.test(s), {
  error: MESSAGES.sharesFormat,
})
const priceField = text(MESSAGES.decimalString).refine((s) => DECIMAL.test(s), { error: MESSAGES.averageCostFormat })
const feeField = priceField.nullish().transform((v) => v ?? null)
const timeField = text(MESSAGES.transactionTimeFormat)
  .refine((s) => TIME.test(s), { error: MESSAGES.transactionTimeFormat })
  .nullish()
  .transform((v) => v ?? null)

const noteField = z
  .string({ error: () => MESSAGES.required })
  .transform((s) => s.replaceAll('\r\n', '\n').trim())
  .check((ctx) => {
    if (charLength(ctx.value) > TRANSACTION_NOTE_MAX) {
      ctx.issues.push({ code: 'custom', message: MESSAGES.transactionNoteLength, input: ctx.value })
    }
  })
  .nullish()
  .transform((v) => (v === undefined || v === null || v === '' ? null : v))

const dateField = (today: string) =>
  text(MESSAGES.required)
    .refine(isRealDate, { error: MESSAGES.thesisDateFormat })
    .refine((s) => !isRealDate(s) || s <= today, { error: MESSAGES.thesisDateFuture })

const KNOWN = ['type', 'date', 'time', 'shares', 'price', 'fee', 'currency', 'note', 'portfolioId']

export interface TransactionSchemaArgs {
  /** The latest date an entry may carry, YYYY-MM-DD. The domain never reads the clock. */
  today: string
}

/** One new entry. `currency` is optional (the API defaults it); unknown keys fail with the key as path. */
export function transactionInput({ today }: TransactionSchemaArgs) {
  return z
    .looseObject({
      type: oneOf(TRANSACTION_TYPES),
      date: dateField(today),
      time: timeField,
      shares: sharesField,
      price: priceField,
      fee: feeField,
      currency: oneOf(CURRENCIES).optional(),
      note: noteField,
      portfolioId: z.uuid({ error: () => MESSAGES.required }).optional(),
    })
    .superRefine((v, ctx) => rejectUnknownKeys(v, KNOWN, ctx))
}
export type TransactionInput = z.output<ReturnType<typeof transactionInput>>

/** Every field optional; `time`, `fee` and `note` accept null to clear; `{}` changes nothing. */
export function transactionPatch({ today }: TransactionSchemaArgs) {
  const clearable = <T extends z.ZodType>(t: T) => t.nullish()
  return z
    .looseObject({
      type: oneOf(TRANSACTION_TYPES).optional(),
      date: dateField(today).optional(),
      time: clearable(text(MESSAGES.transactionTimeFormat).refine((s) => TIME.test(s), { error: MESSAGES.transactionTimeFormat })),
      shares: sharesField.optional(),
      price: priceField.optional(),
      fee: clearable(priceField),
      currency: oneOf(CURRENCIES).optional(),
      note: z
        .string({ error: () => MESSAGES.required })
        .transform((s) => s.replaceAll('\r\n', '\n').trim())
        .check((ctx) => {
          if (charLength(ctx.value) > TRANSACTION_NOTE_MAX) {
            ctx.issues.push({ code: 'custom', message: MESSAGES.transactionNoteLength, input: ctx.value })
          }
        })
        .transform((s) => (s === '' ? null : s))
        .nullish(),
      portfolioId: z.uuid({ error: () => MESSAGES.required }).optional(),
    })
    .superRefine((v, ctx) => rejectUnknownKeys(v, KNOWN, ctx))
}
export type TransactionPatch = z.output<ReturnType<typeof transactionPatch>>
