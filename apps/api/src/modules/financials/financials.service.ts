import { z } from 'zod'
import {
  FINANCIAL_CURRENCIES,
  FREQUENCIES,
  LIMITS,
  MESSAGES,
  STARTER_TREES,
  STATEMENTS,
  VALUE_SOURCES,
  canonicalValue,
  financialPeriodInput,
  financialPeriodPatch,
  kindOfKey,
  latestThesisDate,
  type FinancialPeriod,
  type FinancialsRead,
  type FrequencyBlock,
  type SourcedValue,
  type Statement,
  type StatementRead,
} from '@investhesis/domain'
import type { Db, DbOrTx } from '../../db/client.ts'
import { AppError, type FieldError } from '../../lib/app-error.ts'
import { uuidv7 } from '../../lib/ids.ts'
import { pgError } from '../lists/lists.repository.ts'
import { lockFinancials } from './financials-lock.ts'
import * as repo from './financials.repository.ts'

/** The repository calls the financial transactions make; tests replace them to inject failures. */
export type FinancialsRepo = typeof repo
export const financialsRepo: FinancialsRepo = { ...repo }

type Clock = () => Date
type Tx = DbOrTx

const notFound = () => new AppError({ status: 404, code: 'not_found' })
const invalid = (errors: FieldError[]) => new AppError({ status: 400, code: 'validation_failed', errors })
const issues = (error: z.ZodError, prefix = ''): FieldError[] => error.issues.map((i) => ({ path: prefix + i.path.join('.'), message: i.message }))

const periodExists = (existingId: string) =>
  new AppError({ status: 409, code: 'financial_period_exists', detail: 'This statement already has a period with that end date.', extensions: { existingId } })
const periodLimit = (limit: number) =>
  new AppError({ status: 409, code: 'financial_period_limit', detail: 'This statement has reached its limit of periods.', extensions: { limit } })
const itemLimit = () =>
  new AppError({ status: 409, code: 'financial_item_limit', detail: 'This statement has reached its limit of line items.', extensions: { limit: LIMITS.items } })

/** Postgres text cannot hold NUL; refuse it here so it is a 400, not a 500. */
function nulErrors(value: { fiscalLabel?: string | null | undefined; sourceNote?: string | null | undefined }, prefix = ''): FieldError[] {
  const out: FieldError[] = []
  for (const key of ['fiscalLabel', 'sourceNote'] as const) {
    if (value[key]?.includes('\u0000')) out.push({ path: prefix + key, message: 'must not contain a NUL character' })
  }
  return out
}

const today = (now: Clock) => latestThesisDate(now())

// ---------------------------------------------------------------------------------------------
// Reading

const emptyBlock = (): FrequencyBlock => ({ periods: [], values: {}, provider: {} })

/** Items in depth-first tree order: siblings by position. */
function treeOrder(items: repo.ItemRow[]): repo.ItemRow[] {
  const byParent = new Map<string | null, repo.ItemRow[]>()
  for (const item of items) {
    const list = byParent.get(item.parentKey) ?? []
    list.push(item)
    byParent.set(item.parentKey, list)
  }
  const out: repo.ItemRow[] = []
  const walk = (parent: string | null) => {
    for (const item of (byParent.get(parent) ?? []).sort((a, b) => a.position - b.position)) {
      out.push(item)
      walk(item.key)
    }
  }
  walk(null)
  return out
}

const byEnd = (a: repo.PeriodRow, b: repo.PeriodRow) =>
  a.isTtm !== b.isTtm ? (a.isTtm ? -1 : 1) : (b.periodEnd ?? '').localeCompare(a.periodEnd ?? '')

export async function read(db: Db, userId: string, stockId: string, r: FinancialsRepo = financialsRepo): Promise<FinancialsRead> {
  if ((await r.findStockCurrency(db, userId, stockId)) === undefined) throw notFound()
  const [items, periods, values] = await Promise.all([r.listItems(db, userId, stockId), r.listPeriods(db, userId, stockId), r.listValues(db, userId, stockId)])
  const keyOfItem = new Map(items.map((i) => [i.id, i.key]))
  const valuesByPeriod = new Map<string, Map<string, repo.ValueRow>>()
  for (const v of values) {
    const key = keyOfItem.get(v.lineItemId)
    if (key === undefined) continue
    const m = valuesByPeriod.get(v.periodId) ?? new Map()
    m.set(key, v)
    valuesByPeriod.set(v.periodId, m)
  }

  const statements = {} as Record<Statement, StatementRead>
  for (const statement of STATEMENTS) {
    const out: StatementRead = {
      items: treeOrder(items.filter((i) => i.statement === statement)).map((i) => ({ key: i.key, label: i.label, parent: i.parentKey, kind: i.kind })),
      annual: emptyBlock(),
      quarterly: emptyBlock(),
    }
    for (const frequency of FREQUENCIES) {
      const block = out[frequency]
      const mine = periods.filter((p) => p.statement === statement && p.frequency === frequency).sort(byEnd)
      block.periods = mine.map((p) => ({
        id: p.id,
        ttm: p.isTtm,
        periodEnd: p.periodEnd,
        currency: p.currency,
        fiscalLabel: p.fiscalLabel,
        sourceNote: p.sourceNote,
        retrievedAt: p.retrievedAt?.toISOString() ?? null,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      }))
      for (const item of out.items) {
        const row = mine.map((p) => valuesByPeriod.get(p.id)?.get(item.key))
        if (row.every((v) => v === undefined)) continue
        block.values[item.key] = row.map((v) => (v ? canonicalValue(v.value) : null))
        const provider = row.flatMap((v, i) => (v?.source === 'provider' ? [i] : []))
        if (provider.length > 0) block.provider[item.key] = provider
      }
    }
    statements[statement] = out
  }
  return { statements }
}

async function snapshotOf(tx: Tx, r: FinancialsRepo, userId: string, row: repo.PeriodRow): Promise<FinancialPeriod> {
  const [items, values] = await Promise.all([r.listItems(tx, userId, row.stockId, row.statement), r.listPeriodValues(tx, userId, row.id)])
  const keyOfItem = new Map(items.map((i) => [i.id, i.key]))
  const out: Record<string, SourcedValue> = {}
  for (const v of values) {
    const key = keyOfItem.get(v.lineItemId)
    if (key !== undefined) out[key] = { value: canonicalValue(v.value), source: v.source }
  }
  return {
    id: row.id,
    stockId: row.stockId,
    statement: row.statement,
    frequency: row.frequency,
    ttm: row.isTtm,
    periodEnd: row.periodEnd,
    currency: row.currency,
    fiscalLabel: row.fiscalLabel,
    sourceNote: row.sourceNote,
    retrievedAt: row.retrievedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    values: out,
  }
}

// ---------------------------------------------------------------------------------------------
// Line items

/**
 * Item ids for the keys: stored items, then starter-tree items added at the end of the top level. A key on neither
 * tree is a 400 at `<prefix>.<key>` unless `adoptUnknown` (a restore adds it again from the snapshot).
 */
async function resolveItems(
  tx: Tx,
  r: FinancialsRepo,
  userId: string,
  stockId: string,
  statement: Statement,
  keys: string[],
  prefix: string,
  adoptUnknown = false,
): Promise<Map<string, string>> {
  const items = await r.listItems(tx, userId, stockId, statement)
  const ids = new Map(items.map((i) => [i.key, i.id]))
  const missing = keys.filter((k) => !ids.has(k))
  if (missing.length === 0) return ids

  const starter = new Map(STARTER_TREES[statement].map((s) => [s.key, s.label]))
  const unknown = adoptUnknown ? [] : missing.filter((k) => !starter.has(k))
  if (unknown.length > 0) throw invalid(unknown.map((k) => ({ path: `${prefix}.${k}`, message: 'is not a line item of this statement' })))
  if (items.length + missing.length > LIMITS.items) throw itemLimit()

  let position = items.filter((i) => i.parentKey === null).reduce((max, i) => Math.max(max, i.position + 1), 0)
  const added = await r.insertItems(
    tx,
    userId,
    stockId,
    missing.map((key) => ({ statement, key, label: starter.get(key) ?? key, parentKey: null, position: position++, kind: kindOfKey(key) })),
  )
  for (const item of added) ids.set(item.key, item.id)
  return ids
}

// ---------------------------------------------------------------------------------------------
// Writes

async function assertRoom(tx: Tx, r: FinancialsRepo, userId: string, stockId: string, p: { statement: Statement; frequency: 'annual' | 'quarterly'; ttm: boolean }) {
  if (p.ttm) return
  const limit = LIMITS[p.frequency]
  if ((await r.countDated(tx, userId, stockId, p.statement, p.frequency)) >= limit) throw periodLimit(limit)
}

export async function create(db: Db, now: Clock, userId: string, stockId: string, body: unknown, r: FinancialsRepo = financialsRepo): Promise<FinancialPeriod> {
  const parsed = financialPeriodInput({ today: today(now) }).safeParse(body)
  if (!parsed.success) throw invalid(issues(parsed.error))
  const nul = nulErrors(parsed.data)
  if (nul.length > 0) throw invalid(nul)
  const p = parsed.data

  try {
    return await db.transaction(async (tx) => {
      await lockFinancials(tx, stockId)
      const stockCurrency = await r.findStockCurrency(tx, userId, stockId)
      if (stockCurrency === undefined) throw notFound()
      const ids = await resolveItems(tx, r, userId, stockId, p.statement, Object.keys(p.values), 'values')
      const existing = await r.findPeriodByKey(tx, userId, stockId, p)
      if (existing) throw periodExists(existing.id)
      await assertRoom(tx, r, userId, stockId, p)
      const at = now()
      const row = await r.insertPeriod(tx, userId, {
        id: uuidv7(),
        stockId,
        statement: p.statement,
        frequency: p.frequency,
        isTtm: p.ttm,
        periodEnd: p.periodEnd,
        currency: p.currency ?? stockCurrency,
        fiscalLabel: p.fiscalLabel,
        sourceNote: p.sourceNote,
        retrievedAt: p.retrievedAt === null ? null : new Date(p.retrievedAt),
        createdAt: at,
        updatedAt: at,
      })
      await r.upsertValues(
        tx,
        userId,
        Object.entries(p.values).map(([key, value]) => ({ periodId: row.id, lineItemId: ids.get(key) as string, value, source: 'manual' as const })),
        at,
      )
      return snapshotOf(tx, r, userId, row)
    })
  } catch (e) {
    throw await mapConflict(db, r, userId, stockId, p, e)
  }
}

/** A unique violation that slipped past the lock-guarded check becomes the same 409. */
async function mapConflict(db: Db, r: FinancialsRepo, userId: string, stockId: string, key: { statement: Statement; frequency: 'annual' | 'quarterly'; ttm: boolean; periodEnd: string | null }, e: unknown): Promise<unknown> {
  const pg = pgError(e)
  if (pg?.code === '23505') {
    const existing = await r.findPeriodByKey(db, userId, stockId, key)
    if (existing) return periodExists(existing.id)
  }
  if (pg?.code === '23503') return notFound()
  return e
}

export async function update(db: Db, now: Clock, userId: string, stockId: string, id: string, body: unknown, r: FinancialsRepo = financialsRepo): Promise<FinancialPeriod> {
  const parsed = financialPeriodPatch({ today: today(now) }).safeParse(body)
  if (!parsed.success) throw invalid(issues(parsed.error))
  const patch = parsed.data
  const nul = nulErrors(patch)
  if (nul.length > 0) throw invalid(nul)

  return db.transaction(async (tx) => {
    await lockFinancials(tx, stockId)
    const current = await r.findPeriod(tx, userId, stockId, id)
    if (!current) throw notFound()
    if (patch.periodEnd !== undefined && current.isTtm) throw invalid([{ path: 'periodEnd', message: MESSAGES.financialTtmNoEnd }])

    const changes: Omit<repo.PeriodChanges, 'updatedAt'> = {
      ...(patch.periodEnd !== undefined && patch.periodEnd !== current.periodEnd && { periodEnd: patch.periodEnd }),
      ...(patch.currency !== undefined && patch.currency !== current.currency && { currency: patch.currency }),
      ...(patch.fiscalLabel !== undefined && patch.fiscalLabel !== current.fiscalLabel && { fiscalLabel: patch.fiscalLabel }),
    }
    if (changes.periodEnd !== undefined) {
      const taken = await r.findPeriodByKey(tx, userId, stockId, { ...current, ttm: false, periodEnd: changes.periodEnd })
      if (taken && taken.id !== id) throw periodExists(taken.id)
    }

    const stored = await r.listPeriodValues(tx, userId, id)
    const items = await r.listItems(tx, userId, stockId, current.statement)
    const idOfKey = new Map(items.map((i) => [i.key, i.id]))
    const keyOfId = new Map(items.map((i) => [i.id, i.key]))
    const storedByKey = new Map(stored.map((v) => [keyOfId.get(v.lineItemId) as string, v]))

    const sets: [string, string][] = []
    const removals: string[] = []
    for (const [key, value] of Object.entries(patch.values ?? {})) {
      const have = storedByKey.get(key)
      if (value === null) {
        if (have) removals.push(have.lineItemId)
      } else if (!have || canonicalValue(have.value) !== value || have.source !== 'manual') sets.push([key, value])
    }

    if (Object.keys(changes).length === 0 && sets.length === 0 && removals.length === 0) return snapshotOf(tx, r, userId, current)

    const at = now()
    const ids = await resolveItems(tx, r, userId, stockId, current.statement, sets.map(([k]) => k), 'values')
    try {
      const row = await r.updatePeriod(tx, userId, stockId, id, { ...changes, updatedAt: at })
      if (!row) throw notFound()
      await r.deleteValues(tx, userId, id, removals)
      await r.upsertValues(tx, userId, sets.map(([key, value]) => ({ periodId: id, lineItemId: (ids.get(key) ?? idOfKey.get(key)) as string, value, source: 'manual' as const })), at)
      return snapshotOf(tx, r, userId, row)
    } catch (e) {
      const pg = pgError(e)
      if (pg?.code === '23505' && changes.periodEnd !== undefined) {
        const taken = await r.findPeriodByKey(tx, userId, stockId, { ...current, ttm: false, periodEnd: changes.periodEnd })
        if (taken) throw periodExists(taken.id)
      }
      throw e
    }
  })
}

export async function remove(db: Db, userId: string, stockId: string, id: string, r: FinancialsRepo = financialsRepo): Promise<{ snapshot: FinancialPeriod }> {
  return db.transaction(async (tx) => {
    await lockFinancials(tx, stockId)
    const current = await r.findPeriod(tx, userId, stockId, id)
    if (!current) throw notFound()
    const snapshot = await snapshotOf(tx, r, userId, current)
    await r.deletePeriod(tx, userId, stockId, id)
    return { snapshot }
  })
}

const RESTORE_KEYS = ['id', 'stockId', 'statement', 'frequency', 'ttm', 'periodEnd', 'currency', 'fiscalLabel', 'sourceNote', 'retrievedAt', 'createdAt', 'updatedAt', 'values']
const Stamps = z.object({ id: z.uuid(), stockId: z.string(), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime() })
const SnapshotValues = z.record(z.string(), z.object({ value: z.string(), source: z.enum(VALUE_SOURCES) }).strict())

/** Puts a whole deleted period back with its id, times, sources and provenance (Undo). */
export async function restore(db: Db, now: Clock, userId: string, stockId: string, body: unknown, r: FinancialsRepo = financialsRepo): Promise<FinancialPeriod> {
  const entry = (body as { entry?: unknown } | null)?.entry
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) throw invalid([{ path: 'entry', message: 'is required' }])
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
  const sourced = SnapshotValues.safeParse(raw['values'])
  if (!sourced.success) errors.push(...issues(sourced.error, 'entry.values.'))
  const currency = z.enum(FINANCIAL_CURRENCIES).safeParse(raw['currency'])
  if (!currency.success) errors.push({ path: 'entry.currency', message: MESSAGES.required })

  const fields = {
    ...Object.fromEntries(Object.entries(raw).filter(([k]) => ['statement', 'frequency', 'ttm', 'periodEnd', 'currency', 'fiscalLabel', 'sourceNote', 'retrievedAt'].includes(k))),
    values: sourced.success ? Object.fromEntries(Object.entries(sourced.data).map(([k, v]) => [k, v.value])) : {},
  }
  const parsed = financialPeriodInput({ today: today(now) }).safeParse(fields)
  if (!parsed.success) errors.push(...issues(parsed.error, 'entry.'))
  else errors.push(...nulErrors(parsed.data, 'entry.'))
  if (errors.length > 0 || !parsed.success || !stamps.success || !sourced.success || !currency.success) throw invalid(errors)
  const p = parsed.data

  try {
    return await db.transaction(async (tx) => {
      await lockFinancials(tx, stockId)
      if ((await r.findStockCurrency(tx, userId, stockId)) === undefined) throw notFound()
      const existing = await r.findPeriodByKey(tx, userId, stockId, p)
      if (existing) throw periodExists(existing.id)
      if (await r.findPeriod(tx, userId, stockId, stamps.data.id)) throw periodExists(stamps.data.id)
      await assertRoom(tx, r, userId, stockId, p)
      const ids = await resolveItems(tx, r, userId, stockId, p.statement, Object.keys(p.values), 'entry.values', true)
      const row = await r.insertPeriod(tx, userId, {
        id: stamps.data.id,
        stockId,
        statement: p.statement,
        frequency: p.frequency,
        isTtm: p.ttm,
        periodEnd: p.periodEnd,
        currency: currency.data,
        fiscalLabel: p.fiscalLabel,
        sourceNote: p.sourceNote,
        retrievedAt: p.retrievedAt === null ? null : new Date(p.retrievedAt),
        createdAt: new Date(stamps.data.createdAt),
        updatedAt: new Date(stamps.data.updatedAt),
      })
      await r.upsertValues(
        tx,
        userId,
        Object.entries(p.values).map(([key, value]) => ({ periodId: row.id, lineItemId: ids.get(key) as string, value, source: sourced.data[key]?.source ?? 'manual' })),
        new Date(stamps.data.updatedAt),
      )
      return snapshotOf(tx, r, userId, row)
    })
  } catch (e) {
    throw await mapConflict(db, r, userId, stockId, p, e)
  }
}
