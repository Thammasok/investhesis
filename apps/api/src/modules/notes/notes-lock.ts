import { sql } from 'drizzle-orm'
import type { DbOrTx } from '../../db/client.ts'

/**
 * One transaction-scoped lock per investor, taken by create and restore so the per-stock and per-investor
 * note limits hold under parallel writes (stock-notes design). Released at commit or rollback.
 */
export async function lockNotes(tx: DbOrTx, userId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('notes:' || ${userId}::text, 0))`)
}
