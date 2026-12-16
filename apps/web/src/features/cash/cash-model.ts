import { cashLedger, firstNegativeCash, formatDecimal, parseDecimal, type CashCurrency, type CashKind, type CashLike, type CashTrade } from '@investhesis/domain'
import { formatMoney } from '@/lib/number-format'
import type { Balances, CashLogRow, CashRead, CashRow } from './cash-types'

/** U+2212, so the sign of an outgoing amount never depends on colour or on a hyphen that reads as a dash. */
export const MINUS = '−'
const SCALE = 4
const group = (whole: string) => whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const unsigned = (text: string) => (text.startsWith('-') ? text.slice(1) : text)

/** `"12500.0000"` to `12,500.00`: two places, half up, no symbol. A sign is dropped (use `signedText`). */
export function amountText(text: string): string {
  const scaled = parseDecimal(unsigned(text), SCALE)
  if (scaled === null) return text
  const [whole = '0', fraction = '00'] = formatDecimal(scaled, SCALE, 2).split('.')
  return `${group(whole)}.${fraction}`
}

/** `"-2530.0000"` to `−2,530.00`, `"112500.0000"` to `+112,500.00`; `null` when the row does not touch the currency. */
export function signedText(text: string | null): string | null {
  if (text === null) return null
  return `${text.startsWith('-') ? MINUS : '+'}${amountText(text)}`
}

/** A balance or amount with its currency symbol and two places (`฿12,500.00`). */
export function moneyText(text: string, currency: CashCurrency): string {
  const scaled = parseDecimal(unsigned(text), SCALE) ?? 0n
  return formatMoney(scaled, SCALE, currency)
}

/** A stored rate as it was typed: `"35.200000"` to `35.2`, `"35.000000"` to `35`. */
export function typedDecimal(text: string): string {
  if (!text.includes('.')) return text
  return text.replace(/\.?0+$/, '')
}

/** A trade row as the ledger wants a trade: one share at the row's own effect, so its cash effect comes out the same. */
function tradeOf(row: Extract<CashLogRow, { source: 'trade' }>, order: number): CashTrade {
  const thb = row.thb !== null
  return { type: row.kind, date: row.date, time: row.time, shares: '1', price: unsigned((thb ? row.thb : row.usd) ?? '0'), fee: null, currency: thb ? 'THB' : 'USD', seq: order }
}

export type Candidate = {
  /** The entry being edited; `null` for a new one. */
  id: string | null
  kind: CashKind
  date: string
  time: string | null
  /** For a conversion, the currency paid. */
  currency: CashCurrency
  amount: string
  rate: string | null
}

export type CashProblem = { currency: CashCurrency; date: string; missing: string; sameDaySell: boolean }

export type Projection = { balances: Balances; problem: CashProblem | null }

/**
 * What the balances and the first shortfall would be if the log took `candidate` (a new entry, or the edit of `id`) or lost
 * `removing`. The same rule as the server's, through the domain ledger, so the dialogs can speak before any request.
 */
export function project(read: CashRead, change: { candidate?: Candidate; removing?: string }): Projection | null {
  const rows = read.entries
  const kept = rows.filter((r): r is CashRow => r.source === 'cash' && r.id !== change.removing && r.id !== change.candidate?.id)
  const tradeRows = rows.filter((r): r is Extract<CashLogRow, { source: 'trade' }> => r.source === 'trade')
  // Newest first: a later trade of the same moment comes first, so its order is the reverse of the list's.
  const trades = tradeRows.map((r, i) => tradeOf(r, tradeRows.length - i))
  const entries: (CashLike & { seq: number })[] = kept.map((r) => ({ kind: r.kind, date: r.date, time: r.time, currency: r.currency, amount: r.amount, seq: r.seq, rate: r.rate }))
  const c = change.candidate
  if (c) {
    const was = rows.find((r) => r.id === c.id)
    const seq = was?.source === 'cash' ? was.seq : Math.max(0, ...kept.map((r) => r.seq)) + 1
    entries.push({ kind: c.kind, date: c.date, time: c.time, currency: c.currency, amount: c.amount, seq, rate: c.rate })
  }
  try {
    const ledger = cashLedger(entries, trades)
    const last = ledger[ledger.length - 1]
    const balances = { THB: last?.balanceThb ?? '0.0000', USD: last?.balanceUsd ?? '0.0000' }
    const first = firstNegativeCash(ledger)
    const sameDaySell = first !== null && rows.some((r) => r.source === 'trade' && r.kind === 'sell' && r.date === first.date && r.time === null)
    return { balances, problem: first ? { ...first, sameDaySell } : null }
  } catch {
    // An amount or rate that is not a decimal yet (half typed): nothing to project.
    return null
  }
}
