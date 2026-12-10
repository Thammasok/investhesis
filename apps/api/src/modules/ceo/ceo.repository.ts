import { and, asc, desc, eq } from 'drizzle-orm'
import type { DbOrTx } from '../../db/client.ts'
import { ceoYears, stocks, type CeoStyleColumn } from '../../db/schema/index.ts'

export const CEO_PK = 'ceo_years_pkey'
export const CEO_YEAR_KEY = 'ceo_years_stock_year_key'

export type CeoYearRow = {
  id: string
  stockId: string
  year: number
  ceoName: string
  style: CeoStyleColumn
  note: string | null
  createdAt: Date
  updatedAt: Date
}

export type NewCeoYear = CeoYearRow

export type CeoYearChanges = Partial<Pick<CeoYearRow, 'year' | 'ceoName' | 'style' | 'note'>> & { updatedAt: Date }

const columns = {
  id: ceoYears.id,
  stockId: ceoYears.stockId,
  year: ceoYears.year,
  ceoName: ceoYears.ceoName,
  style: ceoYears.style,
  note: ceoYears.note,
  createdAt: ceoYears.createdAt,
  updatedAt: ceoYears.updatedAt,
}

export async function stockExists(db: DbOrTx, userId: string, stockId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: stocks.id })
    .from(stocks)
    .where(and(eq(stocks.id, stockId), eq(stocks.userId, userId)))
  return row !== undefined
}

/** Newest year first. */
export function listCeoYears(db: DbOrTx, userId: string, stockId: string): Promise<CeoYearRow[]> {
  return db
    .select(columns)
    .from(ceoYears)
    .where(and(eq(ceoYears.userId, userId), eq(ceoYears.stockId, stockId)))
    .orderBy(desc(ceoYears.year))
}

/** Every row of the user for the backup: by stock id, then newest year first. */
export function listCeoYearsForUser(db: DbOrTx, userId: string): Promise<CeoYearRow[]> {
  return db
    .select(columns)
    .from(ceoYears)
    .where(eq(ceoYears.userId, userId))
    .orderBy(asc(ceoYears.stockId), desc(ceoYears.year))
}

export async function findCeoYear(db: DbOrTx, userId: string, stockId: string, id: string): Promise<CeoYearRow | undefined> {
  const [row] = await db
    .select(columns)
    .from(ceoYears)
    .where(and(eq(ceoYears.userId, userId), eq(ceoYears.stockId, stockId), eq(ceoYears.id, id)))
  return row
}

export async function findByYear(db: DbOrTx, userId: string, stockId: string, year: number): Promise<CeoYearRow | undefined> {
  const [row] = await db
    .select(columns)
    .from(ceoYears)
    .where(and(eq(ceoYears.userId, userId), eq(ceoYears.stockId, stockId), eq(ceoYears.year, year)))
  return row
}

export async function insertCeoYear(db: DbOrTx, userId: string, row: NewCeoYear): Promise<CeoYearRow> {
  const [saved] = await db.insert(ceoYears).values({ ...row, userId }).returning(columns)
  if (!saved) throw new Error('ceo year insert returned no row')
  return saved
}

export async function updateCeoYear(
  db: DbOrTx,
  userId: string,
  stockId: string,
  id: string,
  changes: CeoYearChanges,
): Promise<CeoYearRow | undefined> {
  const [row] = await db
    .update(ceoYears)
    .set(changes)
    .where(and(eq(ceoYears.userId, userId), eq(ceoYears.stockId, stockId), eq(ceoYears.id, id)))
    .returning(columns)
  return row
}

export async function deleteCeoYear(db: DbOrTx, userId: string, stockId: string, id: string): Promise<CeoYearRow | undefined> {
  const [row] = await db
    .delete(ceoYears)
    .where(and(eq(ceoYears.userId, userId), eq(ceoYears.stockId, stockId), eq(ceoYears.id, id)))
    .returning(columns)
  return row
}
