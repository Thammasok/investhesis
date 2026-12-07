import { and, asc, count, eq, sql } from 'drizzle-orm'
import { DEFAULT_PORTFOLIO_NAME, portfolioKey } from '@investhesis/domain'
import type { DbOrTx } from '../../db/client.ts'
import { portfolios } from '../../db/schema/index.ts'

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
export async function ensureDefaultPortfolio(db: DbOrTx, userId: string): Promise<string> {
  const [made] = await db
    .insert(portfolios)
    .values({ userId, name: DEFAULT_PORTFOLIO_NAME, nameKey: portfolioKey(DEFAULT_PORTFOLIO_NAME) })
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
}

/**
 * Every portfolio with its counts and the cost basis per currency (sum of shares x average cost of the
 * held cache rows, 2 places half up), in name order. numeric math is exact; nothing goes through a float.
 */
export async function listPortfolioSummaries(db: DbOrTx, userId: string): Promise<PortfolioSummaryRow[]> {
  const { rows } = await db.execute<{
    id: string
    user_id: string
    name: string
    name_key: string
    description: string | null
    created_at: Date
    updated_at: Date
    held_stocks: number
    transactions: number
    cost_usd: string | null
    cost_thb: string | null
  }>(sql`
    select p.id, p.user_id, p.name, p.name_key, p.description, p.created_at, p.updated_at,
      (select count(*)::int from app.portfolio_holdings h where h.portfolio_id = p.id and h.user_id = p.user_id) as held_stocks,
      (select count(*)::int from app.share_transactions t where t.portfolio_id = p.id and t.user_id = p.user_id) as transactions,
      (select round(sum(h.shares * h.average_cost), 2)::text from app.portfolio_holdings h where h.portfolio_id = p.id and h.user_id = p.user_id and h.cost_currency = 'USD') as cost_usd,
      (select round(sum(h.shares * h.average_cost), 2)::text from app.portfolio_holdings h where h.portfolio_id = p.id and h.user_id = p.user_id and h.cost_currency = 'THB') as cost_thb
    from app.portfolios p
    where p.user_id = ${userId}
    order by p.name_key, p.id`)
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    name: r.name,
    nameKey: r.name_key,
    description: r.description,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
    heldStocks: r.held_stocks,
    transactions: r.transactions,
    costUsd: r.cost_usd,
    costThb: r.cost_thb,
  }))
}
