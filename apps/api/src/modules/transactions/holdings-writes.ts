import { and, eq, isNotNull, notInArray } from 'drizzle-orm'
import { holdingOfPosition, positionsOf, type PositionHolding, type Transaction } from '@investhesis/domain'
import type { DbOrTx } from '../../db/client.ts'
import { holdings, portfolioHoldings } from '../../db/schema/index.ts'

/**
 * Makes the total cache row equal the position of the log.
 * `holding` null means not held: the row goes, except a held-unknown row while the log is empty.
 */
async function syncHolding(
  tx: DbOrTx,
  userId: string,
  stockId: string,
  holding: PositionHolding | null,
  logIsEmpty: boolean,
): Promise<void> {
  if (holding === null) {
    const gone = and(eq(holdings.stockId, stockId), eq(holdings.userId, userId))
    await tx.delete(holdings).where(logIsEmpty ? and(gone, isNotNull(holdings.shares)) : gone)
    return
  }
  const value = { shares: holding.shares, averageCost: holding.averageCost, costCurrency: holding.costCurrency }
  await tx
    .insert(holdings)
    .values({ stockId, userId, ...value })
    .onConflictDoUpdate({ target: holdings.stockId, set: { ...value, updatedAt: new Date() }, setWhere: eq(holdings.userId, userId) })
}

/**
 * The only function that writes the position caches (portfolios ADR-001): `app.holdings` gets the
 * total of the log, `app.portfolio_holdings` one row per portfolio where the stock is held.
 * Call it in the same transaction as every write that touches the stock's log.
 */
export async function syncPositions(tx: DbOrTx, userId: string, stockId: string, log: readonly Transaction[]): Promise<void> {
  const { byPortfolio, total } = positionsOf(log)
  await syncHolding(tx, userId, stockId, holdingOfPosition(total), log.length === 0)

  const held: { portfolioId: string; value: PositionHolding }[] = []
  for (const [portfolioId, position] of byPortfolio) {
    const value = holdingOfPosition(position)
    if (value) held.push({ portfolioId, value })
  }
  const mine = and(eq(portfolioHoldings.userId, userId), eq(portfolioHoldings.stockId, stockId))
  await tx.delete(portfolioHoldings).where(held.length === 0 ? mine : and(mine, notInArray(portfolioHoldings.portfolioId, held.map((h) => h.portfolioId))))
  for (const { portfolioId, value } of held) {
    const row = { shares: value.shares, averageCost: value.averageCost, costCurrency: value.costCurrency }
    await tx
      .insert(portfolioHoldings)
      .values({ portfolioId, stockId, userId, ...row })
      .onConflictDoUpdate({ target: [portfolioHoldings.portfolioId, portfolioHoldings.stockId], set: { ...row, updatedAt: new Date() } })
  }
}
