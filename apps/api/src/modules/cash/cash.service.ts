import { z } from 'zod'
import {
  CASH_KINDS,
  CashEntryInput,
  CashPatch,
  MAX_CASH_ENTRIES,
  conversionReceived,
  latestThesisDate,
  parseDecimal,
  type CashCurrency,
  type CashEntry,
} from '@investhesis/domain'
import type { Db, DbOrTx } from '../../db/client.ts'
import { AppError, type FieldError } from '../../lib/app-error.ts'
import { pgError } from '../lists/lists.repository.ts'
import { lockPortfolios } from '../portfolios/portfolio-lock.ts'
import { findOwnedPortfolio } from '../portfolios/portfolios.repository.ts'
import { assertCash, balancesOf, ledgerOf, toEntry, type Ledger } from './cash-check.ts'
import { CASH_PKEYS, cashRepo, type CashRepo, type CashRow, type NewCash, type StockRef } from './cash.repository.ts'

type Clock = () => Date
type Input = z.output<ReturnType<typeof CashEntryInput>>
type Fields = Pick<NewCash, 'entryDate' | 'entryTime' | 'currency' | 'amount' | 'rate' | 'amountReceived' | 'stockId' | 'note'>

const notFound = () => new AppError({ status: 404, code: 'not_found' })
const invalid = (errors: FieldError[]) => new AppError({ status: 400, code: 'validation_failed', errors })
const issues = (error: z.ZodError, prefix = ''): FieldError[] => error.issues.map((i) => ({ path: prefix + i.path.join('.'), message: i.message }))
const sameDecimal = (a: string | null, b: string | null, scale: number) => (a === null || b === null ? a === b : parseDecimal(a, scale) === parseDecimal(b, scale))

/** What a conversion pays out, refused when it rounds to nothing or would not fit the column (14 digits before the point). */
function received(from: CashCurrency, amount: string, rate: string): string {
  const out = conversionReceived(from, amount, rate)
  if (!/[1-9]/.test(out)) throw invalid([{ path: 'amount', message: 'is too small: the amount received would round to zero' }])
  if ((out.split('.')[0] ?? '').length > 14) throw invalid([{ path: 'amount', message: 'is too large to convert at this rate' }])
  return out
}

async function checkStock(tx: DbOrTx, r: CashRepo, userId: string, portfolioId: string, stockId: string): Promise<void> {
  if (!(await r.stockRefs(tx, userId, [stockId])).has(stockId)) throw new AppError({ status: 404, code: 'not_found', extensions: { field: 'stockId' } })
  if (!(await r.stockTradedIn(tx, userId, portfolioId, stockId))) throw new AppError({ status: 409, code: 'dividend_stock_not_in_portfolio' })
}

async function fieldsOf(tx: DbOrTx, r: CashRepo, userId: string, portfolio: { id: string; currency: CashCurrency | null }, v: Input): Promise<Fields> {
  const base = { entryDate: v.date, entryTime: v.time, note: v.note, amount: v.amount }
  if (v.kind === 'conversion') return { ...base, currency: v.from, rate: v.rate, amountReceived: received(v.from, v.amount, v.rate), stockId: null }
  if (v.kind === 'dividend') {
    if (portfolio.currency === null) throw new AppError({ status: 409, code: 'portfolio_currency_unset', extensions: { portfolioId: portfolio.id } })
    await checkStock(tx, r, userId, portfolio.id, v.stockId)
    return { ...base, currency: portfolio.currency, rate: null, amountReceived: null, stockId: v.stockId }
  }
  return { ...base, currency: v.currency, rate: null, amountReceived: null, stockId: null }
}

async function lockedPortfolio(tx: DbOrTx, userId: string, portfolioId: string) {
  await lockPortfolios(tx, userId)
  const portfolio = await findOwnedPortfolio(tx, userId, portfolioId)
  if (!portfolio) throw notFound()
  return portfolio
}

async function entryOut(tx: DbOrTx, r: CashRepo, userId: string, row: CashRow) {
  const entry = toEntry(row)
  const stock = entry.stockId === null ? null : ((await r.stockRefs(tx, userId, [entry.stockId])).get(entry.stockId) ?? null)
  return { ...entry, stock }
}

async function answer(tx: DbOrTx, r: CashRepo, userId: string, row: CashRow, ledger: Ledger) {
  return { entry: await entryOut(tx, r, userId, row), balances: balancesOf(ledger) }
}

export async function list(db: Db, userId: string, portfolioId: string, r: CashRepo = cashRepo) {
  if (!(await findOwnedPortfolio(db, userId, portfolioId))) throw notFound()
  const ledger = await ledgerOf(db, userId, portfolioId)
  const ids = [...new Set(ledger.map((row) => (row.source === 'cash' ? row.item.stockId : row.item.stockId)).filter((id): id is string => id !== null))]
  const refs = await r.stockRefs(db, userId, ids)
  const ref = (id: string | null): StockRef | null => (id === null ? null : (refs.get(id) ?? null))
  const entries = ledger
    .map((row) => {
      const money = { thb: row.thb, usd: row.usd, balanceThb: row.balanceThb, balanceUsd: row.balanceUsd }
      if (row.source === 'trade') {
        const { id, date, time, stockId } = row.item
        return { source: 'trade' as const, id, kind: row.kind, date, time, ...money, stock: ref(stockId) }
      }
      const { stockId, ...rest } = row.item
      return { source: 'cash' as const, ...rest, ...money, stock: ref(stockId) }
    })
    .reverse()
  return { balances: balancesOf(ledger), entries }
}

export async function create(db: Db, now: Clock, userId: string, portfolioId: string, body: unknown, r: CashRepo = cashRepo) {
  const parsed = CashEntryInput({ today: latestThesisDate(now()) }).safeParse(body)
  if (!parsed.success) throw invalid(issues(parsed.error))
  return db.transaction(async (tx) => {
    const portfolio = await lockedPortfolio(tx, userId, portfolioId)
    const fields = await fieldsOf(tx, r, userId, portfolio, parsed.data)
    if ((await r.countEntries(tx, userId, portfolioId)) >= MAX_CASH_ENTRIES) throw new AppError({ status: 409, code: 'cash_entry_limit', extensions: { limit: MAX_CASH_ENTRIES } })
    const at = now()
    const row = await r.insertEntry(tx, userId, { ...fields, portfolioId, kind: parsed.data.kind, createdAt: at, updatedAt: at })
    const ledger = (await assertCash(tx, userId, [portfolioId])).get(portfolioId) as Ledger
    return answer(tx, r, userId, row, ledger)
  })
}

export async function update(db: Db, now: Clock, userId: string, portfolioId: string, id: string, body: unknown, r: CashRepo = cashRepo) {
  const today = latestThesisDate(now())
  return db.transaction(async (tx) => {
    await lockedPortfolio(tx, userId, portfolioId)
    const current = await r.findEntry(tx, userId, portfolioId, id)
    if (!current) throw notFound()
    const parsed = CashPatch({ today, kind: current.kind }).safeParse(body)
    if (!parsed.success) throw invalid(issues(parsed.error))
    const p = parsed.data
    const amount = p.amount ?? current.amount
    const currency = current.kind === 'conversion' ? (p.from ?? current.currency) : (p.currency ?? current.currency)
    const rate = p.rate ?? current.rate
    const next: Fields = {
      entryDate: p.date ?? current.entryDate,
      entryTime: p.time === undefined ? current.entryTime : p.time,
      currency,
      amount,
      rate,
      amountReceived: current.kind === 'conversion' && rate !== null ? received(currency, amount, rate) : null,
      stockId: p.stockId ?? current.stockId,
      note: p.note === undefined ? current.note : p.note,
    }
    if (p.stockId !== undefined && p.stockId !== current.stockId) await checkStock(tx, r, userId, portfolioId, p.stockId)

    const sameTime = (current.entryTime === null ? null : current.entryTime.slice(0, 5)) === next.entryTime
    const changes = {
      ...(next.entryDate !== current.entryDate && { entryDate: next.entryDate }),
      ...(!sameTime && { entryTime: next.entryTime }),
      ...(next.currency !== current.currency && { currency: next.currency }),
      ...(!sameDecimal(next.amount, current.amount, 4) && { amount: next.amount }),
      ...(!sameDecimal(next.rate, current.rate, 6) && { rate: next.rate }),
      ...(!sameDecimal(next.amountReceived, current.amountReceived, 4) && { amountReceived: next.amountReceived }),
      ...(next.stockId !== current.stockId && { stockId: next.stockId }),
      ...(next.note !== current.note && { note: next.note }),
    }
    if (Object.keys(changes).length === 0) return answer(tx, r, userId, current, await ledgerOf(tx, userId, portfolioId))
    const row = await r.updateEntry(tx, userId, portfolioId, id, { ...changes, updatedAt: now() })
    if (!row) throw notFound()
    const ledger = (await assertCash(tx, userId, [portfolioId])).get(portfolioId) as Ledger
    return answer(tx, r, userId, row, ledger)
  })
}

export async function remove(db: Db, userId: string, portfolioId: string, id: string, r: CashRepo = cashRepo) {
  return db.transaction(async (tx) => {
    await lockedPortfolio(tx, userId, portfolioId)
    const row = await r.deleteEntry(tx, userId, portfolioId, id)
    if (!row) throw notFound()
    const ledger = (await assertCash(tx, userId, [portfolioId])).get(portfolioId) as Ledger
    return { snapshot: await entryOut(tx, r, userId, row), balances: balancesOf(ledger) }
  })
}

const RESTORE_KEYS = ['id', 'portfolioId', 'kind', 'date', 'time', 'currency', 'amount', 'rate', 'amountReceived', 'stockId', 'note', 'seq', 'createdAt', 'updatedAt', 'stock']
const Stamps = z.object({ id: z.uuid(), seq: z.number().int().min(1), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime() })
/** A deleted stock leaves a dividend with no stock; the schema wants one, so this stands in while checking the rest. */
const NO_STOCK = '00000000-0000-4000-8000-000000000000'

/** The same checks as a new entry, per kind, on a stored snapshot; `opening` (never sent by a client) is checked as a patch with its fields required. */
function snapshotFields(raw: Record<string, unknown>, today: string): { fields?: Fields; errors: FieldError[] } {
  const { kind } = raw
  const common = { date: raw.date, time: raw.time, amount: raw.amount, note: raw.note }
  const currency = raw.currency === 'USD' || raw.currency === 'THB' ? raw.currency : undefined
  if (kind === 'opening') {
    const parsed = CashPatch({ today, kind: 'opening' }).safeParse({ date: raw.date, amount: raw.amount, note: raw.note })
    const errors = parsed.success ? [] : issues(parsed.error, 'entry.')
    for (const key of ['date', 'amount'] as const) if (raw[key] === undefined) errors.push({ path: `entry.${key}`, message: 'is required' })
    if (currency === undefined) errors.push({ path: 'entry.currency', message: 'must be one of: USD, THB' })
    if (errors.length > 0 || !parsed.success || currency === undefined) return { errors }
    const d = parsed.data
    return { errors, fields: { entryDate: d.date as string, entryTime: null, currency, amount: d.amount as string, rate: null, amountReceived: null, stockId: null, note: d.note ?? null } }
  }
  const body =
    kind === 'conversion' ? { kind, ...common, from: raw.currency, rate: raw.rate }
    : kind === 'dividend' ? { kind, ...common, stockId: raw.stockId ?? NO_STOCK }
    : { kind, ...common, currency: raw.currency }
  const parsed = CashEntryInput({ today }).safeParse(body)
  if (!parsed.success) return { errors: issues(parsed.error, 'entry.').map((e) => (e.path === 'entry.from' ? { ...e, path: 'entry.currency' } : e)) }
  const v = parsed.data
  const base = { entryDate: v.date, entryTime: v.time, note: v.note, amount: v.amount }
  if (v.kind === 'conversion') return { errors: [], fields: { ...base, currency: v.from, rate: v.rate, amountReceived: received(v.from, v.amount, v.rate), stockId: null } }
  if (v.kind === 'dividend') return { errors: [], fields: { ...base, currency: currency as CashCurrency, rate: null, amountReceived: null, stockId: raw.stockId === null || raw.stockId === undefined ? null : v.stockId } }
  return { errors: [], fields: { ...base, currency: v.currency, rate: null, amountReceived: null, stockId: null } }
}

/** Puts a whole deleted entry back with its id and seq (Undo). */
export async function restore(db: Db, now: Clock, userId: string, portfolioId: string, body: unknown, r: CashRepo = cashRepo) {
  const entry = (body as { entry?: unknown } | null)?.entry
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) throw invalid([{ path: 'entry', message: 'is required' }])
  const raw = entry as Record<string, unknown>
  const errors: FieldError[] = Object.keys(raw).filter((k) => !RESTORE_KEYS.includes(k)).map((k) => ({ path: `entry.${k}`, message: 'is not an accepted field' }))
  const stamps = Stamps.safeParse(raw)
  if (!stamps.success) errors.push(...issues(stamps.error, 'entry.'))
  else {
    if (Date.parse(stamps.data.createdAt) > Date.parse(stamps.data.updatedAt)) errors.push({ path: 'entry.updatedAt', message: 'must not be before createdAt' })
    if (Date.parse(stamps.data.updatedAt) > now().getTime()) errors.push({ path: 'entry.updatedAt', message: "can't be in the future" })
  }
  if (raw.portfolioId !== portfolioId) errors.push({ path: 'entry.portfolioId', message: 'must be the portfolio of this address' })
  const kind = CASH_KINDS.find((k) => k === raw.kind)
  if (kind === undefined) errors.push({ path: 'entry.kind', message: `must be one of: ${CASH_KINDS.join(', ')}` })
  const checked = kind === undefined ? { errors: [] } : snapshotFields(raw, latestThesisDate(now()))
  errors.push(...checked.errors)
  if (errors.length > 0 || !stamps.success || kind === undefined || !checked.fields) throw invalid(errors)

  const { id, seq, createdAt, updatedAt } = stamps.data
  return db.transaction(async (tx) => {
    await lockedPortfolio(tx, userId, portfolioId)
    if ((await r.countEntries(tx, userId, portfolioId)) >= MAX_CASH_ENTRIES) throw new AppError({ status: 409, code: 'cash_entry_limit', extensions: { limit: MAX_CASH_ENTRIES } })
    const fields = checked.fields as Fields
    // A stock deleted since the snapshot leaves the dividend with no stock, as the database would.
    const stockId = fields.stockId !== null && !(await r.stockRefs(tx, userId, [fields.stockId])).has(fields.stockId) ? null : fields.stockId
    let row: CashRow
    try {
      row = await r.restoreEntry(tx, userId, { ...fields, stockId, id, seq, portfolioId, kind, createdAt: new Date(createdAt), updatedAt: new Date(updatedAt) })
    } catch (e) {
      const pg = pgError(e)
      if (pg?.code === '23505' && CASH_PKEYS.includes(pg.constraint ?? '')) throw new AppError({ status: 409, code: 'cash_entry_exists', detail: 'An entry with this id already exists.' })
      throw e
    }
    const ledger = (await assertCash(tx, userId, [portfolioId])).get(portfolioId) as Ledger
    return answer(tx, r, userId, row, ledger)
  })
}

export const defaultRepo = cashRepo
export type { CashEntry }
