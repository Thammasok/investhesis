import { sql } from 'drizzle-orm'
import type { Criticality, RelationKind, Segment } from '@investhesis/domain'
import type { DbOrTx } from '../../db/client.ts'

// Every function is scoped by `userId`; writers hold `lockRelations`.

export type StockPartyRow = { type: 'stock'; id: string; market: string; ticker: string; name: string; held: boolean }
export type CompanyRow = {
  id: string
  name: string
  nameKey: string
  tickerText: string | null
  note: string | null
  relationCount: number
  createdAt: string
  updatedAt: string
}
export type RelationRow = {
  id: string
  kind: RelationKind
  fromId: string
  toId: string
  fromStock: boolean
  toStock: boolean
  role: string | null
  criticality: Criticality | null
  segment: Segment | null
  note: string | null
  createdAt: string
  updatedAt: string
}
export type WatchPointRow = { id: string; text: string; order: number; createdAt: string; updatedAt: string }

const iso = (col: string) => sql.raw(`to_char(${col} at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`)
const texts = (values: readonly string[]) => sql.join(values.map((v) => sql`${v}::text`), sql`, `)
const ids = (values: readonly string[]) => sql.join(values.map((v) => sql`${v}::uuid`), sql`, `)

async function many<T>(db: DbOrTx, query: ReturnType<typeof sql>): Promise<T[]> {
  return (await db.execute(query)).rows as T[]
}

const RELATION_COLUMNS = sql`r.id, r.kind, r.from_party as "fromId", r.to_party as "toId",
  r.from_stock_id is not null as "fromStock", r.to_stock_id is not null as "toStock",
  r.role, r.criticality, r.segment, r.note, ${iso('r.created_at')} as "createdAt", ${iso('r.updated_at')} as "updatedAt"`

const COMPANY_COLUMNS = sql`c.id, c.name, c.name_key as "nameKey", c.ticker_text as "tickerText", c.note,
  (select count(*)::int from app.stock_relations r where r.user_id = c.user_id and (r.from_party = c.id or r.to_party = c.id)) as "relationCount",
  ${iso('c.created_at')} as "createdAt", ${iso('c.updated_at')} as "updatedAt"`

// ---- Stocks ----

export const stockExists = async (db: DbOrTx, userId: string, id: string) =>
  (await many(db, sql`select 1 from app.stocks where user_id = ${userId} and id = ${id}`)).length > 0

export const listStockParties = (db: DbOrTx, userId: string, stockIds: readonly string[]) =>
  stockIds.length === 0
    ? Promise.resolve([] as StockPartyRow[])
    : many<StockPartyRow>(
        db,
        sql`select 'stock' as type, s.id, s.market, s.ticker, s.name,
              exists (select 1 from app.holdings h where h.stock_id = s.id and h.user_id = s.user_id) as held
            from app.stocks s where s.user_id = ${userId} and s.id in (${ids(stockIds)})`,
      )

// ---- Outside companies ----

export const listCompanies = (db: DbOrTx, userId: string) =>
  many<CompanyRow>(db, sql`select ${COMPANY_COLUMNS} from app.outside_companies c where c.user_id = ${userId} order by c.name collate "C", c.id`)

export const listCompaniesByIds = (db: DbOrTx, userId: string, companyIds: readonly string[]) =>
  companyIds.length === 0
    ? Promise.resolve([] as CompanyRow[])
    : many<CompanyRow>(db, sql`select ${COMPANY_COLUMNS} from app.outside_companies c where c.user_id = ${userId} and c.id in (${ids(companyIds)})`)

export const findCompany = async (db: DbOrTx, userId: string, id: string) => (await listCompaniesByIds(db, userId, [id]))[0]

export const findCompanyByKey = async (db: DbOrTx, userId: string, key: string) =>
  (await many<CompanyRow>(db, sql`select ${COMPANY_COLUMNS} from app.outside_companies c where c.user_id = ${userId} and c.name_key = ${key}`))[0]

export const countCompanies = async (db: DbOrTx, userId: string) =>
  Number((await many<{ n: number }>(db, sql`select count(*)::int as n from app.outside_companies where user_id = ${userId}`))[0]?.n ?? 0)

/** True when a company with this id exists in any investor's rows (restore must not clash with a recycled id). */
export const companyIdTaken = async (db: DbOrTx, id: string) => (await many(db, sql`select 1 from app.outside_companies where id = ${id}`)).length > 0

/** Which of these ids already exist in any investor's rows (restore must not clash with a recycled id). */
export const companyIdsTaken = async (db: DbOrTx, ids_: readonly string[]): Promise<boolean> =>
  ids_.length > 0 && (await many(db, sql`select 1 from app.outside_companies where id in (${ids(ids_)}) limit 1`)).length > 0

export const companyKeysTaken = async (db: DbOrTx, userId: string, keys: readonly string[]): Promise<boolean> =>
  keys.length > 0 && (await many(db, sql`select 1 from app.outside_companies where user_id = ${userId} and name_key in (${texts(keys)}) limit 1`)).length > 0

export const relationIdsTaken = async (db: DbOrTx, ids_: readonly string[]): Promise<boolean> =>
  ids_.length > 0 && (await many(db, sql`select 1 from app.stock_relations where id in (${ids(ids_)}) limit 1`)).length > 0

/** True when the investor already has a relation with one of these kind and ends. */
export const relationPairsTaken = async (db: DbOrTx, userId: string, pairs: readonly { kind: string; fromId: string; toId: string }[]): Promise<boolean> =>
  pairs.length > 0 &&
  (
    await many(
      db,
      sql`select 1 from app.stock_relations r
            join (values ${sql.join(pairs.map((p) => sql`(${p.kind}::text, ${p.fromId}::uuid, ${p.toId}::uuid)`), sql`, `)}) as p(kind, from_id, to_id)
              on r.kind = p.kind and r.from_party = p.from_id and r.to_party = p.to_id
           where r.user_id = ${userId} limit 1`,
    )
  ).length > 0

export async function insertCompany(
  db: DbOrTx,
  c: { id: string; userId: string; name: string; nameKey: string; tickerText: string | null; note: string | null; createdAt?: string; updatedAt?: string },
): Promise<void> {
  await db.execute(sql`insert into app.outside_companies (id, user_id, name, name_key, ticker_text, note, created_at, updated_at)
    values (${c.id}, ${c.userId}, ${c.name}, ${c.nameKey}, ${c.tickerText}, ${c.note}, ${c.createdAt ?? sql`now()`}, ${c.updatedAt ?? c.createdAt ?? sql`now()`})`)
}

export async function updateCompany(
  db: DbOrTx,
  userId: string,
  id: string,
  set: { name?: string; nameKey?: string; tickerText?: string | null; note?: string | null },
): Promise<void> {
  const parts = [
    set.name !== undefined && sql`name = ${set.name}`,
    set.nameKey !== undefined && sql`name_key = ${set.nameKey}`,
    set.tickerText !== undefined && sql`ticker_text = ${set.tickerText}`,
    set.note !== undefined && sql`note = ${set.note}`,
  ].filter((p): p is ReturnType<typeof sql> => p !== false)
  if (parts.length === 0) return
  await db.execute(sql`update app.outside_companies set ${sql.join(parts, sql`, `)}, updated_at = now() where user_id = ${userId} and id = ${id}`)
}

export const deleteCompanies = async (db: DbOrTx, userId: string, companyIds: readonly string[]) => {
  if (companyIds.length > 0) await db.execute(sql`delete from app.outside_companies where user_id = ${userId} and id in (${ids(companyIds)})`)
}

/**
 * Outside companies the investor no longer needs (FR-307): no relation to a saved stock, and no `supplies` relation to a
 * company that has one (a tier-2 supplier such as ASML stays while TSMC still supplies a saved stock).
 */
export const listOrphanCompanyIds = async (db: DbOrTx, userId: string) =>
  (
    await many<{ id: string }>(
      db,
      // One pass over the investor's relations: `linked` companies touch a saved stock, `tier2` companies supply a linked one.
      sql`with linked as (
              select from_company_id as id from app.stock_relations where user_id = ${userId} and from_company_id is not null and to_stock_id is not null
              union
              select to_company_id from app.stock_relations where user_id = ${userId} and to_company_id is not null and from_stock_id is not null),
            tier2 as (
              select r.from_company_id as id from app.stock_relations r
               where r.user_id = ${userId} and r.kind = 'supplies' and r.from_company_id is not null and r.to_company_id in (select id from linked))
          select c.id from app.outside_companies c
           where c.user_id = ${userId} and c.id not in (select id from linked) and c.id not in (select id from tier2)`,
    )
  ).map((r) => r.id)

/** True when the company supplies, or is supplied by, a saved stock (the tier-2 gate of FR-306). */
export const companyHasStockLink = async (db: DbOrTx, userId: string, companyId: string) =>
  (
    await many(
      db,
      sql`select 1 from app.stock_relations r where r.user_id = ${userId} and r.kind = 'supplies'
            and ((r.from_company_id = ${companyId} and r.to_stock_id is not null) or (r.to_company_id = ${companyId} and r.from_stock_id is not null)) limit 1`,
    )
  ).length > 0

// ---- Relations ----

export const findRelation = async (db: DbOrTx, userId: string, id: string) =>
  (await many<RelationRow>(db, sql`select ${RELATION_COLUMNS} from app.stock_relations r where r.user_id = ${userId} and r.id = ${id}`))[0]

export const relationIdTaken = async (db: DbOrTx, id: string) => (await many(db, sql`select 1 from app.stock_relations where id = ${id}`)).length > 0

export const findRelationByPair = async (db: DbOrTx, userId: string, kind: RelationKind, fromId: string, toId: string) =>
  (
    await many<RelationRow>(
      db,
      sql`select ${RELATION_COLUMNS} from app.stock_relations r where r.user_id = ${userId} and r.kind = ${kind} and r.from_party = ${fromId} and r.to_party = ${toId}`,
    )
  )[0]

export const listRelationsTouching = (db: DbOrTx, userId: string, partyIds: readonly string[]) =>
  partyIds.length === 0
    ? Promise.resolve([] as RelationRow[])
    : many<RelationRow>(
        db,
        sql`select ${RELATION_COLUMNS} from app.stock_relations r where r.user_id = ${userId}
              and (r.from_party in (${ids(partyIds)}) or r.to_party in (${ids(partyIds)})) order by r.created_at, r.id`,
      )

export const listSuppliesInto = (db: DbOrTx, userId: string, partyIds: readonly string[]) =>
  partyIds.length === 0
    ? Promise.resolve([] as RelationRow[])
    : many<RelationRow>(
        db,
        sql`select ${RELATION_COLUMNS} from app.stock_relations r where r.user_id = ${userId} and r.kind = 'supplies'
              and r.to_party in (${ids(partyIds)}) order by r.created_at, r.id`,
      )

/** Relations whose two ends are both saved stocks. */
export const listStockToStockRelations = (db: DbOrTx, userId: string) =>
  many<RelationRow>(
    db,
    sql`select ${RELATION_COLUMNS} from app.stock_relations r where r.user_id = ${userId}
          and r.from_stock_id is not null and r.to_stock_id is not null order by r.created_at, r.id`,
  )

/** Per saved stock, how many of its relations lead to an outside company. */
export const outsideCountsByStock = async (db: DbOrTx, userId: string): Promise<Record<string, number>> => {
  const rows = await many<{ id: string; n: number }>(
    db,
    sql`select stock_id as id, count(*)::int as n from (
          select from_stock_id as stock_id from app.stock_relations where user_id = ${userId} and from_stock_id is not null and to_company_id is not null
          union all
          select to_stock_id from app.stock_relations where user_id = ${userId} and to_stock_id is not null and from_company_id is not null
        ) x group by stock_id`,
  )
  return Object.fromEntries(rows.map((r) => [r.id, r.n]))
}

export const countRelations = async (db: DbOrTx, userId: string) =>
  Number((await many<{ n: number }>(db, sql`select count(*)::int as n from app.stock_relations where user_id = ${userId}`))[0]?.n ?? 0)

export const countRelationsOfParty = async (db: DbOrTx, userId: string, partyId: string) =>
  Number(
    (await many<{ n: number }>(db, sql`select count(*)::int as n from app.stock_relations where user_id = ${userId} and (from_party = ${partyId} or to_party = ${partyId})`))[0]?.n ?? 0,
  )

export type NewRelation = {
  id: string
  userId: string
  kind: RelationKind
  from: { type: 'stock' | 'company'; id: string }
  to: { type: 'stock' | 'company'; id: string }
  role: string | null
  criticality: Criticality | null
  segment: Segment | null
  note: string | null
  createdAt?: string
  updatedAt?: string
}

export async function insertRelation(db: DbOrTx, r: NewRelation): Promise<void> {
  const end = (e: NewRelation['from']) => ({ stock: e.type === 'stock' ? e.id : null, company: e.type === 'company' ? e.id : null })
  const [f, t] = [end(r.from), end(r.to)]
  await db.execute(sql`insert into app.stock_relations
      (id, user_id, kind, from_stock_id, from_company_id, to_stock_id, to_company_id, role, criticality, segment, note, created_at, updated_at)
    values (${r.id}, ${r.userId}, ${r.kind}, ${f.stock}, ${f.company}, ${t.stock}, ${t.company}, ${r.role}, ${r.criticality}, ${r.segment}, ${r.note},
      ${r.createdAt ?? sql`now()`}, ${r.updatedAt ?? r.createdAt ?? sql`now()`})`)
}

export async function updateRelation(
  db: DbOrTx,
  userId: string,
  id: string,
  set: { role?: string | null; criticality?: Criticality | null; segment?: Segment | null; note?: string | null },
): Promise<void> {
  const parts = [
    set.role !== undefined && sql`role = ${set.role}`,
    set.criticality !== undefined && sql`criticality = ${set.criticality}`,
    set.segment !== undefined && sql`segment = ${set.segment}`,
    set.note !== undefined && sql`note = ${set.note}`,
  ].filter((p): p is ReturnType<typeof sql> => p !== false)
  if (parts.length === 0) return
  await db.execute(sql`update app.stock_relations set ${sql.join(parts, sql`, `)}, updated_at = now() where user_id = ${userId} and id = ${id}`)
}

/** Points a relation at new ends (link). The generated party columns follow. */
export async function setRelationEnds(
  db: DbOrTx,
  userId: string,
  id: string,
  ends: { from: { type: 'stock' | 'company'; id: string }; to: { type: 'stock' | 'company'; id: string } },
): Promise<void> {
  const end = (e: { type: 'stock' | 'company'; id: string }) => ({ stock: e.type === 'stock' ? e.id : null, company: e.type === 'company' ? e.id : null })
  const [f, t] = [end(ends.from), end(ends.to)]
  await db.execute(sql`update app.stock_relations set from_stock_id = ${f.stock}, from_company_id = ${f.company},
      to_stock_id = ${t.stock}, to_company_id = ${t.company}, updated_at = now() where user_id = ${userId} and id = ${id}`)
}

export const deleteRelation = async (db: DbOrTx, userId: string, id: string) => {
  await db.execute(sql`delete from app.stock_relations where user_id = ${userId} and id = ${id}`)
}

// ---- Watch points (read side; the write routes come with T-005) ----

export const listWatchPoints = (db: DbOrTx, userId: string, stockId: string) =>
  many<WatchPointRow>(
    db,
    sql`select id, text, sort_order as "order", ${iso('created_at')} as "createdAt", ${iso('updated_at')} as "updatedAt"
          from app.watch_points where user_id = ${userId} and stock_id = ${stockId} order by sort_order`,
  )

// ---- Watch points (writes) ----

export type WatchPointFull = WatchPointRow & { stockId: string }

const WATCH_COLUMNS = sql`id, stock_id as "stockId", text, sort_order as "order", ${iso('created_at')} as "createdAt", ${iso('updated_at')} as "updatedAt"`

export const findWatchPoint = async (db: DbOrTx, userId: string, id: string) =>
  (await many<WatchPointFull>(db, sql`select ${WATCH_COLUMNS} from app.watch_points where user_id = ${userId} and id = ${id}`))[0]

export const watchPointIdTaken = async (db: DbOrTx, id: string) => (await many(db, sql`select 1 from app.watch_points where id = ${id}`)).length > 0

export const countWatchPoints = async (db: DbOrTx, userId: string, stockId: string) =>
  Number((await many<{ n: number }>(db, sql`select count(*)::int as n from app.watch_points where user_id = ${userId} and stock_id = ${stockId}`))[0]?.n ?? 0)

export async function insertWatchPoint(
  db: DbOrTx,
  w: { id: string; userId: string; stockId: string; text: string; order: number; createdAt?: string; updatedAt?: string },
): Promise<void> {
  await db.execute(sql`insert into app.watch_points (id, user_id, stock_id, text, sort_order, created_at, updated_at)
    values (${w.id}, ${w.userId}, ${w.stockId}, ${w.text}, ${w.order}, ${w.createdAt ?? sql`now()`}, ${w.updatedAt ?? w.createdAt ?? sql`now()`})`)
}

export const updateWatchPointText = async (db: DbOrTx, userId: string, id: string, text: string) => {
  await db.execute(sql`update app.watch_points set text = ${text}, updated_at = now() where user_id = ${userId} and id = ${id}`)
}

/** Sets the order of one watch point; the unique order is checked at commit, so a swap is two of these. */
export const setWatchPointOrder = async (db: DbOrTx, userId: string, id: string, order: number) => {
  await db.execute(sql`update app.watch_points set sort_order = ${order} where user_id = ${userId} and id = ${id}`)
}

/** Moves every point of the stock at or after `from` by `delta` places (closes or opens a gap). */
export const shiftWatchPoints = async (db: DbOrTx, userId: string, stockId: string, from: number, delta: 1 | -1) => {
  await db.execute(sql`update app.watch_points set sort_order = sort_order + ${delta}
    where user_id = ${userId} and stock_id = ${stockId} and sort_order >= ${from}`)
}

export const deleteWatchPoint = async (db: DbOrTx, userId: string, id: string) => {
  await db.execute(sql`delete from app.watch_points where user_id = ${userId} and id = ${id}`)
}

export const findWatchPointAt = async (db: DbOrTx, userId: string, stockId: string, order: number) =>
  (await many<WatchPointFull>(db, sql`select ${WATCH_COLUMNS} from app.watch_points where user_id = ${userId} and stock_id = ${stockId} and sort_order = ${order}`))[0]

// ---- Whole-investor reads (backup, paste) ----

export const listAllStockParties = (db: DbOrTx, userId: string) =>
  many<StockPartyRow>(
    db,
    sql`select 'stock' as type, s.id, s.market, s.ticker, s.name,
          exists (select 1 from app.holdings h where h.stock_id = s.id and h.user_id = s.user_id) as held
        from app.stocks s where s.user_id = ${userId}`,
  )

export const listAllRelations = (db: DbOrTx, userId: string) =>
  many<RelationRow>(db, sql`select ${RELATION_COLUMNS} from app.stock_relations r where r.user_id = ${userId} order by r.created_at, r.id`)

export const listAllWatchPoints = (db: DbOrTx, userId: string) =>
  many<WatchPointFull>(db, sql`select ${WATCH_COLUMNS} from app.watch_points where user_id = ${userId} order by stock_id, sort_order`)
