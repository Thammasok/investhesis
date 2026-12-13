import { and, asc, eq, sql } from 'drizzle-orm'
import type { AiCheckStatus, AiProvider } from '@investhesis/domain'
import type { Db, DbOrTx } from '../../db/client.ts'
import { aiConnections } from '../../db/schema/index.ts'

export type ConnectionRow = typeof aiConnections.$inferSelect

export type KeyBox = { ciphertext: Buffer; nonce: Buffer; version: number; hint: string }

/** One transaction-scoped lock per investor so save, active switch and delete cannot interleave. */
export async function lockConnections(tx: DbOrTx, userId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('ai-connections:' || ${userId}::text, 0))`)
}

export async function listForUser(db: DbOrTx, userId: string): Promise<ConnectionRow[]> {
  const rows = await db.select().from(aiConnections).where(eq(aiConnections.userId, userId)).orderBy(asc(aiConnections.createdAt))
  return rows
}

export async function find(db: DbOrTx, userId: string, provider: AiProvider): Promise<ConnectionRow | undefined> {
  const [row] = await db
    .select()
    .from(aiConnections)
    .where(and(eq(aiConnections.userId, userId), eq(aiConnections.provider, provider)))
  return row
}

export async function findActive(db: DbOrTx, userId: string): Promise<ConnectionRow | undefined> {
  const [row] = await db
    .select()
    .from(aiConnections)
    .where(and(eq(aiConnections.userId, userId), eq(aiConnections.isActive, true)))
  return row
}

/**
 * Inserts or updates the (user, provider) row and clears its check. A new row is active only when the
 * investor has no other saved connection. Without `box` the saved key stays; if the row is gone then, `undefined`.
 */
export async function upsert(
  tx: DbOrTx,
  userId: string,
  provider: AiProvider,
  model: string,
  box: KeyBox | undefined,
): Promise<ConnectionRow | undefined> {
  const existing = await find(tx, userId, provider)
  const key = box && {
    keyCiphertext: box.ciphertext,
    keyNonce: box.nonce,
    keyVersion: box.version,
    keyHint: box.hint,
  }
  if (existing) {
    const [row] = await tx
      .update(aiConnections)
      .set({ model, ...key, checkStatus: null, checkedAt: null, updatedAt: sql`now()` })
      .where(eq(aiConnections.id, existing.id))
      .returning()
    return row
  }
  if (!key) return undefined
  const [others] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(aiConnections)
    .where(eq(aiConnections.userId, userId))
  const [row] = await tx
    .insert(aiConnections)
    .values({ userId, provider, model, ...key, isActive: (others?.n ?? 0) === 0 })
    .returning()
  return row
}

/** Saves a check result; `undefined` when the row was removed meanwhile. */
export async function saveCheck(
  db: DbOrTx,
  userId: string,
  provider: AiProvider,
  status: AiCheckStatus,
  checkedAt: Date,
): Promise<ConnectionRow | undefined> {
  const [row] = await db
    .update(aiConnections)
    .set({ checkStatus: status, checkedAt })
    .where(and(eq(aiConnections.userId, userId), eq(aiConnections.provider, provider)))
    .returning()
  return row
}

/** Clears the investor's active flag and sets it on `provider`; false when that provider is not saved. */
export async function setActive(tx: DbOrTx, userId: string, provider: AiProvider): Promise<boolean> {
  if (!(await find(tx, userId, provider))) return false
  await tx.update(aiConnections).set({ isActive: false }).where(and(eq(aiConnections.userId, userId), eq(aiConnections.isActive, true)))
  await tx.update(aiConnections).set({ isActive: true }).where(and(eq(aiConnections.userId, userId), eq(aiConnections.provider, provider)))
  return true
}

export async function remove(tx: DbOrTx, userId: string, provider: AiProvider): Promise<void> {
  await tx.delete(aiConnections).where(and(eq(aiConnections.userId, userId), eq(aiConnections.provider, provider)))
}

export type AiConnectionsRepo = {
  lockConnections: typeof lockConnections
  listForUser: typeof listForUser
  find: typeof find
  findActive: typeof findActive
  upsert: typeof upsert
  saveCheck: typeof saveCheck
  setActive: typeof setActive
  remove: typeof remove
}

export const defaultRepo: AiConnectionsRepo = { lockConnections, listForUser, find, findActive, upsert, saveCheck, setActive, remove }

export type { Db }
