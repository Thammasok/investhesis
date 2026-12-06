import { and, eq, isNotNull } from 'drizzle-orm'
import type { PositionHolding } from '@investhesis/domain'
import type { DbOrTx } from '../../db/client.ts'
import { holdings } from '../../db/schema/index.ts'

/**
 * The only function that writes holdings amounts: makes the cache row equal the position of the log.
 * `holding` null means not held: the row goes, except a held-unknown row while the log is empty.
 */
export async function syncHolding(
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

