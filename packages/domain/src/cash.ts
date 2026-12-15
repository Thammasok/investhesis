import { z } from 'zod'
import { formatDecimal, parseDecimal } from './decimal.ts'
import { oneOf } from './fields.ts'
import { MESSAGES } from './messages.ts'
import { add, div, mul, rat } from './rational.ts'
import type { Rational } from './rational.ts'
import { rejectUnknownKeys } from './reject-unknown.ts'
import { isRealDate } from './share-transactions.ts'
import type { Transaction, TransactionCurrency, TransactionType } from './share-transactions.ts'
import { charLength } from './vocabulary.ts'

export const CASH_KINDS = ['deposit', 'withdrawal', 'conversion', 'dividend', 'opening'] as const
export type CashKind = (typeof CASH_KINDS)[number]
/** The kinds a client may send; `opening` is written by the migration only. */
const INPUT_KINDS = ['deposit', 'withdrawal', 'conversion', 'dividend'] as const

export const MAX_CASH_ENTRIES = 5000
export const CASH_NOTE_MAX = 500

export type CashCurrency = TransactionCurrency
const CURRENCIES = ['USD', 'THB'] as const

/** A stored cash entry as the API returns it. For a conversion `currency` is the currency paid. */
export interface CashEntry {
  id: string
  portfolioId: string
  kind: CashKind
  date: string
  time: string | null
  currency: CashCurrency
  amount: string
  rate: string | null
  amountReceived: string | null
  stockId: string | null
  note: string | null
  seq: number
  createdAt: string
  updatedAt: string
}

// ---- exact arithmetic: scaled BigInt (4 places) and rationals, never a float ----

const SCALE = 4
const UNIT = 10n ** BigInt(SCALE)
const TEXT = /^\d+(\.\d+)?$/

/** Non-negative decimal text of any length as an exact fraction. */
function exact(text: string): Rational {
  if (!TEXT.test(text)) throw new RangeError(`not a decimal: ${text}`)
  const [whole = '', fraction = ''] = text.split('.')
  return rat(BigInt(whole + fraction), 10n ** BigInt(fraction.length))
}

/** A non-negative fraction as an integer of 1/10^4 units, rounded half up (add a half, then drop the fraction). */
function units(value: Rational): bigint {
  const shifted = add(mul(value, rat(UNIT)), rat(1n, 2n))
  return shifted.n / shifted.d
}

/** A signed 4-place string back to units. */
const unitsOf = (text: string): bigint => (text.startsWith('-') ? -(parseDecimal(text.slice(1), SCALE) ?? 0n) : (parseDecimal(text, SCALE) ?? 0n))

function receivedUnits(from: CashCurrency, amount: string, rate: string): bigint {
  const paid = exact(amount)
  return units(from === 'THB' ? div(paid, exact(rate)) : mul(paid, exact(rate)))
}

/** What a conversion pays out in the other currency: THB to USD divides by the rate, USD to THB multiplies; half up to 4 places. */
export function conversionReceived(from: CashCurrency, amount: string, rate: string): string {
  return formatDecimal(receivedUnits(from, amount, rate), SCALE)
}

export type CashTrade = Pick<Transaction, 'type' | 'date' | 'time' | 'shares' | 'price' | 'fee' | 'currency' | 'seq'>

function tradeUnits(trade: CashTrade): bigint {
  const gross = units(mul(exact(trade.shares), exact(trade.price)))
  const fee = units(exact(trade.fee ?? '0'))
  return trade.type === 'buy' ? -(gross + fee) : gross - fee
}

/** A trade's effect on cash in its own currency, signed, 4 places: a buy costs shares x price (rounded half up) plus the fee, a sell brings that less the fee. */
export const tradeCash = (trade: CashTrade): string => formatDecimal(tradeUnits(trade), SCALE)

// ---- the merged log ----

/** The part of a stored cash entry the ledger reads (a conversion also needs its `rate`). */
export type CashLike = Pick<CashEntry, 'kind' | 'date' | 'time' | 'currency' | 'amount' | 'seq'> & { rate?: string | null }

export interface LedgerMoney {
  date: string
  time: string | null
  /** The signed effect on each currency, null when the row does not touch it. */
  thb: string | null
  usd: string | null
  balanceThb: string
  balanceUsd: string
}

export type LedgerRow<C extends CashLike = CashLike, T extends CashTrade = CashTrade> = LedgerMoney &
  ({ source: 'cash'; kind: CashKind; item: C } | { source: 'trade'; kind: TransactionType; item: T })

interface Effect {
  thb: bigint | null
  usd: bigint | null
}

const inColumn = (currency: CashCurrency, value: bigint): Effect => (currency === 'THB' ? { thb: value, usd: null } : { thb: null, usd: value })

function entryEffect(e: CashLike): Effect {
  const amount = units(exact(e.amount))
  if (e.kind === 'withdrawal') return inColumn(e.currency, -amount)
  if (e.kind !== 'conversion') return inColumn(e.currency, amount)
  const received = receivedUnits(e.currency, e.amount, e.rate ?? '')
  return e.currency === 'THB' ? { thb: -amount, usd: received } : { thb: received, usd: -amount }
}

interface Source<C, T> {
  rank: 0 | 1
  date: string
  time: string | null
  seq: number
  effect: Effect
  row: { source: 'cash'; kind: CashKind; item: C } | { source: 'trade'; kind: TransactionType; item: T }
}

/**
 * Cash entries and trades merged oldest first, each with its signed effect and the running balances (ADR-002): by date,
 * then time (no time first), then cash before trades, then creation order within each table.
 */
export function cashLedger<C extends CashLike, T extends CashTrade>(entries: readonly C[], trades: readonly T[]): LedgerRow<C, T>[] {
  const all: Source<C, T>[] = [
    ...entries.map((item): Source<C, T> => ({ rank: 0, date: item.date, time: item.time, seq: item.seq, effect: entryEffect(item), row: { source: 'cash', kind: item.kind, item } })),
    ...trades.map((item): Source<C, T> => ({ rank: 1, date: item.date, time: item.time, seq: item.seq, effect: inColumn(item.currency, tradeUnits(item)), row: { source: 'trade', kind: item.type, item } })),
  ]
  all.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1
    const [ta, tb] = [a.time ?? '', b.time ?? '']
    if (ta !== tb) return ta < tb ? -1 : 1
    return a.rank - b.rank || a.seq - b.seq
  })
  let thb = 0n
  let usd = 0n
  return all.map(({ effect, row, date, time }) => {
    thb += effect.thb ?? 0n
    usd += effect.usd ?? 0n
    const money: LedgerMoney = {
      date,
      time,
      thb: effect.thb === null ? null : formatDecimal(effect.thb, SCALE),
      usd: effect.usd === null ? null : formatDecimal(effect.usd, SCALE),
      balanceThb: formatDecimal(thb, SCALE),
      balanceUsd: formatDecimal(usd, SCALE),
    }
    return { ...money, ...row }
  })
}

type Balanced = { date: string; balanceThb: string; balanceUsd: string }
const balanceOf = (row: Balanced, currency: CashCurrency): bigint => unitsOf(currency === 'THB' ? row.balanceThb : row.balanceUsd)

/**
 * The first row after which a currency is below zero: its date, and `missing`, the deepest shortfall of that currency
 * from there on (a deposit of that amount on that date leaves no balance negative). Null when every balance stays at or above zero.
 */
export function firstNegativeCash(ledger: readonly Balanced[]): { currency: CashCurrency; date: string; missing: string } | null {
  const at = ledger.findIndex((r) => balanceOf(r, 'THB') < 0n || balanceOf(r, 'USD') < 0n)
  const first = ledger[at]
  if (first === undefined) return null
  const currency: CashCurrency = balanceOf(first, 'THB') < 0n ? 'THB' : 'USD'
  let deepest = 0n
  for (const row of ledger.slice(at)) {
    const short = -balanceOf(row, currency)
    if (short > deepest) deepest = short
  }
  return { currency, date: first.date, missing: formatDecimal(deepest, SCALE) }
}

/** What can be spent in a currency from a date: the lowest balance from that date on, so a backdated buy cannot take cash a later buy needs. Signed. */
export function availableFrom(ledger: readonly Balanced[], currency: CashCurrency, date: string): string {
  let low = 0n
  for (const row of ledger) if (row.date < date) low = balanceOf(row, currency)
  for (const row of ledger) if (row.date >= date && balanceOf(row, currency) < low) low = balanceOf(row, currency)
  return formatDecimal(low, SCALE)
}

// ---- schemas ----

const AMOUNT = /^\d{1,14}(\.\d{1,4})?$/
const RATE = /^\d{1,12}(\.\d{1,6})?$/
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/
const hasNul = (s: string) => s.includes('\u0000')
const text = (message: string) => z.string({ error: () => message })

const amountField = text(MESSAGES.decimalString).refine((s) => AMOUNT.test(s) && /[1-9]/.test(s), { error: MESSAGES.cashAmountFormat })
const rateField = text(MESSAGES.decimalString).refine((s) => RATE.test(s) && /[1-9]/.test(s), { error: MESSAGES.cashRateFormat })
const currencyField = oneOf(CURRENCIES)
const stockField = z.uuid({ error: () => MESSAGES.required })
const timeText = text(MESSAGES.transactionTimeFormat).refine((s) => CLOCK.test(s), { error: MESSAGES.transactionTimeFormat })

/** CRLF to LF, trimmed, at most 500 code points, no NUL; empty becomes null. */
const noteText = z
  .string({ error: () => MESSAGES.required })
  .transform((s) => s.replaceAll('\r\n', '\n').trim())
  .check((ctx) => {
    if (charLength(ctx.value) > CASH_NOTE_MAX || hasNul(ctx.value)) {
      ctx.issues.push({ code: 'custom', message: MESSAGES.cashNoteLength, input: ctx.value })
    }
  })
  .transform((s) => (s === '' ? null : s))

const dateField = (today: string) =>
  text(MESSAGES.required)
    .refine(isRealDate, { error: MESSAGES.thesisDateFormat })
    .refine((s) => !isRealDate(s) || s <= today, { error: MESSAGES.thesisDateFuture })

/** A strict object: unknown keys fail with the key as the issue path. */
const strict = <T extends z.ZodRawShape>(shape: T) =>
  z.looseObject(shape).superRefine((v, ctx) => {
    rejectUnknownKeys(v, Object.keys(shape), ctx)
  })

export interface CashSchemaArgs {
  /** The latest date an entry may carry, YYYY-MM-DD. The domain never reads the clock. */
  today: string
}

/**
 * One new entry, a strict union by `kind` (deposit, withdrawal, conversion, dividend). Fields of another kind, and
 * `opening`, are refused; `time` and `note` default to null.
 */
export function CashEntryInput({ today }: CashSchemaArgs) {
  const when = { date: dateField(today), time: timeText.nullish().transform((v) => v ?? null), note: noteText.nullish().transform((v) => v ?? null) }
  return z.discriminatedUnion(
    'kind',
    [
      strict({ kind: z.literal('deposit'), currency: currencyField, amount: amountField, ...when }),
      strict({ kind: z.literal('withdrawal'), currency: currencyField, amount: amountField, ...when }),
      strict({ kind: z.literal('conversion'), from: currencyField, amount: amountField, rate: rateField, ...when }),
      strict({ kind: z.literal('dividend'), stockId: stockField, amount: amountField, ...when }),
    ],
    { error: () => MESSAGES.oneOf(INPUT_KINDS) },
  )
}
export type CashEntryInput = z.output<ReturnType<typeof CashEntryInput>>

export interface CashPatchArgs extends CashSchemaArgs {
  /** The kind of the stored entry: it never changes, and it decides which fields a patch may carry. */
  kind: CashKind
}

const PATCH_FIELDS: Record<CashKind, readonly string[]> = {
  deposit: ['date', 'time', 'currency', 'amount', 'note'],
  withdrawal: ['date', 'time', 'currency', 'amount', 'note'],
  conversion: ['date', 'time', 'from', 'amount', 'rate', 'note'],
  dividend: ['date', 'time', 'stockId', 'amount', 'note'],
  opening: ['date', 'amount', 'note'],
}

/** Every field of the entry's own kind optional; `time` and `note` accept null to clear; `{}` changes nothing; any other key fails with the key as the path. */
export function CashPatch({ today, kind }: CashPatchArgs) {
  return z
    .looseObject({
      date: dateField(today).optional(),
      time: timeText.nullish(),
      currency: currencyField.optional(),
      from: currencyField.optional(),
      amount: amountField.optional(),
      rate: rateField.optional(),
      stockId: stockField.optional(),
      note: noteText.nullish(),
    })
    .superRefine((v, ctx) => rejectUnknownKeys(v, PATCH_FIELDS[kind], ctx))
}
export type CashPatch = z.output<ReturnType<typeof CashPatch>>
