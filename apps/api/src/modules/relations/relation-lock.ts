import { sql } from 'drizzle-orm'
import type { DbOrTx } from '../../db/client.ts'

/**
 * One transaction-scoped lock per investor, taken by every write that changes outside companies, relations or watch
 * points (stock-relations ADR-305). It is never held together with the chain lock except in that order: chains first.
 */
export async function lockRelations(tx: DbOrTx, userId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('relations:' || ${userId}::text, 0))`)
}
