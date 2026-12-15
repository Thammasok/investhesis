import { cashLedger, firstNegativeCash, type CashEntry, type CashTrade, type LedgerRow } from '@investhesis/domain'
import type { DbOrTx } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { listEntries, listTrades, type CashRow, type TradeRow } from './cash.repository.ts'

export const toEntry = (row: CashRow): CashEntry => ({
  id: row.id,
  portfolioId: row.portfolioId,
  kind: row.kind,
  date: row.entryDate,
  time: row.entryTime === null ? null : row.entryTime.slice(0, 5),
  currency: row.currency,
  amount: row.amount,
  rate: row.rate,
  amountReceived: row.amountReceived,
  stockId: row.stockId,
  note: row.note,
  seq: row.seq,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

export type TradeWithId = CashTrade & { id: string; stockId: string }

export const toTrade = (row: TradeRow): TradeWithId => ({
  id: row.id,
  stockId: row.stockId,
  type: row.type,
  date: row.tradeDate,
  time: row.tradeTime === null ? null : row.tradeTime.slice(0, 5),
  shares: row.shares,
  price: row.price,
  fee: row.fee,
  currency: row.currency,
  seq: row.seq,
})

export type Ledger = LedgerRow<CashEntry, TradeWithId>[]

export async function ledgerOf(db: DbOrTx, userId: string, portfolioId: string): Promise<Ledger> {
  const [entries, trades] = await Promise.all([listEntries(db, userId, portfolioId), listTrades(db, userId, portfolioId)])
  return cashLedger(entries.map(toEntry), trades.map(toTrade))
}

export const balancesOf = (ledger: Ledger): { THB: string; USD: string } => {
  const last = ledger[ledger.length - 1]
  return { THB: last?.balanceThb ?? '0.0000', USD: last?.balanceUsd ?? '0.0000' }
}

/**
 * The balance rule (FR-006): after the write, no currency of any named portfolio is below zero at any point of its
 * merged log, else 409 `insufficient_cash` with the first negative date and the deepest shortfall. Call inside the
 * write's transaction, after the write: the throw rolls it back. Returns each portfolio's ledger.
 */
export async function assertCash(tx: DbOrTx, userId: string, portfolioIds: string[], extra: Record<string, unknown> = {}): Promise<Map<string, Ledger>> {
  const out = new Map<string, Ledger>()
  for (const portfolioId of new Set(portfolioIds)) {
    const ledger = await ledgerOf(tx, userId, portfolioId)
    const negative = firstNegativeCash(ledger)
    if (negative !== null) {
      throw new AppError({ status: 409, code: 'insufficient_cash', extensions: { portfolioId, currency: negative.currency, date: negative.date, missing: negative.missing, ...extra } })
    }
    out.set(portfolioId, ledger)
  }
  return out
}
