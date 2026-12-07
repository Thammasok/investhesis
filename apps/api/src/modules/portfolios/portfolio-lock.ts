import { sql } from 'drizzle-orm'
import type { DbOrTx } from '../../db/client.ts'

/**
 * One transaction-scoped lock per investor, taken by every write that creates, renames, deletes or
 * moves portfolios, and by transaction writes that name a portfolio (portfolios ADR-005). Lock order:
 * chains, relations, portfolios, then stock rows in id order. Re-entrant inside one transaction.
 */
export async function lockPortfolios(tx: DbOrTx, userId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('portfolios:' || ${userId}::text, 0))`)
}
