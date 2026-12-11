import { sql } from 'drizzle-orm'
import type { DbOrTx } from '../../db/client.ts'

/**
 * One transaction-scoped lock per stock, taken by every write to its statements, periods and values
 * (financials ADR-007). Re-entrant inside one transaction, released at commit or rollback.
 */
export async function lockFinancials(tx: DbOrTx, stockId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('financials:' || ${stockId}::text, 0))`)
}
