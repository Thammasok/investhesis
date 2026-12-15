import { z } from 'zod'
import {
  MAX_TRANSACTIONS_PER_STOCK,
  MESSAGES,
  firstNegativeByPortfolio,
  latestThesisDate,
  orderTransactions,
  parseDecimal,
  positionsOf,
  transactionInput,
  transactionPatch,
  type SharePosition,
  type Transaction,
  type TransactionCurrency,
} from '@investhesis/domain'
import type { Db, DbOrTx } from '../../db/client.ts'
import { AppError, type FieldError } from '../../lib/app-error.ts'
import { pgError } from '../lists/lists.repository.ts'
import { lockPortfolios } from '../portfolios/portfolio-lock.ts'
import { countPortfolios, ensureDefaultPortfolio, findOwnedPortfolio, listPortfolioRows } from '../portfolios/portfolios.repository.ts'
import { assertCash } from '../cash/cash-check.ts'
import { transactionsRepo, TRANSACTION_PKEYS, type NewTransaction, type TransactionRow, type TransactionsRepo } from './transactions.repository.ts'

type Clock = () => Date
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

const notFound = () => new AppError({ status: 404, code: 'not_found' })
const invalid = (errors: FieldError[]) => new AppError({ status: 400, code: 'validation_failed', errors })
const issues = (error: z.ZodError, prefix = ''): FieldError[] =>
  error.issues.map((i) => ({ path: prefix + i.path.join('.'), message: i.message }))

export function toTransaction(row: TransactionRow): Transaction {
  return {
    id: row.id,
    portfolioId: row.portfolioId,
    type: row.type,
    date: row.tradeDate,
    time: row.tradeTime === null ? null : row.tradeTime.slice(0, 5),
    shares: row.shares,
    price: row.price,
    fee: row.fee,
    currency: row.currency,
    note: row.note,
    openingBalance: row.openingBalance,
    seq: row.seq,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

const portfolioNotFound = () => new AppError({ status: 404, code: 'not_found', extensions: { field: 'portfolioId' } })

/**
 * The portfolio a new entry goes to. With portfolios, `portfolioId` is required and must be the
 * investor's own; with none it must be omitted and "Main" is created (FR-005, ADR-006).
 * Call under `lockPortfolios`.
 */
export async function resolvePortfolio(
  tx: DbOrTx,
  userId: string,
  requested: string | undefined,
  stockCurrency: TransactionCurrency,
): Promise<{ id: string; currency: TransactionCurrency }> {
  if ((await countPortfolios(tx, userId)) === 0) {
    if (requested !== undefined) throw portfolioNotFound()
    // Portfolio currency v1.1 FR-010: the auto-created Main takes the stock's trading currency.
    return { id: await ensureDefaultPortfolio(tx, userId, stockCurrency), currency: stockCurrency }
  }
  if (requested === undefined) throw invalid([{ path: 'portfolioId', message: MESSAGES.required }])
  const portfolio = await findOwnedPortfolio(tx, userId, requested)
  if (!portfolio) throw portfolioNotFound()
  // FR-008: a migrated portfolio has no currency yet, so it cannot take a new trade.
  if (portfolio.currency === null) {
    throw new AppError({ status: 409, code: 'portfolio_currency_unset', extensions: { portfolioId: portfolio.id } })
  }
  return { id: portfolio.id, currency: portfolio.currency }
}

/** Postgres text cannot hold NUL; refuse it so it is a 400, not a 500. */
const nulErrors = (note: string | null | undefined, prefix = ''): FieldError[] =>
  note?.includes('\u0000') ? [{ path: `${prefix}note`, message: 'must not contain a NUL character' }] : []

type Positions = { portfolioId: string; position: SharePosition }[]
type Answer = { transaction: Transaction; position: SharePosition; positions: Positions }

const sameDecimal = (a: string | null, b: string | null) =>
  a === null || b === null ? a === b : parseDecimal(a, 4) === parseDecimal(b, 4)

/** Runs `fn` in one transaction with the stock row locked; `fn` returns the next log and does its write. */
async function write<T>(
  db: Db,
  r: TransactionsRepo,
  userId: string,
  stockId: string,
  fn: (tx: Tx, stock: { currency: TransactionCurrency }, log: Transaction[]) => Promise<{ result: T; next: Transaction[]; cashPortfolios?: string[] }>,
  namesPortfolio = false,
): Promise<T> {
  return await db.transaction(async (tx) => {
    // Lock order (ADR-005): the portfolios lock, then the stock row.
    if (namesPortfolio) await lockPortfolios(tx, userId)
    const stock = await r.lockStock(tx, userId, stockId)
    if (!stock) throw notFound()
    const log = (await r.listEntries(tx, userId, stockId)).map(toTransaction)
    const { result, next, cashPortfolios } = await fn(tx, stock, log)
    // Portfolio Cash FR-006, after negative_position: every portfolio the write touched keeps a non-negative balance.
    if (cashPortfolios) await assertCash(tx, userId, cashPortfolios)
    await r.syncPositions(tx, userId, stockId, next)
    return result
  })
}

function checkNext(next: Transaction[], others: Transaction[], entry: Transaction, adding: boolean, log: Transaction[]): void {
  if (adding && log.length >= MAX_TRANSACTIONS_PER_STOCK) {
    throw new AppError({ status: 409, code: 'transaction_limit', extensions: { limit: MAX_TRANSACTIONS_PER_STOCK } })
  }
  const other = others[0]
  if (other && other.currency !== entry.currency) {
    throw new AppError({ status: 409, code: 'currency_mismatch', extensions: { currency: other.currency } })
  }
  assertNotNegative(next)
}

function assertNotNegative(next: Transaction[]): void {
  const negative = firstNegativeByPortfolio(next)
  if (negative !== null) throw new AppError({ status: 409, code: 'negative_position', extensions: { date: negative.date, portfolioId: negative.portfolioId } })
}

/** Every portfolio with an entry (sold-out included), in portfolio name order. */
async function positionsIn(db: DbOrTx, userId: string, log: Transaction[]): Promise<{ total: SharePosition; positions: Positions }> {
  const { byPortfolio, total } = positionsOf(log)
  const order = await listPortfolioRows(db, userId)
  const positions = order.filter((p) => byPortfolio.has(p.id)).map((p) => ({ portfolioId: p.id, position: byPortfolio.get(p.id) as SharePosition }))
  return { total, positions }
}

async function answer(db: DbOrTx, userId: string, log: Transaction[], changed: Transaction | undefined, extra: object = {}) {
  const { total, positions } = await positionsIn(db, userId, log)
  return { position: total, positions, ...(changed ? { transaction: changed } : {}), ...extra }
}

export async function list(db: Db, userId: string, stockId: string, r: TransactionsRepo = transactionsRepo) {
  if (!(await r.stockExists(db, userId, stockId))) throw notFound()
  const log = (await r.listEntries(db, userId, stockId)).map(toTransaction)
  const ordered = orderTransactions(log).reverse()
  const { total, positions } = await positionsIn(db, userId, log)
  return {
    position: total,
    positions,
    heldUnknown: log.length === 0 && (await r.isHeldUnknown(db, userId, stockId)),
    transactions: ordered,
  }
}

/** GET /portfolios/{id}/transactions: every trade of one of the caller's portfolios, newest first, with its stock. */
export async function listForPortfolio(db: Db, userId: string, portfolioId: string, r: TransactionsRepo = transactionsRepo) {
  if (!(await findOwnedPortfolio(db, userId, portfolioId))) throw notFound()
  const rows = await r.listEntriesForPortfolio(db, userId, portfolioId)
  return { transactions: rows.map(({ entry, stock }) => ({ ...toTransaction(entry), stock })) }
}

function newRow(stockId: string, portfolioId: string, v: z.output<ReturnType<typeof transactionInput>>, currency: TransactionCurrency): NewTransaction {
  return ({
    stockId,
    portfolioId,
    type: v.type,
    tradeDate: v.date,
    tradeTime: v.time,
    shares: v.shares,
    price: v.price,
    fee: v.fee,
    currency,
    note: v.note,
  })
}

/** Adds one entry; `defaults` is the clock-checked input. Also used by POST /stocks firstBuy. */
export async function addInTx(
  tx: DbOrTx,
  r: TransactionsRepo,
  userId: string,
  stockId: string,
  currency: TransactionCurrency,
  log: Transaction[],
  body: z.output<ReturnType<typeof transactionInput>>,
  at: Date,
  portfolioId: string,
): Promise<{ transaction: Transaction; next: Transaction[] }> {
  const row = await r.insertEntry(tx, userId, { ...newRow(stockId, portfolioId, body, currency), createdAt: at, updatedAt: at })
  const transaction = toTransaction(row)
  const next = [...log, transaction]
  checkNext(next, log, transaction, true, log)
  return { transaction, next }
}

export async function create(
  db: Db,
  now: Clock,
  userId: string,
  stockId: string,
  body: unknown,
  r: TransactionsRepo = transactionsRepo,
): Promise<Answer> {
  const parsed = transactionInput({ today: latestThesisDate(now()) }).safeParse(body)
  if (!parsed.success) throw invalid(issues(parsed.error))
  const nul = nulErrors(parsed.data.note)
  if (nul.length > 0) throw invalid(nul)
  return write(db, r, userId, stockId, async (tx, stock, log) => {
    const portfolio = await resolvePortfolio(tx, userId, parsed.data.portfolioId, stock.currency)
    const { transaction, next } = await addInTx(tx, r, userId, stockId, portfolio.currency, log, parsed.data, now(), portfolio.id)
    return { result: (await answer(tx, userId, next, transaction)) as Answer, next, cashPortfolios: [portfolio.id] }
  }, true)
}

export async function update(
  db: Db,
  now: Clock,
  userId: string,
  stockId: string,
  id: string,
  body: unknown,
  r: TransactionsRepo = transactionsRepo,
): Promise<Answer> {
  const today = latestThesisDate(now())
  const patch = transactionPatch({ today }).safeParse(body)
  if (!patch.success) throw invalid(issues(patch.error))
  return write(db, r, userId, stockId, async (tx, _stock, log) => {
    const current = log.find((t) => t.id === id)
    if (!current) throw notFound()
    const merged: Record<string, unknown> = {
      portfolioId: current.portfolioId,
      type: current.type,
      date: current.date,
      time: current.time,
      shares: current.shares,
      price: current.price,
      fee: current.fee,
      note: current.note,
    }
    for (const [key, value] of Object.entries(patch.data)) if (value !== undefined) merged[key] = value
    const parsed = transactionInput({ today }).safeParse(merged)
    if (!parsed.success) throw invalid(issues(parsed.error))
    const nul = nulErrors(parsed.data.note)
    if (nul.length > 0) throw invalid(nul)
    const v = parsed.data
    const currency = current.currency // FR-009: an edit or a move keeps the stored currency
    const portfolioId = v.portfolioId ?? current.portfolioId
    if (portfolioId !== current.portfolioId && !(await findOwnedPortfolio(tx, userId, portfolioId))) throw portfolioNotFound()
    const changes = {
      ...(portfolioId !== current.portfolioId && { portfolioId }),
      ...(v.type !== current.type && { type: v.type }),
      ...(v.date !== current.date && { tradeDate: v.date }),
      ...(v.time !== current.time && { tradeTime: v.time }),
      ...(!sameDecimal(v.shares, current.shares) && { shares: v.shares }),
      ...(!sameDecimal(v.price, current.price) && { price: v.price }),
      ...(!sameDecimal(v.fee, current.fee) && { fee: v.fee }),
      ...(currency !== current.currency && { currency }),
      ...(v.note !== current.note && { note: v.note }),
    }
    if (Object.keys(changes).length === 0) return { result: (await answer(tx, userId, log, current)) as Answer, next: log }

    const others = log.filter((t) => t.id !== id)
    const updated: Transaction = {
      ...current,
      portfolioId,
      type: v.type,
      date: v.date,
      time: v.time,
      shares: v.shares,
      price: v.price,
      fee: v.fee,
      currency,
      note: v.note,
    }
    const next = [...others, updated]
    checkNext(next, others, updated, false, log)
    const row = await r.updateEntry(tx, userId, stockId, id, { ...changes, updatedAt: now() })
    if (!row) throw notFound()
    const saved = toTransaction(row)
    const finalLog = next.map((t) => (t.id === id ? saved : t))
    return { result: (await answer(tx, userId, finalLog, saved)) as Answer, next: finalLog, cashPortfolios: [current.portfolioId, portfolioId] }
  }, true)
}

export async function remove(
  db: Db,
  userId: string,
  stockId: string,
  id: string,
  r: TransactionsRepo = transactionsRepo,
) {
  return write(db, r, userId, stockId, async (tx, _stock, log) => {
    const current = log.find((t) => t.id === id)
    if (!current) throw notFound()
    const next = log.filter((t) => t.id !== id)
    assertNotNegative(next)
    await r.deleteEntry(tx, userId, stockId, id)
    const { total, positions } = await positionsIn(tx, userId, next)
    return { result: { snapshot: current, position: total, positions }, next, cashPortfolios: [current.portfolioId] }
  }, true)
}

const RESTORE_KEYS = ['id', 'portfolioId', 'type', 'date', 'time', 'shares', 'price', 'fee', 'currency', 'note', 'openingBalance', 'seq', 'createdAt', 'updatedAt']
const Stamps = z.object({
  id: z.uuid(),
  seq: z.number().int().min(1),
  openingBalance: z.boolean(),
  portfolioId: z.uuid(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})

/** Puts a whole deleted entry back with its id and seq (Undo). */
export async function restore(
  db: Db,
  now: Clock,
  userId: string,
  stockId: string,
  body: unknown,
  r: TransactionsRepo = transactionsRepo,
): Promise<Answer> {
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
    if (Date.parse(stamps.data.createdAt) > Date.parse(stamps.data.updatedAt)) errors.push({ path: 'entry.updatedAt', message: 'must not be before createdAt' })
    if (Date.parse(stamps.data.updatedAt) > now().getTime()) errors.push({ path: 'entry.updatedAt', message: "can't be in the future" })
  }
  if (raw.currency === undefined) errors.push({ path: 'entry.currency', message: 'is required' })
  const fields = Object.fromEntries(Object.entries(raw).filter(([k]) => ['type', 'date', 'time', 'shares', 'price', 'fee', 'note'].includes(k)))
  if (raw.currency !== undefined && raw.currency !== 'USD' && raw.currency !== 'THB') errors.push({ path: 'entry.currency', message: 'must be one of: USD, THB' })
  const parsed = transactionInput({ today: latestThesisDate(now()) }).safeParse(fields)
  if (!parsed.success) errors.push(...issues(parsed.error, 'entry.'))
  else errors.push(...nulErrors(parsed.data.note, 'entry.'))
  if (errors.length > 0 || !parsed.success || !stamps.success) throw invalid(errors)

  const v = parsed.data
  const currency: TransactionCurrency = raw.currency === 'THB' ? 'THB' : 'USD'
  return write(db, r, userId, stockId, async (tx, _stock, log) => {
    // A portfolio deleted since the snapshot was taken (or never the investor's) cannot take the entry back.
    if (!(await findOwnedPortfolio(tx, userId, stamps.data.portfolioId))) {
      throw new AppError({ status: 409, code: 'portfolio_gone', detail: 'The portfolio of this entry no longer exists.' })
    }
    let row: TransactionRow
    try {
      row = await r.restoreEntry(tx, userId, {
        ...newRow(stockId, stamps.data.portfolioId, v, currency),
        id: stamps.data.id,
        seq: stamps.data.seq,
        openingBalance: stamps.data.openingBalance,
        createdAt: new Date(stamps.data.createdAt),
        updatedAt: new Date(stamps.data.updatedAt),
      })
    } catch (e) {
      const pg = pgError(e)
      if (pg?.code === '23505' && TRANSACTION_PKEYS.includes(pg.constraint ?? '')) {
        throw new AppError({ status: 409, code: 'transaction_exists', detail: 'An entry with this id already exists.' })
      }
      throw e
    }
    const transaction = toTransaction(row)
    const next = [...log, transaction]
    checkNext(next, log, transaction, true, log)
    return { result: (await answer(tx, userId, next, transaction)) as Answer, next, cashPortfolios: [stamps.data.portfolioId] }
  }, true)
}

export const defaultRepo = transactionsRepo
