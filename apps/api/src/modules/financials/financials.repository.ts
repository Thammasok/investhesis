import { and, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { FinancialCurrency, Frequency, LineItemKind, Statement, ValueSource } from '@investhesis/domain'
import type { DbOrTx } from '../../db/client.ts'
import { financialLineItems, financialPeriods, financialValues, stocks } from '../../db/schema/index.ts'

export const PERIOD_PK = 'financial_periods_pkey'

export type ItemRow = {
  id: string
  statement: Statement
  key: string
  label: string
  parentKey: string | null
  position: number
  kind: LineItemKind
}

export type PeriodRow = {
  id: string
  stockId: string
  statement: Statement
  frequency: Frequency
  isTtm: boolean
  periodEnd: string | null
  currency: FinancialCurrency
  fiscalLabel: string | null
  sourceNote: string | null
  retrievedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

export type ValueRow = { periodId: string; lineItemId: string; value: string; source: ValueSource }

export type PeriodChanges = Partial<Pick<PeriodRow, 'periodEnd' | 'currency' | 'fiscalLabel' | 'sourceNote' | 'retrievedAt'>> & { updatedAt: Date }

const itemColumns = {
  id: financialLineItems.id,
  statement: financialLineItems.statement,
  key: financialLineItems.key,
  label: financialLineItems.label,
  parentKey: financialLineItems.parentKey,
  position: financialLineItems.position,
  kind: financialLineItems.kind,
}

const periodColumns = {
  id: financialPeriods.id,
  stockId: financialPeriods.stockId,
  statement: financialPeriods.statement,
  frequency: financialPeriods.frequency,
  isTtm: financialPeriods.isTtm,
  periodEnd: financialPeriods.periodEnd,
  currency: financialPeriods.currency,
  fiscalLabel: financialPeriods.fiscalLabel,
  sourceNote: financialPeriods.sourceNote,
  retrievedAt: financialPeriods.retrievedAt,
  createdAt: financialPeriods.createdAt,
  updatedAt: financialPeriods.updatedAt,
}

const ownPeriod = (userId: string, stockId: string) => and(eq(financialPeriods.userId, userId), eq(financialPeriods.stockId, stockId))

/** The stock's trading currency, or undefined when the stock is not the user's. */
export async function findStockCurrency(db: DbOrTx, userId: string, stockId: string): Promise<FinancialCurrency | undefined> {
  const [row] = await db
    .select({ currency: stocks.currency })
    .from(stocks)
    .where(and(eq(stocks.id, stockId), eq(stocks.userId, userId)))
  return row?.currency as FinancialCurrency | undefined
}

/** The stock's ticker and trading currency, or undefined when the stock is not the user's. */
export async function findStockHead(db: DbOrTx, userId: string, stockId: string): Promise<{ ticker: string; currency: FinancialCurrency } | undefined> {
  const [row] = await db
    .select({ ticker: stocks.ticker, currency: stocks.currency })
    .from(stocks)
    .where(and(eq(stocks.id, stockId), eq(stocks.userId, userId)))
  return row ? { ticker: row.ticker, currency: row.currency as FinancialCurrency } : undefined
}

export function listItems(db: DbOrTx, userId: string, stockId: string, statement?: Statement): Promise<ItemRow[]> {
  return db
    .select(itemColumns)
    .from(financialLineItems)
    .where(
      and(
        eq(financialLineItems.userId, userId),
        eq(financialLineItems.stockId, stockId),
        statement ? eq(financialLineItems.statement, statement) : undefined,
      ),
    )
}

export async function insertItems(db: DbOrTx, userId: string, stockId: string, rows: Omit<ItemRow, 'id'>[]): Promise<ItemRow[]> {
  if (rows.length === 0) return []
  return db
    .insert(financialLineItems)
    .values(rows.map((r) => ({ ...r, userId, stockId })))
    .returning(itemColumns)
}

export async function updateItem(
  db: DbOrTx,
  userId: string,
  id: string,
  changes: { label: string; parentKey: string | null; position: number },
): Promise<void> {
  await db
    .update(financialLineItems)
    .set(changes)
    .where(and(eq(financialLineItems.userId, userId), eq(financialLineItems.id, id)))
}

export function listPeriods(db: DbOrTx, userId: string, stockId: string): Promise<PeriodRow[]> {
  return db.select(periodColumns).from(financialPeriods).where(ownPeriod(userId, stockId))
}

/** Every value of the stock: one query, however many periods. */
export function listValues(db: DbOrTx, userId: string, stockId: string): Promise<ValueRow[]> {
  return db
    .select({ periodId: financialValues.periodId, lineItemId: financialValues.lineItemId, value: financialValues.value, source: financialValues.source })
    .from(financialValues)
    .innerJoin(financialPeriods, and(eq(financialPeriods.id, financialValues.periodId), eq(financialPeriods.userId, financialValues.userId)))
    .where(and(eq(financialValues.userId, userId), eq(financialPeriods.stockId, stockId)))
}

export function listPeriodValues(db: DbOrTx, userId: string, periodId: string): Promise<ValueRow[]> {
  return db
    .select({ periodId: financialValues.periodId, lineItemId: financialValues.lineItemId, value: financialValues.value, source: financialValues.source })
    .from(financialValues)
    .where(and(eq(financialValues.userId, userId), eq(financialValues.periodId, periodId)))
}

export async function findPeriod(db: DbOrTx, userId: string, stockId: string, id: string): Promise<PeriodRow | undefined> {
  const [row] = await db
    .select(periodColumns)
    .from(financialPeriods)
    .where(and(ownPeriod(userId, stockId), eq(financialPeriods.id, id)))
  return row
}

/** The period holding a key (statement, frequency and an end date, or TTM), if any. */
export async function findPeriodByKey(
  db: DbOrTx,
  userId: string,
  stockId: string,
  key: { statement: Statement; frequency: Frequency; ttm: boolean; periodEnd: string | null },
): Promise<PeriodRow | undefined> {
  const [row] = await db
    .select(periodColumns)
    .from(financialPeriods)
    .where(
      and(
        ownPeriod(userId, stockId),
        eq(financialPeriods.statement, key.statement),
        eq(financialPeriods.frequency, key.frequency),
        key.ttm ? eq(financialPeriods.isTtm, true) : and(eq(financialPeriods.isTtm, false), key.periodEnd === null ? isNull(financialPeriods.periodEnd) : eq(financialPeriods.periodEnd, key.periodEnd)),
      ),
    )
  return row
}

export async function countDated(db: DbOrTx, userId: string, stockId: string, statement: Statement, frequency: Frequency): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(financialPeriods)
    .where(and(ownPeriod(userId, stockId), eq(financialPeriods.statement, statement), eq(financialPeriods.frequency, frequency), eq(financialPeriods.isTtm, false)))
  return row?.n ?? 0
}

export async function insertPeriod(db: DbOrTx, userId: string, row: Omit<PeriodRow, never>): Promise<PeriodRow> {
  const [saved] = await db.insert(financialPeriods).values({ ...row, userId }).returning(periodColumns)
  if (!saved) throw new Error('financial period insert returned no row')
  return saved
}

export async function updatePeriod(db: DbOrTx, userId: string, stockId: string, id: string, changes: PeriodChanges): Promise<PeriodRow | undefined> {
  const [row] = await db
    .update(financialPeriods)
    .set(changes)
    .where(and(ownPeriod(userId, stockId), eq(financialPeriods.id, id)))
    .returning(periodColumns)
  return row
}

export async function deletePeriod(db: DbOrTx, userId: string, stockId: string, id: string): Promise<PeriodRow | undefined> {
  const [row] = await db
    .delete(financialPeriods)
    .where(and(ownPeriod(userId, stockId), eq(financialPeriods.id, id)))
    .returning(periodColumns)
  return row
}

/** Inserts or replaces values (`manual`/`provider` as given). */
export async function upsertValues(db: DbOrTx, userId: string, rows: ValueRow[], updatedAt: Date): Promise<void> {
  if (rows.length === 0) return
  for (let i = 0; i < rows.length; i += 500) {
    await db
      .insert(financialValues)
      .values(rows.slice(i, i + 500).map((r) => ({ ...r, userId, updatedAt })))
      .onConflictDoUpdate({
        target: [financialValues.periodId, financialValues.lineItemId],
        set: { value: sql`excluded.value`, source: sql`excluded.source`, updatedAt: sql`excluded.updated_at` },
      })
  }
}

export async function deleteValues(db: DbOrTx, userId: string, periodId: string, lineItemIds: string[]): Promise<void> {
  if (lineItemIds.length === 0) return
  await db
    .delete(financialValues)
    .where(and(eq(financialValues.userId, userId), eq(financialValues.periodId, periodId), inArray(financialValues.lineItemId, lineItemIds)))
}
