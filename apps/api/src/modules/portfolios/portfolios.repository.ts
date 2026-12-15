import { and, asc, count, eq, sql } from 'drizzle-orm'
import { DEFAULT_PORTFOLIO_NAME, portfolioKey, type PortfolioCurrency } from '@investhesis/domain'
import type { DbOrTx } from '../../db/client.ts'
import { cashEntries, portfolios, shareTransactions } from '../../db/schema/index.ts'

export type PortfolioRow = typeof portfolios.$inferSelect

/** The investor's portfolio with this id, or undefined (another user's id is not found). */
export async function findOwnedPortfolio(db: DbOrTx, userId: string, id: string): Promise<PortfolioRow | undefined> {
  const [row] = await db.select().from(portfolios).where(and(eq(portfolios.id, id), eq(portfolios.userId, userId)))
  return row
}

export async function countPortfolios(db: DbOrTx, userId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(portfolios).where(eq(portfolios.userId, userId))
  return row?.n ?? 0
}

/** The investor's portfolios in name order (name_key, then id). */
export function listPortfolioRows(db: DbOrTx, userId: string): Promise<PortfolioRow[]> {
  return db.select().from(portfolios).where(eq(portfolios.userId, userId)).orderBy(asc(portfolios.nameKey), asc(portfolios.id))
}

/**
 * First trade without portfolios creates "Main" in the caller's transaction (FR-005, ADR-006).
 * Call under `lockPortfolios` so two first trades make one portfolio.
 */
export async function ensureDefaultPortfolio(db: DbOrTx, userId: string, currency: PortfolioCurrency | null): Promise<string> {
  const [made] = await db
    .insert(portfolios)
    .values({ userId, name: DEFAULT_PORTFOLIO_NAME, nameKey: portfolioKey(DEFAULT_PORTFOLIO_NAME), currency })
    .onConflictDoNothing()
    .returning({ id: portfolios.id })
  if (made) return made.id
  const [again] = await listPortfolioRows(db, userId)
  if (!again) throw new Error('default portfolio missing')
  return again.id
}

export type PortfolioSummaryRow = PortfolioRow & {
  heldStocks: number
  transactions: number
  costUsd: string | null
  costThb: string | null
  cashThb: string
  cashUsd: string
}

/**
 * Every portfolio with its counts and the cost basis per currency (sum of shares x average cost of the
 * held cache rows, 2 places half up), in name order. numeric math is exact; nothing goes through a float.
 */
/**
 * A portfolio's cash in one currency, 4 places: its cash entries (a conversion takes what it paid and, in the other
 * currency, adds what it received), plus its trades (a buy costs round(shares x price, 4) and the fee, a sell brings that less the fee).
 * Same rule as the domain's `cashLedger`.
 */
const cashOf = (cur: 'THB' | 'USD', other: 'THB' | 'USD') => sql`round(
  coalesce((select sum(case when c.kind in ('withdrawal', 'conversion') then -c.amount else c.amount end)
            from app.cash_entries c where c.portfolio_id = p.id and c.user_id = p.user_id and c.currency = ${cur}), 0)
  + coalesce((select sum(c.amount_received)
              from app.cash_entries c where c.portfolio_id = p.id and c.user_id = p.user_id and c.kind = 'conversion' and c.currency = ${other}), 0)
  + coalesce((select sum(case when t.type = 'sell' then round(t.shares * t.price, 4) - coalesce(t.fee, 0)
                              else -(round(t.shares * t.price, 4) + coalesce(t.fee, 0)) end)
              from app.share_transactions t where t.portfolio_id = p.id and t.user_id = p.user_id and t.currency = ${cur}), 0)
, 4)::text`

export async function listPortfolioSummaries(db: DbOrTx, userId: string): Promise<PortfolioSummaryRow[]> {
  const { rows } = await db.execute<{
    id: string
    user_id: string
    name: string
    name_key: string
    description: string | null
    currency: 'USD' | 'THB' | null
    created_at: Date
    updated_at: Date
    held_stocks: number
    transactions: number
    cost_usd: string | null
    cost_thb: string | null
    cash_thb: string
    cash_usd: string
  }>(sql`
    select p.id, p.user_id, p.name, p.name_key, p.description, p.currency, p.created_at, p.updated_at,
      (select count(*)::int from app.portfolio_holdings h where h.portfolio_id = p.id and h.user_id = p.user_id) as held_stocks,
      (select count(*)::int from app.share_transactions t where t.portfolio_id = p.id and t.user_id = p.user_id) as transactions,
      (select round(sum(h.shares * h.average_cost), 2)::text from app.portfolio_holdings h where h.portfolio_id = p.id and h.user_id = p.user_id and h.cost_currency = 'USD') as cost_usd,
      (select round(sum(h.shares * h.average_cost), 2)::text from app.portfolio_holdings h where h.portfolio_id = p.id and h.user_id = p.user_id and h.cost_currency = 'THB') as cost_thb,
      ${cashOf('THB', 'USD')} as cash_thb,
      ${cashOf('USD', 'THB')} as cash_usd
    from app.portfolios p
    where p.user_id = ${userId}
    order by p.name_key, p.id`)
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    name: r.name,
    nameKey: r.name_key,
    description: r.description,
    currency: r.currency,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
    heldStocks: r.held_stocks,
    transactions: r.transactions,
    costUsd: r.cost_usd,
    costThb: r.cost_thb,
    cashThb: r.cash_thb,
    cashUsd: r.cash_usd,
  }))
}

export async function insertPortfolio(
  db: DbOrTx,
  row: { id?: string; userId: string; name: string; nameKey: string; description: string | null; currency: PortfolioCurrency | null; createdAt?: Date; updatedAt?: Date },
): Promise<void> {
  await db.insert(portfolios).values(row)
}

export async function updatePortfolio(
  db: DbOrTx,
  userId: string,
  id: string,
  changes: { name?: string; nameKey?: string; description?: string | null; currency?: PortfolioCurrency },
): Promise<void> {
  await db
    .update(portfolios)
    .set({ ...changes, updatedAt: new Date() })
    .where(and(eq(portfolios.id, id), eq(portfolios.userId, userId)))
}

export async function deletePortfolio(db: DbOrTx, userId: string, id: string): Promise<void> {
  await db.delete(portfolios).where(and(eq(portfolios.id, id), eq(portfolios.userId, userId)))
}

export async function countCashEntriesIn(db: DbOrTx, userId: string, id: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(cashEntries)
    .where(and(eq(cashEntries.userId, userId), eq(cashEntries.portfolioId, id)))
  return row?.n ?? 0
}

export async function countTransactionsIn(db: DbOrTx, userId: string, id: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(shareTransactions)
    .where(and(eq(shareTransactions.userId, userId), eq(shareTransactions.portfolioId, id)))
  return row?.n ?? 0
}

/** The stocks with at least one entry in the portfolio, in id order. */
export async function stockIdsIn(db: DbOrTx, userId: string, id: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ stockId: shareTransactions.stockId })
    .from(shareTransactions)
    .where(and(eq(shareTransactions.userId, userId), eq(shareTransactions.portfolioId, id)))
    .orderBy(asc(shareTransactions.stockId))
  return rows.map((r) => r.stockId)
}

/** Locks the stock rows in id order, so a move never interleaves with a trade write. */
export async function lockStockRows(db: DbOrTx, userId: string, stockIds: string[]): Promise<void> {
  if (stockIds.length === 0) return
  await db.execute(sql`select id from app.stocks where user_id = ${userId} and id in (${sql.join(stockIds.map((id) => sql`${id}::uuid`), sql`, `)}) order by id for update`)
}

/** Points every entry of `from` at `to`; answers how many moved. */
export async function moveEntries(db: DbOrTx, userId: string, from: string, to: string): Promise<number> {
  const moved = await db
    .update(shareTransactions)
    .set({ portfolioId: to })
    .where(and(eq(shareTransactions.userId, userId), eq(shareTransactions.portfolioId, from)))
    .returning({ id: shareTransactions.id })
  return moved.length
}

export const portfoliosRepo = {
  findOwnedPortfolio,
  countPortfolios,
  listPortfolioRows,
  listPortfolioSummaries,
  insertPortfolio,
  updatePortfolio,
  deletePortfolio,
  countTransactionsIn,
  countCashEntriesIn,
  stockIdsIn,
  lockStockRows,
  moveEntries,
}
export type PortfoliosRepo = typeof portfoliosRepo
