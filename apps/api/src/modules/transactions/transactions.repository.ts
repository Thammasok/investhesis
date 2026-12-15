import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { syncPositions } from './holdings-writes.ts'
import type { DbOrTx } from '../../db/client.ts'
import { holdings, shareTransactions, stocks } from '../../db/schema/index.ts'

export const TRANSACTION_PKEYS = ['share_transactions_pkey', 'share_transactions_id_user_id_key']

export type TransactionRow = typeof shareTransactions.$inferSelect

export type NewTransaction = {
  id?: string
  stockId: string
  portfolioId: string
  type: 'buy' | 'sell'
  tradeDate: string
  tradeTime: string | null
  shares: string
  price: string
  fee: string | null
  currency: 'USD' | 'THB'
  note: string | null
  openingBalance?: boolean
  createdAt?: Date
  updatedAt?: Date
}

export type TransactionChanges = Partial<Omit<NewTransaction, 'id' | 'stockId' | 'createdAt' | 'openingBalance'>> & { updatedAt: Date }

/** Locks the user's stock row so two writes to one stock run one after the other. Undefined when not owned. */
export async function lockStock(tx: DbOrTx, userId: string, stockId: string): Promise<{ currency: 'USD' | 'THB' } | undefined> {
  const [row] = await tx
    .select({ currency: stocks.currency })
    .from(stocks)
    .where(and(eq(stocks.id, stockId), eq(stocks.userId, userId)))
    .for('update')
  return row ? { currency: row.currency as 'USD' | 'THB' } : undefined
}

/** The portfolios that hold at least one trade of the stock. */
export async function portfolioIdsOfStock(db: DbOrTx, userId: string, stockId: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ id: shareTransactions.portfolioId })
    .from(shareTransactions)
    .where(and(eq(shareTransactions.userId, userId), eq(shareTransactions.stockId, stockId)))
  return rows.map((r) => r.id)
}

export async function stockExists(db: DbOrTx, userId: string, stockId: string): Promise<boolean> {
  const [row] = await db.select({ id: stocks.id }).from(stocks).where(and(eq(stocks.id, stockId), eq(stocks.userId, userId)))
  return row !== undefined
}

export function listEntries(db: DbOrTx, userId: string, stockId: string): Promise<TransactionRow[]> {
  return db
    .select()
    .from(shareTransactions)
    .where(and(eq(shareTransactions.userId, userId), eq(shareTransactions.stockId, stockId)))
    .orderBy(asc(shareTransactions.tradeDate), asc(shareTransactions.seq))
}

export type PortfolioEntryRow = {
  entry: TransactionRow
  stock: { id: string; ticker: string; name: string; market: string }
}

/** Every trade of one portfolio across stocks, newest first (date, time with none last, seq). */
export async function listEntriesForPortfolio(db: DbOrTx, userId: string, portfolioId: string): Promise<PortfolioEntryRow[]> {
  const rows = await db
    .select({
      entry: shareTransactions,
      stock: { id: stocks.id, ticker: stocks.ticker, name: stocks.name, market: stocks.market },
    })
    .from(shareTransactions)
    .innerJoin(stocks, and(eq(stocks.id, shareTransactions.stockId), eq(stocks.userId, shareTransactions.userId)))
    .where(and(eq(shareTransactions.userId, userId), eq(shareTransactions.portfolioId, portfolioId)))
    .orderBy(desc(shareTransactions.tradeDate), sql`${shareTransactions.tradeTime} desc nulls last`, desc(shareTransactions.seq))
  return rows
}

/** Every entry of the user for the backup: by stock id, then chronological. */
export function listEntriesForUser(db: DbOrTx, userId: string): Promise<TransactionRow[]> {
  return db
    .select()
    .from(shareTransactions)
    .where(eq(shareTransactions.userId, userId))
    .orderBy(asc(shareTransactions.stockId), asc(shareTransactions.tradeDate), asc(shareTransactions.seq))
}

export async function findEntry(db: DbOrTx, userId: string, stockId: string, id: string): Promise<TransactionRow | undefined> {
  const [row] = await db
    .select()
    .from(shareTransactions)
    .where(and(eq(shareTransactions.userId, userId), eq(shareTransactions.stockId, stockId), eq(shareTransactions.id, id)))
  return row
}

export async function insertEntry(db: DbOrTx, userId: string, row: NewTransaction): Promise<TransactionRow> {
  const [saved] = await db.insert(shareTransactions).values({ ...row, userId }).returning()
  if (!saved) throw new Error('transaction insert returned no row')
  return saved
}

/** Puts a deleted entry back with its id and seq (Undo): seq is an identity column, so it needs OVERRIDING SYSTEM VALUE. */
export async function restoreEntry(
  db: DbOrTx,
  userId: string,
  row: NewTransaction & { id: string; seq: number; createdAt: Date; updatedAt: Date; openingBalance: boolean },
): Promise<TransactionRow> {
  const result = await db.execute(sql`
    insert into app.share_transactions
      (id, user_id, stock_id, portfolio_id, seq, type, trade_date, trade_time, shares, price, fee, currency, note, opening_balance, created_at, updated_at)
    overriding system value
    values (${row.id}, ${userId}, ${row.stockId}, ${row.portfolioId}, ${row.seq}, ${row.type}, ${row.tradeDate}, ${row.tradeTime}, ${row.shares}, ${row.price}, ${row.fee}, ${row.currency}, ${row.note}, ${row.openingBalance}, ${row.createdAt.toISOString()}, ${row.updatedAt.toISOString()})
    returning id`)
  if (result.rows.length === 0) throw new Error('transaction restore returned no row')
  const saved = await findEntry(db, userId, row.stockId, row.id)
  if (!saved) throw new Error('transaction restore not found')
  return saved
}

export async function updateEntry(
  db: DbOrTx,
  userId: string,
  stockId: string,
  id: string,
  changes: TransactionChanges,
): Promise<TransactionRow | undefined> {
  const [row] = await db
    .update(shareTransactions)
    .set(changes)
    .where(and(eq(shareTransactions.userId, userId), eq(shareTransactions.stockId, stockId), eq(shareTransactions.id, id)))
    .returning()
  return row
}

export async function deleteEntry(db: DbOrTx, userId: string, stockId: string, id: string): Promise<TransactionRow | undefined> {
  const [row] = await db
    .delete(shareTransactions)
    .where(and(eq(shareTransactions.userId, userId), eq(shareTransactions.stockId, stockId), eq(shareTransactions.id, id)))
    .returning()
  return row
}

/** True when the stock is marked held with no amounts. */
export async function isHeldUnknown(db: DbOrTx, userId: string, stockId: string): Promise<boolean> {
  const [row] = await db
    .select({ shares: holdings.shares })
    .from(holdings)
    .where(and(eq(holdings.stockId, stockId), eq(holdings.userId, userId)))
  return row !== undefined && row.shares === null
}

export const transactionsRepo = {
  stockExists,
  portfolioIdsOfStock,
  lockStock,
  listEntries,
  listEntriesForPortfolio,
  findEntry,
  insertEntry,
  restoreEntry,
  updateEntry,
  deleteEntry,
  isHeldUnknown,
  syncPositions,
}
export type TransactionsRepo = typeof transactionsRepo
