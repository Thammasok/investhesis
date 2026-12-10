import { z } from 'zod'
import { ceoYearInput, ceoYearPatch, latestCeoYear, type CeoYear } from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { AppError, type FieldError } from '../../lib/app-error.ts'
import { uuidv7 } from '../../lib/ids.ts'
import { pgError } from '../lists/lists.repository.ts'
import * as repo from './ceo.repository.ts'

type Clock = () => Date

const notFound = () => new AppError({ status: 404, code: 'not_found' })
const invalid = (errors: FieldError[]) => new AppError({ status: 400, code: 'validation_failed', errors })

const issues = (error: z.ZodError, prefix = ''): FieldError[] =>
  error.issues.map((i) => ({ path: prefix + i.path.join('.'), message: i.message }))

/** Postgres text cannot hold NUL; refuse it here so it is a 400, not a 500. */
function nulErrors(value: { ceoName?: string | undefined; note?: string | null | undefined }, prefix = ''): FieldError[] {
  const out: FieldError[] = []
  for (const key of ['ceoName', 'note'] as const) {
    if (value[key]?.includes('\u0000')) out.push({ path: prefix + key, message: 'must not contain a NUL character' })
  }
  return out
}

export function toCeoYear(row: repo.CeoYearRow): CeoYear {
  return {
    id: row.id,
    stockId: row.stockId,
    year: row.year,
    ceoName: row.ceoName,
    style: row.style,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

async function requireStock(db: Db, userId: string, stockId: string): Promise<void> {
  if (!(await repo.stockExists(db, userId, stockId))) throw notFound()
}

/** 409 for a taken year; the existing row's id lets the web offer Edit. */
async function yearTaken(db: Db, userId: string, stockId: string, year: number, fallbackId?: string): Promise<AppError> {
  const existing = await repo.findByYear(db, userId, stockId, year)
  return new AppError({
    status: 409,
    code: 'ceo_year_exists',
    detail: 'This stock already has a CEO entry for that year.',
    extensions: { existingId: existing?.id ?? fallbackId ?? null },
  })
}

export async function list(db: Db, userId: string, stockId: string): Promise<CeoYear[]> {
  await requireStock(db, userId, stockId)
  return (await repo.listCeoYears(db, userId, stockId)).map(toCeoYear)
}

export async function create(db: Db, now: Clock, userId: string, stockId: string, body: unknown): Promise<CeoYear> {
  const parsed = ceoYearInput({ currentYear: latestCeoYear(now()) }).safeParse(body)
  if (!parsed.success) throw invalid(issues(parsed.error))
  const nul = nulErrors(parsed.data)
  if (nul.length > 0) throw invalid(nul)
  await requireStock(db, userId, stockId)
  const at = now()
  try {
    const row = await repo.insertCeoYear(db, userId, {
      id: uuidv7(),
      stockId,
      year: parsed.data.year,
      ceoName: parsed.data.ceoName,
      style: parsed.data.style,
      note: parsed.data.note ?? null,
      createdAt: at,
      updatedAt: at,
    })
    return toCeoYear(row)
  } catch (e) {
    const pg = pgError(e)
    if (pg?.code === '23505') throw await yearTaken(db, userId, stockId, parsed.data.year)
    if (pg?.code === '23503') throw notFound()
    throw e
  }
}

export async function update(db: Db, now: Clock, userId: string, stockId: string, id: string, body: unknown): Promise<CeoYear> {
  const current = await repo.findCeoYear(db, userId, stockId, id)
  if (!current) throw notFound()
  const currentYear = latestCeoYear(now())
  const patch = ceoYearPatch({ currentYear }).safeParse(body)
  if (!patch.success) throw invalid(issues(patch.error))

  const merged: Record<string, unknown> = {
    year: current.year,
    ceoName: current.ceoName,
    style: current.style,
    note: current.note,
  }
  for (const [key, value] of Object.entries(patch.data)) if (value !== undefined) merged[key] = value
  const parsed = ceoYearInput({ currentYear }).safeParse(merged)
  if (!parsed.success) throw invalid(issues(parsed.error))
  const nul = nulErrors(parsed.data)
  if (nul.length > 0) throw invalid(nul)

  const next = parsed.data
  const changes: Omit<repo.CeoYearChanges, 'updatedAt'> = {
    ...(next.year !== current.year && { year: next.year }),
    ...(next.ceoName !== current.ceoName && { ceoName: next.ceoName }),
    ...(next.style !== current.style && { style: next.style }),
    ...((next.note ?? null) !== current.note && { note: next.note ?? null }),
  }
  if (Object.keys(changes).length === 0) return toCeoYear(current)

  const t = now()
  const updatedAt =
    t > current.createdAt && t > current.updatedAt
      ? t
      : new Date(Math.max(current.createdAt.getTime(), current.updatedAt.getTime()) + 1)
  try {
    const row = await repo.updateCeoYear(db, userId, stockId, id, { ...changes, updatedAt })
    if (!row) throw notFound()
    return toCeoYear(row)
  } catch (e) {
    if (pgError(e)?.code === '23505') throw await yearTaken(db, userId, stockId, next.year)
    throw e
  }
}

export async function remove(db: Db, userId: string, stockId: string, id: string): Promise<CeoYear> {
  const row = await repo.deleteCeoYear(db, userId, stockId, id)
  if (!row) throw notFound()
  return toCeoYear(row)
}

const RESTORE_KEYS = ['id', 'stockId', 'year', 'ceoName', 'style', 'note', 'createdAt', 'updatedAt']
const Stamps = z.object({ id: z.uuid(), stockId: z.string(), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime() })

/** Puts a whole deleted row back with its id and times (Undo). */
export async function restore(db: Db, now: Clock, userId: string, stockId: string, body: unknown): Promise<CeoYear> {
  const entry = (body as { entry?: unknown } | null)?.entry
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
    throw invalid([{ path: 'entry', message: 'is required' }])
  }
  const raw = entry as Record<string, unknown>
  const errors: FieldError[] = Object.keys(raw)
    .filter((k) => !RESTORE_KEYS.includes(k))
    .map((k) => ({ path: `entry.${k}`, message: 'is not an accepted field' }))

  const stamps = Stamps.safeParse(raw)
  if (!stamps.success) errors.push(...issues(stamps.error, 'entry.'))
  else {
    const { createdAt, updatedAt } = stamps.data
    if (stamps.data.stockId !== stockId) errors.push({ path: 'entry.stockId', message: 'must match the stock in the address' })
    if (Date.parse(createdAt) > Date.parse(updatedAt)) errors.push({ path: 'entry.updatedAt', message: 'must not be before createdAt' })
    if (Date.parse(updatedAt) > now().getTime()) errors.push({ path: 'entry.updatedAt', message: "can't be in the future" })
  }

  const fields = Object.fromEntries(Object.entries(raw).filter(([k]) => ['year', 'ceoName', 'style', 'note'].includes(k)))
  const parsed = ceoYearInput({ currentYear: latestCeoYear(now()) }).safeParse(fields)
  if (!parsed.success) errors.push(...issues(parsed.error, 'entry.'))
  else errors.push(...nulErrors(parsed.data, 'entry.'))
  if (errors.length > 0 || !parsed.success || !stamps.success) throw invalid(errors)

  await requireStock(db, userId, stockId)
  try {
    const row = await repo.insertCeoYear(db, userId, {
      id: stamps.data.id,
      stockId,
      year: parsed.data.year,
      ceoName: parsed.data.ceoName,
      style: parsed.data.style,
      note: parsed.data.note ?? null,
      createdAt: new Date(stamps.data.createdAt),
      updatedAt: new Date(stamps.data.updatedAt),
    })
    return toCeoYear(row)
  } catch (e) {
    const pg = pgError(e)
    if (pg?.code === '23505') throw await yearTaken(db, userId, stockId, parsed.data.year, stamps.data.id)
    if (pg?.code === '23503') throw notFound()
    throw e
  }
}
