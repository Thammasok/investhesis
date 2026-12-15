import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import type { DbOrTx } from '../../db/client.ts'
import { cashEntries, shareTransactions, stocks } from '../../db/schema/index.ts'

export type CashRow = typeof cashEntries.$inferSelect
export type TradeRow = typeof shareTransactions.$inferSelect

export type NewCash = {
  id?: string
  seq?: number
  portfolioId: string
  kind: CashRow['kind']
  entryDate: string
  entryTime: string | null
  currency: 'USD' | 'THB'
  amount: string
  rate: string | null
  amountReceived: string | null
  stockId: string | null
  note: string | null
  createdAt: Date
  updatedAt: Date
}
export type CashChanges = Partial<Omit<NewCash, 'id' | 'seq' | 'portfolioId' | 'kind' | 'createdAt'>> & { updatedAt: Date }

export const CASH_PKEYS = ['cash_entries_pkey', 'cash_entries_id_user_id_key']

const mine = (userId: string, portfolioId: string) => and(eq(cashEntries.userId, userId), eq(cashEntries.portfolioId, portfolioId))

export function listEntries(db: DbOrTx, userId: string, portfolioId: string): Promise<CashRow[]> {
  return db.select().from(cashEntries).where(mine(userId, portfolioId)).orderBy(asc(cashEntries.seq))
}

/** Every trade of the portfolio, for the merged log (the ledger orders them). */
export function listTrades(db: DbOrTx, userId: string, portfolioId: string): Promise<TradeRow[]> {
  return db
    .select()
    .from(shareTransactions)
    .where(and(eq(shareTransactions.userId, userId), eq(shareTransactions.portfolioId, portfolioId)))
}

/** Every cash entry of the user for the backup: by portfolio, then in the log's order (date, time with none first, seq). */
export function listEntriesForUser(db: DbOrTx, userId: string): Promise<CashRow[]> {
  return db
    .select()
    .from(cashEntries)
    .where(eq(cashEntries.userId, userId))
    .orderBy(asc(cashEntries.portfolioId), asc(cashEntries.entryDate), sql`${cashEntries.entryTime} asc nulls first`, asc(cashEntries.seq))
}

export async function countEntries(db: DbOrTx, userId: string, portfolioId: string): Promise<number> {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(cashEntries).where(mine(userId, portfolioId))
  return row?.n ?? 0
}

export async function findEntry(db: DbOrTx, userId: string, portfolioId: string, id: string): Promise<CashRow | undefined> {
  const [row] = await db.select().from(cashEntries).where(and(mine(userId, portfolioId), eq(cashEntries.id, id)))
  return row
}

export async function insertEntry(db: DbOrTx, userId: string, row: NewCash): Promise<CashRow> {
  const [saved] = await db.insert(cashEntries).values({ ...row, userId }).returning()
  if (!saved) throw new Error('cash insert returned no row')
  return saved
}

/** Puts a deleted entry back with its id and seq (Undo): seq is an identity column, so it needs OVERRIDING SYSTEM VALUE. */
export async function restoreEntry(db: DbOrTx, userId: string, row: NewCash & { id: string; seq: number }): Promise<CashRow> {
  await db.execute(sql`
    insert into app.cash_entries
      (id, user_id, portfolio_id, seq, kind, entry_date, entry_time, currency, amount, rate, amount_received, stock_id, note, created_at, updated_at)
    overriding system value
    values (${row.id}, ${userId}, ${row.portfolioId}, ${row.seq}, ${row.kind}, ${row.entryDate}, ${row.entryTime}, ${row.currency}, ${row.amount},
            ${row.rate}, ${row.amountReceived}, ${row.stockId}, ${row.note}, ${row.createdAt.toISOString()}, ${row.updatedAt.toISOString()})`)
  const saved = await findEntry(db, userId, row.portfolioId, row.id)
  if (!saved) throw new Error('cash restore not found')
  return saved
}

export async function updateEntry(db: DbOrTx, userId: string, portfolioId: string, id: string, changes: CashChanges): Promise<CashRow | undefined> {
  const [row] = await db.update(cashEntries).set(changes).where(and(mine(userId, portfolioId), eq(cashEntries.id, id))).returning()
  return row
}

export async function deleteEntry(db: DbOrTx, userId: string, portfolioId: string, id: string): Promise<CashRow | undefined> {
  const [row] = await db.delete(cashEntries).where(and(mine(userId, portfolioId), eq(cashEntries.id, id))).returning()
  return row
}

export type StockRef = { id: string; ticker: string; name: string; market: string }

/** The investor's own stocks among `ids`, as the references a log row carries. */
export async function stockRefs(db: DbOrTx, userId: string, ids: string[]): Promise<Map<string, StockRef>> {
  if (ids.length === 0) return new Map()
  const rows = await db
    .select({ id: stocks.id, ticker: stocks.ticker, name: stocks.name, market: stocks.market })
    .from(stocks)
    .where(and(eq(stocks.userId, userId), inArray(stocks.id, ids)))
  return new Map(rows.map((r) => [r.id, r]))
}

/** True when the portfolio holds or has held the stock: it has at least one trade of it. */
export async function stockTradedIn(db: DbOrTx, userId: string, portfolioId: string, stockId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: shareTransactions.id })
    .from(shareTransactions)
    .where(and(eq(shareTransactions.userId, userId), eq(shareTransactions.portfolioId, portfolioId), eq(shareTransactions.stockId, stockId)))
    .limit(1)
  return row !== undefined
}

export const cashRepo = {
  listEntries,
  listTrades,
  listEntriesForUser,
  countEntries,
  findEntry,
  insertEntry,
  restoreEntry,
  updateEntry,
  deleteEntry,
  stockRefs,
  stockTradedIn,
}
export type CashRepo = typeof cashRepo
