import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import type { DbOrTx } from '../../db/client.ts'
import { stocks } from '../../db/schema/index.ts'

// ---- v1.0 rename (old columns; T-004 turns POST /chains/rename into an adapter on the tables) ----

export type ChainRow = { id: string; valueChain: string; createdAt: Date }

/** Locks every chain-named row of the user, in id order so two opposite merges cannot deadlock. */
export async function lockChainRows(db: DbOrTx, userId: string): Promise<ChainRow[]> {
  const rows = await db
    .select({ id: stocks.id, valueChain: stocks.valueChain, createdAt: stocks.createdAt })
    .from(stocks)
    .where(and(eq(stocks.userId, userId), isNotNull(stocks.valueChain)))
    .orderBy(asc(stocks.id))
    .for('update')
  return rows.flatMap((r) => (r.valueChain === null ? [] : [{ ...r, valueChain: r.valueChain }]))
}

export async function renameRows(db: DbOrTx, userId: string, ids: readonly string[], to: string): Promise<void> {
  if (ids.length === 0) return
  await db
    .update(stocks)
    .set({
      valueChain: to,
      lensSources: sql`${stocks.lensSources} || '{"valueChain":"manual"}'::jsonb`,
      updatedAt: sql`now()`,
    })
    .where(and(eq(stocks.userId, userId), inArray(stocks.id, [...ids])))
}

// ---- Managed chains (value-chains v2.0). Every function is scoped by `userId`; callers hold `lockChains`. ----

export type Position = 'Upstream' | 'Midstream' | 'Downstream' | 'Integrated'

export type ChainRecord = {
  id: string
  name: string
  nameKey: string
  description: string | null
  order: number
  stockCount: number
  createdAt: string
  updatedAt: string
}

export type MemberRecord = { stockId: string; position: Position | null; addedAt: string }

const iso = (col: string) => sql.raw(`to_char(${col} at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`)

const list = (ids: readonly string[]) => sql.join(ids.map((id) => sql`${id}`), sql`, `)

async function many<T>(db: DbOrTx, query: ReturnType<typeof sql>): Promise<T[]> {
  return (await db.execute(query)).rows as T[]
}

const CHAIN_COLUMNS = sql`c.id, c.name, c.name_key as "nameKey", c.description, c.sort_order as "order",
  (select count(*)::int from app.chain_stocks cs where cs.chain_id = c.id) as "stockCount",
  ${iso("c.created_at")} as "createdAt", ${iso("c.updated_at")} as "updatedAt"`

/** All of the user's chains in order. */
export const listChains = (db: DbOrTx, userId: string) =>
  many<ChainRecord>(db, sql`select ${CHAIN_COLUMNS} from app.chains c where c.user_id = ${userId} order by c.sort_order`)

export async function findChain(db: DbOrTx, userId: string, id: string): Promise<ChainRecord | undefined> {
  return (await many<ChainRecord>(db, sql`select ${CHAIN_COLUMNS} from app.chains c where c.user_id = ${userId} and c.id = ${id}`))[0]
}

export async function insertChain(
  db: DbOrTx,
  c: { id: string; userId: string; name: string; nameKey: string; description: string | null; order: number; createdAt?: string },
): Promise<void> {
  await db.execute(sql`insert into app.chains (id, user_id, name, name_key, description, sort_order, created_at)
    values (${c.id}, ${c.userId}, ${c.name}, ${c.nameKey}, ${c.description}, ${c.order}, ${c.createdAt ?? sql`now()`})`)
}

export async function updateChain(
  db: DbOrTx,
  userId: string,
  id: string,
  set: { name?: string; nameKey?: string; description?: string | null },
): Promise<void> {
  const parts = [
    ...(set.name !== undefined ? [sql`name = ${set.name}`, sql`name_key = ${set.nameKey ?? ''}`] : []),
    ...(set.description !== undefined ? [sql`description = ${set.description}`] : []),
  ]
  if (parts.length === 0) return
  await db.execute(sql`update app.chains set ${sql.join(parts, sql`, `)}, updated_at = now() where user_id = ${userId} and id = ${id}`)
}

export async function setOrder(db: DbOrTx, userId: string, id: string, order: number): Promise<void> {
  await db.execute(sql`update app.chains set sort_order = ${order} where user_id = ${userId} and id = ${id}`)
}

/** Makes room for a chain inserted at `order`. */
export async function shiftOrdersFrom(db: DbOrTx, userId: string, order: number): Promise<void> {
  await db.execute(sql`update app.chains set sort_order = sort_order + 1 where user_id = ${userId} and sort_order >= ${order}`)
}

/** Closes the gap left by a chain that was at `order`. */
export async function closeOrderGap(db: DbOrTx, userId: string, order: number): Promise<void> {
  await db.execute(sql`update app.chains set sort_order = sort_order - 1 where user_id = ${userId} and sort_order > ${order}`)
}

export async function deleteChain(db: DbOrTx, userId: string, id: string): Promise<void> {
  await db.execute(sql`delete from app.chains where user_id = ${userId} and id = ${id}`)
}

export const listMembers = (db: DbOrTx, userId: string, chainId: string) =>
  many<MemberRecord>(
    db,
    sql`select stock_id as "stockId", position, ${iso("added_at")} as "addedAt" from app.chain_stocks
      where user_id = ${userId} and chain_id = ${chainId} order by added_at, stock_id`,
  )

/** How many of the stocks `fromId` and `toId` share. */
export async function countOverlap(db: DbOrTx, userId: string, fromId: string, toId: string): Promise<number> {
  const [r] = await many<{ n: number }>(
    db,
    sql`select count(*)::int as n from app.chain_stocks a join app.chain_stocks b on b.stock_id = a.stock_id
      where a.user_id = ${userId} and a.chain_id = ${fromId} and b.chain_id = ${toId}`,
  )
  return r?.n ?? 0
}

/** Copies `fromId`'s memberships to `toId`, keeping the target's position for shared stocks. Returns how many were added. */
export async function copyMembers(db: DbOrTx, userId: string, fromId: string, toId: string): Promise<number> {
  const res = await db.execute(sql`insert into app.chain_stocks (chain_id, stock_id, user_id, position, added_at)
    select ${toId}, stock_id, user_id, position, added_at from app.chain_stocks where user_id = ${userId} and chain_id = ${fromId}
    on conflict do nothing`)
  return res.rowCount ?? 0
}

/** Which of `ids` are the user's stocks. */
export async function ownedStockIds(db: DbOrTx, userId: string, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const found = await many<{ id: string }>(db, sql`select id from app.stocks where user_id = ${userId} and id in (${list(ids)})`)
  return new Set(found.map((r) => r.id))
}

/** Membership counts per stock (only stocks with at least one). */
export async function membershipCounts(db: DbOrTx, userId: string, ids: readonly string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map()
  const found = await many<{ stockId: string; n: number }>(
    db,
    sql`select stock_id as "stockId", count(*)::int as n from app.chain_stocks
      where user_id = ${userId} and stock_id in (${list(ids)}) group by stock_id`,
  )
  return new Map(found.map((r) => [r.stockId, r.n]))
}

export async function insertMembers(
  db: DbOrTx,
  userId: string,
  chainId: string,
  members: readonly { stockId: string; position: Position | null; addedAt?: string }[],
): Promise<void> {
  if (members.length === 0) return
  const values = members.map((m) => sql`(${chainId}, ${m.stockId}, ${userId}, ${m.position}, ${m.addedAt ?? sql`now()`})`)
  await db.execute(sql`insert into app.chain_stocks (chain_id, stock_id, user_id, position, added_at) values ${sql.join(values, sql`, `)}`)
}

export async function deleteMembers(db: DbOrTx, userId: string, chainId: string, stockIds: readonly string[]): Promise<string[]> {
  if (stockIds.length === 0) return []
  const gone = await many<{ stockId: string }>(
    db,
    sql`delete from app.chain_stocks where user_id = ${userId} and chain_id = ${chainId} and stock_id in (${list(stockIds)})
      returning stock_id as "stockId"`,
  )
  return gone.map((r) => r.stockId)
}

export async function updateMemberPosition(
  db: DbOrTx,
  userId: string,
  chainId: string,
  stockId: string,
  position: Position | null,
): Promise<boolean> {
  const res = await db.execute(sql`update app.chain_stocks set position = ${position}, updated_at = now()
    where user_id = ${userId} and chain_id = ${chainId} and stock_id = ${stockId}`)
  return (res.rowCount ?? 0) > 0
}

export async function findMember(db: DbOrTx, userId: string, chainId: string, stockId: string): Promise<MemberRecord | undefined> {
  return (
    await many<MemberRecord>(
      db,
      sql`select stock_id as "stockId", position, ${iso("added_at")} as "addedAt" from app.chain_stocks
        where user_id = ${userId} and chain_id = ${chainId} and stock_id = ${stockId}`,
    )
  )[0]
}

/** One stock's memberships with each chain's order, for `replaceMemberships`. */
export const stockMemberships = (db: DbOrTx, userId: string, stockId: string) =>
  many<{ chainId: string; position: Position | null }>(
    db,
    sql`select chain_id as "chainId", position from app.chain_stocks where user_id = ${userId} and stock_id = ${stockId}`,
  )

export async function setStockMemberships(
  db: DbOrTx,
  userId: string,
  stockId: string,
  upserts: readonly { chainId: string; position: Position | null }[],
  removeChainIds: readonly string[],
): Promise<void> {
  if (removeChainIds.length > 0) {
    await db.execute(sql`delete from app.chain_stocks where user_id = ${userId} and stock_id = ${stockId} and chain_id in (${list(removeChainIds)})`)
  }
  if (upserts.length > 0) {
    const values = upserts.map((u) => sql`(${u.chainId}, ${stockId}, ${userId}, ${u.position})`)
    await db.execute(sql`insert into app.chain_stocks (chain_id, stock_id, user_id, position) values ${sql.join(values, sql`, `)}
      on conflict (chain_id, stock_id) do update set position = excluded.position, updated_at = now()
      where app.chain_stocks.position is distinct from excluded.position`)
  }
}

/**
 * Keeps the old `stocks.value_chain` / `value_chain_position` columns equal to the stock's first membership by chain
 * order (or null). Removed with the columns in T-010; touches no other column.
 */
export async function mirrorLegacyColumns(db: DbOrTx, userId: string, stockIds: readonly string[]): Promise<void> {
  if (stockIds.length === 0) return
  await db.execute(sql`with want as (
      select s.id,
        (select c.name from app.chain_stocks cs join app.chains c on c.id = cs.chain_id where cs.stock_id = s.id order by c.sort_order limit 1) as name,
        (select cs.position from app.chain_stocks cs join app.chains c on c.id = cs.chain_id where cs.stock_id = s.id order by c.sort_order limit 1) as position
      from app.stocks s where s.user_id = ${userId} and s.id in (${list(stockIds)})
    )
    update app.stocks s set value_chain = w.name, value_chain_position = w.position
    from want w
    where s.id = w.id and (s.value_chain is distinct from w.name or s.value_chain_position is distinct from w.position)`)
}
