import { sql } from 'drizzle-orm'
import type { DbOrTx } from '../../db/client.ts'

/**
 * One transaction-scoped lock per investor, taken by every write that changes the set, the names or the order of
 * their chains (value-chains ADR-203). Re-entrant inside one transaction, released at commit or rollback.
 */
export async function lockChains(tx: DbOrTx, userId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('chains:' || ${userId}::text, 0))`)
}
