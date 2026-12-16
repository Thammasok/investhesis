import { availableFrom, cashLedger, firstNegativeCash, formatDecimal, parseDecimal, tradeCash, type CashCurrency, type CashLike, type CashTrade } from '@investhesis/domain'
import { MINUS, moneyText, type CashProblem } from './cash-model'
import type { CashLogRow, CashRead, CashRow } from './cash-types'

const SCALE = 4
const unsigned = (text: string) => (text.startsWith('-') ? text.slice(1) : text)
const unitsOf = (text: string): bigint => (text.startsWith('-') ? -(parseDecimal(unsigned(text), SCALE) ?? 0n) : (parseDecimal(text, SCALE) ?? 0n))

const nextDay = (date: string): string => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)

/** The trade being typed, as the ledger reads one. */
export type PendingTrade = { type: 'buy' | 'sell'; date: string; time: string | null; shares: string; price: string; fee: string | null }

/** A signed figure with its symbol: `−$2,219.75`, `$310.25`. The sign is a character, never a colour. */
export function signedMoney(text: string, currency: CashCurrency): string {
  const negative = unitsOf(text) < 0n
  return `${negative ? MINUS : ''}${moneyText(unsigned(text), currency)}`
}

/** What a portfolio's cash looks like for one trade: cash from the trade's date, what is left after it, and the first shortfall. */
export type TradeCashView = { currency: CashCurrency; available: string; after: string; problem: CashProblem | null }

type TradeRowOf = Extract<CashLogRow, { source: 'trade' }>

/** A trade row as the ledger wants a trade: one share at the row's own effect, so its cash effect comes out the same. `seq` follows the log's own order. */
function ledgerTrade(row: TradeRowOf, seq: number): CashTrade {
  const thb = row.thb !== null
  return { type: row.kind, date: row.date, time: row.time, shares: '1', price: unsigned((thb ? row.thb : row.usd) ?? '0'), fee: null, currency: thb ? 'THB' : 'USD', seq }
}

/**
 * The cash of `read`'s portfolio for the trade being typed, through the domain ledger (the server's own rule). `removing` is the
 * trade an edit replaces. With no `candidate` the figures are the portfolio's cash alone. A sell never has a problem unless
 * its proceeds are negative (a fee above them).
 */
export function tradeCashView(read: CashRead, currency: CashCurrency, change: { candidate?: PendingTrade | null; removing?: string | null; date: string }): TradeCashView {
  const rows = read.entries
  const cash = rows.filter((r): r is CashRow => r.source === 'cash')
  const tradeRows = rows.filter((r): r is TradeRowOf => r.source === 'trade')
  // The log is newest first, so a later trade of the same moment comes first: its order is the reverse of the list's.
  const ordered = tradeRows.map((r, i) => ({ id: r.id, trade: ledgerTrade(r, tradeRows.length - i) }))
  const kept = ordered.filter((o) => o.id !== change.removing).map((o) => o.trade)
  const entries: (CashLike & { seq: number })[] = cash.map((r) => ({ kind: r.kind, date: r.date, time: r.time, currency: r.currency, amount: r.amount, seq: r.seq, rate: r.rate }))
  const without = cashLedger(entries, kept)
  // `availableFrom` counts a row of its own date as "from" that date; cash comes before trades on a day (ADR-002), so ask from the next day.
  const available = availableFrom(without, currency, nextDay(change.date))
  const c = change.candidate
  if (!c) return { currency, available, after: available, problem: null }
  const draft: CashTrade = { ...c, currency, seq: tradeRows.length + 1 }
  const effect = unitsOf(tradeCash(draft))
  const after = formatDecimal(unitsOf(available) + effect, SCALE)
  const first = firstNegativeCash(cashLedger(entries, [...kept, draft]))
  const sameDaySell = first !== null && rows.some((r) => r.source === 'trade' && r.kind === 'sell' && r.date === first.date && r.time === null)
  return { currency, available, after, problem: first && effect < 0n ? { ...first, sameDaySell } : null }
}
