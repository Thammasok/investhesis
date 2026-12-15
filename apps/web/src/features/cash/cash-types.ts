import type { CashCurrency, CashEntry, CashKind } from '@investhesis/domain'

export type { CashCurrency, CashKind }

/** The stock a dividend or a trade row names (`GET /portfolios/{id}/cash`). */
export type StockRef = { id: string; ticker: string; name: string; market: string }

/** What a row does to each currency (signed, 4 places, `null` when it does not touch it) and the balances after it. */
type Effects = { thb: string | null; usd: string | null; balanceThb: string; balanceUsd: string }

export type CashRow = {
  source: 'cash'
  id: string
  kind: CashKind
  date: string
  time: string | null
  /** For a conversion, the currency paid. */
  currency: CashCurrency
  amount: string
  rate: string | null
  amountReceived: string | null
  stock: StockRef | null
  note: string | null
  seq: number
  createdAt: string
  updatedAt: string
} & Effects

export type TradeRow = { source: 'trade'; id: string; kind: 'buy' | 'sell'; date: string; time: string | null; stock: StockRef | null } & Effects

export type CashLogRow = CashRow | TradeRow

export type Balances = { THB: string; USD: string }

/** `GET /portfolios/{id}/cash`: the log newest first, with the balances now. */
export type CashRead = { balances: Balances; entries: CashLogRow[] }

/** What a delete answers and a restore takes back. */
export type CashSnapshot = CashEntry & { stock: StockRef | null }

/** A portfolio as the cash dialogs need it. */
export type CashPortfolio = { id: string; name: string; currency: CashCurrency | null }
