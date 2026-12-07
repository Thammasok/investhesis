import { and, asc, eq, sql } from 'drizzle-orm'
import { DEFAULT_PORTFOLIO_NAME, portfolioKey } from '@investhesis/domain'
import { syncHolding } from './holdings-writes.ts'
import type { DbOrTx } from '../../db/client.ts'
import { holdings, portfolios, shareTransactions, stocks } from '../../db/schema/index.ts'

export const TRANSACTION_PKEYS = ['share_transactions_pkey', 'share_transactions_id_user_id_key']

export type TransactionRow = typeof shareTransactions.$inferSelect

export type NewTransaction = {
  id?: string
  stockId: string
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

/**
 * Bridge until portfolios T-003 (ensureDefaultPortfolio): the investor's first portfolio by name,
 * or a new "Main" when they have none.
 */
export async function defaultPortfolioId(db: DbOrTx, userId: string): Promise<string> {
  const [first] = await db
    .select({ id: portfolios.id })
    .from(portfolios)
    .where(eq(portfolios.userId, userId))
    .orderBy(asc(portfolios.nameKey), asc(portfolios.id))
    .limit(1)
  if (first) return first.id
  const [made] = await db
    .insert(portfolios)
    .values({ userId, name: DEFAULT_PORTFOLIO_NAME, nameKey: portfolioKey(DEFAULT_PORTFOLIO_NAME) })
    .onConflictDoNothing()
    .returning({ id: portfolios.id })
  if (made) return made.id
  const [again] = await db.select({ id: portfolios.id }).from(portfolios).where(eq(portfolios.userId, userId)).limit(1)
  if (!again) throw new Error('default portfolio missing')
  return again.id
}

export async function insertEntry(db: DbOrTx, userId: string, row: NewTransaction): Promise<TransactionRow> {
  const portfolioId = await defaultPortfolioId(db, userId)
  const [saved] = await db.insert(shareTransactions).values({ ...row, portfolioId, userId }).returning()
  if (!saved) throw new Error('transaction insert returned no row')
  return saved
}

/** Puts a deleted entry back with its id and seq (Undo): seq is an identity column, so it needs OVERRIDING SYSTEM VALUE. */
export async function restoreEntry(
  db: DbOrTx,
  userId: string,
  row: NewTransaction & { id: string; seq: number; createdAt: Date; updatedAt: Date; openingBalance: boolean },
): Promise<TransactionRow> {
  const portfolioId = await defaultPortfolioId(db, userId)
  const result = await db.execute(sql`
    insert into app.share_transactions
      (id, user_id, stock_id, portfolio_id, seq, type, trade_date, trade_time, shares, price, fee, currency, note, opening_balance, created_at, updated_at)
    overriding system value
    values (${row.id}, ${userId}, ${row.stockId}, ${portfolioId}, ${row.seq}, ${row.type}, ${row.tradeDate}, ${row.tradeTime}, ${row.shares}, ${row.price}, ${row.fee}, ${row.currency}, ${row.note}, ${row.openingBalance}, ${row.createdAt.toISOString()}, ${row.updatedAt.toISOString()})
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
  lockStock,
  listEntries,
  findEntry,
  insertEntry,
  restoreEntry,
  updateEntry,
  deleteEntry,
  isHeldUnknown,
  syncHolding,
}
export type TransactionsRepo = typeof transactionsRepo
