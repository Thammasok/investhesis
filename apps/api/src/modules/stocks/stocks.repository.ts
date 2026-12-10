import { and, eq, getTableColumns, inArray, or, sql, type SQL } from 'drizzle-orm'
import type { DbOrTx } from '../../db/client.ts'
import { stocks, type CostCurrency, type LensSource } from '../../db/schema/index.ts'

export const STOCK_UNIQUE = 'stocks_user_market_ticker'

export type HoldingRow = { shares: string | null; averageCost: string | null; costCurrency: CostCurrency }
export type StockChainRow = { chainId: string; name: string; order: number; position: 'Upstream' | 'Midstream' | 'Downstream' | 'Integrated' | null }
export type StockPortfolioRow = { portfolioId: string; shares: string; averageCost: string; costCurrency: CostCurrency }
export type StockRow = Omit<typeof stocks.$inferSelect, 'userId'> & { listIds: string[]; holding: HoldingRow | null; chains: StockChainRow[]; portfolios: StockPortfolioRow[]; ceoStyle: string | null }
export type NewStock = Omit<typeof stocks.$inferInsert, 'userId' | 'createdAt' | 'updatedAt'>
export type StockChanges = Partial<Omit<typeof stocks.$inferInsert, 'id' | 'userId' | 'market' | 'ticker' | 'currency' | 'createdAt'>> & {
  lensSources?: Record<string, LensSource>
}

const listIds = sql<string[]>`coalesce((select array_agg(ls.list_id::text order by ls.list_id) from app.list_stocks ls where ls.stock_id = ${stocks.id} and ls.user_id = ${stocks.userId}), '{}')`

// numeric goes through ::text so the JSON carries exact decimal strings, never a float.
const holding = sql<HoldingRow | null>`(select json_build_object('shares', h.shares::text, 'averageCost', h.average_cost::text, 'costCurrency', h.cost_currency) from app.holdings h where h.stock_id = ${stocks.id} and h.user_id = ${stocks.userId})`

// Held portfolios only, in portfolio name order: one indexed sub-select per stock (portfolios ADR-001).
const portfolioPositions = sql<StockPortfolioRow[]>`coalesce((select json_agg(json_build_object('portfolioId', ph.portfolio_id, 'shares', ph.shares::text, 'averageCost', ph.average_cost::text, 'costCurrency', ph.cost_currency) order by p.name_key, p.id) from app.portfolio_holdings ph join app.portfolios p on p.id = ph.portfolio_id and p.user_id = ph.user_id where ph.stock_id = "stocks"."id" and ph.user_id = "stocks"."user_id"), '[]'::json)`

// One aggregate per stock, in chain order (value-chains ADR-206).
const chains = sql<StockChainRow[]>`coalesce((select json_agg(json_build_object('chainId', cs.chain_id, 'name', c.name, 'order', c.sort_order, 'position', cs.position) order by c.sort_order) from app.chain_stocks cs join app.chains c on c.id = cs.chain_id and c.user_id = cs.user_id where cs.stock_id = "stocks"."id"), '[]'::json)`

// CEO Style ADR-003: the latest year's style, one indexed sub-select per stock (ceo_years (stock_id, year)).
const ceoStyle = sql<string | null>`(select cy.style from app.ceo_years cy where cy.stock_id = "stocks"."id" and cy.user_id = "stocks"."user_id" order by cy.year desc limit 1)`

const { userId: _userId, ...stockColumns } = getTableColumns(stocks)
const columns = { ...stockColumns, listIds, holding, chains, portfolios: portfolioPositions, ceoStyle }

const byTicker = sql`${stocks.ticker} collate "C"`

export async function findOwnedStock(db: DbOrTx, userId: string, id: string): Promise<StockRow | undefined> {
  const [row] = await db.select(columns).from(stocks).where(and(eq(stocks.id, id), eq(stocks.userId, userId)))
  return row
}

export async function listOwnedStocks(db: DbOrTx, userId: string, listId?: string): Promise<StockRow[]> {
  const where: SQL[] = [eq(stocks.userId, userId)]
  if (listId) {
    where.push(
      sql`exists (select 1 from app.list_stocks m where m.stock_id = ${stocks.id} and m.user_id = ${stocks.userId} and m.list_id = ${listId})`,
    )
  }
  const rows = await db.select(columns).from(stocks).where(and(...where)).orderBy(byTicker, stocks.market)
  return rows
}

/** Inserts one stock; a duplicate (market, ticker) surfaces as a pg error on STOCK_UNIQUE. */
export async function insertStock(db: DbOrTx, userId: string, row: NewStock): Promise<void> {
  await db.insert(stocks).values({ ...row, userId })
}

/** Bulk insert for import: pairs the user already has (or repeats within `rows`) are skipped. Returns the new rows. */
export async function insertMany(db: DbOrTx, userId: string, rows: readonly NewStock[]): Promise<StockRow[]> {
  if (rows.length === 0) return []
  const inserted = await db
    .insert(stocks)
    .values(rows.map((r) => ({ ...r, userId })))
    .onConflictDoNothing({ target: [stocks.userId, stocks.market, stocks.ticker] })
    .returning({ id: stocks.id })
  if (inserted.length === 0) return []
  const found = await db
    .select(columns)
    .from(stocks)
    .where(and(eq(stocks.userId, userId), inArray(stocks.id, inserted.map((r) => r.id))))
  return found
}

export async function findByMarketTickers(
  db: DbOrTx,
  userId: string,
  pairs: readonly { market: string; ticker: string }[],
  opts: { lock?: boolean } = {},
): Promise<StockRow[]> {
  if (pairs.length === 0) return []
  const match = or(...pairs.map((p) => and(eq(stocks.market, p.market), eq(stocks.ticker, p.ticker))))
  const query = db.select(columns).from(stocks).where(and(eq(stocks.userId, userId), match))
  return await (opts.lock ? query.for('update') : query)
}

export async function findIdByMarketTicker(db: DbOrTx, userId: string, market: string, ticker: string): Promise<string | undefined> {
  const [row] = await db
    .select({ id: stocks.id })
    .from(stocks)
    .where(and(eq(stocks.userId, userId), eq(stocks.market, market), eq(stocks.ticker, ticker)))
  return row?.id
}

/** Sets `updated_at` itself (no trigger). Returns undefined when the stock is not the user's. */
export async function updateStock(db: DbOrTx, userId: string, id: string, changes: StockChanges): Promise<StockRow | undefined> {
  const rows = await db
    .update(stocks)
    .set({ ...changes, updatedAt: new Date() })
    .where(and(eq(stocks.id, id), eq(stocks.userId, userId)))
    .returning({ id: stocks.id })
  return rows.length === 0 ? undefined : findOwnedStock(db, userId, id)
}

/** Favorite stocks ADR-001/002: writes only the flag and leaves `updated_at` alone. Undefined when the stock is not the user's. */
export async function setFavorite(db: DbOrTx, userId: string, id: string, value: boolean): Promise<{ id: string; favorite: boolean } | undefined> {
  const [row] = await db
    .update(stocks)
    .set({ favorite: value })
    .where(and(eq(stocks.id, id), eq(stocks.userId, userId)))
    .returning({ id: stocks.id, favorite: stocks.favorite })
  return row
}

/** Moves `updated_at` only (a membership change counts as a stock write). */
export async function touchStock(db: DbOrTx, userId: string, id: string): Promise<void> {
  await db.update(stocks).set({ updatedAt: new Date() }).where(and(eq(stocks.id, id), eq(stocks.userId, userId)))
}

/** Memberships go with the stock (cascade); lists are never touched. */
export async function deleteStock(db: DbOrTx, userId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(stocks)
    .where(and(eq(stocks.id, id), eq(stocks.userId, userId)))
    .returning({ id: stocks.id })
  return rows.length > 0
}



