import { and, eq } from 'drizzle-orm'
import type { DbOrTx } from '../../db/client.ts'
import { holdings, type CostCurrency } from '../../db/schema/index.ts'

/** Marks a stock held with no amounts. Amounts are written only by the transactions module (syncHolding). */
export async function upsertHeldUnknown(db: DbOrTx, userId: string, stockId: string, currency: CostCurrency): Promise<void> {
  await db
    .insert(holdings)
    .values({ stockId, userId, shares: null, averageCost: null, costCurrency: currency })
    .onConflictDoUpdate({
      target: holdings.stockId,
      set: { shares: null, averageCost: null, costCurrency: currency, updatedAt: new Date() },
      setWhere: eq(holdings.userId, userId),
    })
}

export async function deleteHolding(db: DbOrTx, userId: string, stockId: string): Promise<void> {
  await db.delete(holdings).where(and(eq(holdings.stockId, stockId), eq(holdings.userId, userId)))
}
