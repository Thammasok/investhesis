import {
  MAX_PORTFOLIOS,
  portfolioKey,
  type Portfolio,
  type PortfolioCurrency,
  type PortfolioInput,
  type PortfolioMove,
  type PortfolioPatch,
  type PortfolioRestore,
  type PortfolioSummary,
} from '@investhesis/domain'
import type { Db, DbOrTx } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { assertCash } from '../cash/cash-check.ts'
import { syncPositions } from '../transactions/holdings-writes.ts'
import { listEntries } from '../transactions/transactions.repository.ts'
import { toTransaction } from '../transactions/transactions.service.ts'
import { lockPortfolios } from './portfolio-lock.ts'
import { portfoliosRepo, type PortfolioRow, type PortfolioSummaryRow, type PortfoliosRepo } from './portfolios.repository.ts'

export { portfoliosRepo, type PortfoliosRepo }

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export const toSummary = (r: PortfolioSummaryRow): PortfolioSummary => ({
  id: r.id,
  name: r.name,
  description: r.description,
  currency: r.currency,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
  heldStocks: r.heldStocks,
  transactions: r.transactions,
  costBasis: { USD: r.costUsd, THB: r.costThb },
  cash: { THB: r.cashThb, USD: r.cashUsd },
})

const toPortfolio = (r: PortfolioRow): Portfolio => ({
  id: r.id,
  name: r.name,
  description: r.description,
  currency: r.currency,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
})

const notFound = () => new AppError({ status: 404, code: 'not_found' })
const limitError = () =>
  new AppError({ status: 409, code: 'portfolio_limit', detail: `An investor can have at most ${MAX_PORTFOLIOS} portfolios.`, extensions: { limit: MAX_PORTFOLIOS } })
const exists = (row: { id: string; name: string }) =>
  new AppError({ status: 409, code: 'portfolio_exists', extensions: { existingId: row.id, existingName: row.name } })

async function summaryOf(db: DbOrTx, r: PortfoliosRepo, userId: string, id: string): Promise<PortfolioSummary> {
  const row = (await r.listPortfolioSummaries(db, userId)).find((p) => p.id === id)
  if (!row) throw notFound()
  return toSummary(row)
}

/** The investor's portfolios in name order. Never writes: an investor with none gets an empty list. */
export async function listPortfolios(db: Db, userId: string, r: PortfoliosRepo = portfoliosRepo): Promise<PortfolioSummary[]> {
  return (await r.listPortfolioSummaries(db, userId)).map(toSummary)
}

export async function createPortfolio(db: Db, userId: string, input: PortfolioInput, r: PortfoliosRepo = portfoliosRepo): Promise<PortfolioSummary> {
  return db.transaction(async (tx) => {
    await lockPortfolios(tx, userId)
    const all = await r.listPortfolioRows(tx, userId)
    const key = portfolioKey(input.name)
    const same = all.find((p) => p.nameKey === key)
    if (same) throw exists(same)
    if (all.length >= MAX_PORTFOLIOS) throw limitError()
    const id = crypto.randomUUID()
    await r.insertPortfolio(tx, { id, userId, name: input.name, nameKey: key, description: input.description ?? null, currency: input.currency })
    return summaryOf(tx, r, userId, id)
  })
}

export async function patchPortfolio(db: Db, userId: string, id: string, patch: PortfolioPatch, r: PortfoliosRepo = portfoliosRepo): Promise<PortfolioSummary> {
  return db.transaction(async (tx) => {
    await lockPortfolios(tx, userId)
    const current = await r.findOwnedPortfolio(tx, userId, id)
    if (!current) throw notFound()
    const changes: { name?: string; nameKey?: string; description?: string | null; currency?: PortfolioCurrency } = {}
    if (patch.name !== undefined && patch.name !== current.name) {
      const key = portfolioKey(patch.name)
      const clash = (await r.listPortfolioRows(tx, userId)).find((p) => p.nameKey === key && p.id !== id)
      if (clash) throw exists(clash)
      changes.name = patch.name
      changes.nameKey = key
    }
    if (patch.description !== undefined && patch.description !== current.description) changes.description = patch.description
    if (patch.currency !== undefined && patch.currency !== current.currency) {
      // Stored NULL (a migrated portfolio) may always be set once; a set currency is locked by any trade.
      if (current.currency !== null) {
        const used = await r.countTransactionsIn(tx, userId, id)
        if (used > 0) {
          throw new AppError({
            status: 409,
            code: 'portfolio_currency_locked',
            detail: 'This portfolio has transactions, so its currency cannot change.',
            extensions: { currency: current.currency, transactions: used },
          })
        }
      }
      changes.currency = patch.currency
    }
    if (Object.keys(changes).length > 0) await r.updatePortfolio(tx, userId, id, changes)
    return summaryOf(tx, r, userId, id)
  })
}

const notEmpty = (transactions: number, cashEntries = 0) =>
  new AppError({ status: 409, code: 'portfolio_not_empty', detail: 'This portfolio still has transactions or cash entries.', extensions: { transactions, cashEntries } })

export async function deletePortfolio(db: Db, userId: string, id: string, r: PortfoliosRepo = portfoliosRepo): Promise<{ snapshot: Portfolio }> {
  try {
    return await db.transaction(async (tx) => {
      await lockPortfolios(tx, userId)
      const current = await r.findOwnedPortfolio(tx, userId, id)
      if (!current) throw notFound()
      const used = await r.countTransactionsIn(tx, userId, id)
      const cash = await r.countCashEntriesIn(tx, userId, id)
      if (used > 0 || cash > 0) throw notEmpty(used, cash)
      if ((await r.countPortfolios(tx, userId)) <= 1) {
        throw new AppError({ status: 409, code: 'last_portfolio', detail: 'The last portfolio cannot be deleted.' })
      }
      await r.deletePortfolio(tx, userId, id)
      return { snapshot: toPortfolio(current) }
    })
  } catch (error) {
    // The FK is the backstop: a trade that slipped in leaves the delete refused, not half done.
    if ((error as { code?: string; cause?: { code?: string } }).code === '23503' || (error as { cause?: { code?: string } }).cause?.code === '23503') {
      throw notEmpty(0, 0)
    }
    throw error
  }
}

export async function restorePortfolio(db: Db, userId: string, body: PortfolioRestore, r: PortfoliosRepo = portfoliosRepo): Promise<PortfolioSummary> {
  const { entry } = body
  try {
    return await restoreInTx(db, userId, entry, r)
  } catch (error) {
    // The id is the primary key for every investor: another investor's live id clashes in the insert.
    // It answers the same 409 as the investor's own live id, and says nothing about whose it is.
    const pg = error as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } }
    const code = pg.code ?? pg.cause?.code
    const constraint = pg.constraint ?? pg.cause?.constraint
    if (code === '23505' && constraint?.endsWith('_pkey')) throw new AppError({ status: 409, code: 'portfolio_restore_exists' })
    throw error
  }
}

async function restoreInTx(db: Db, userId: string, entry: PortfolioRestore['entry'], r: PortfoliosRepo): Promise<PortfolioSummary> {
  return db.transaction(async (tx) => {
    await lockPortfolios(tx, userId)
    const all = await r.listPortfolioRows(tx, userId)
    if (all.some((p) => p.id === entry.id)) throw new AppError({ status: 409, code: 'portfolio_restore_exists' })
    const key = portfolioKey(entry.name)
    const same = all.find((p) => p.nameKey === key)
    if (same) throw exists(same)
    if (all.length >= MAX_PORTFOLIOS) throw limitError()
    await r.insertPortfolio(tx, {
      id: entry.id,
      userId,
      name: entry.name,
      nameKey: key,
      description: entry.description,
      currency: entry.currency,
      createdAt: new Date(entry.createdAt),
      updatedAt: new Date(entry.updatedAt),
    })
    return summaryOf(tx, r, userId, entry.id)
  })
}

/** Moves every entry of `id` to `to` in one transaction, then refreshes both caches of each affected stock. */
export async function movePortfolio(
  db: Db,
  userId: string,
  id: string,
  body: PortfolioMove,
  r: PortfoliosRepo = portfoliosRepo,
): Promise<{ moved: number; stocks: number }> {
  if (body.to === id) throw new AppError({ status: 400, code: 'validation_failed', errors: [{ path: 'to', message: 'must be another portfolio' }] })
  return db.transaction(async (tx: Tx) => {
    await lockPortfolios(tx, userId)
    if (!(await r.findOwnedPortfolio(tx, userId, id)) || !(await r.findOwnedPortfolio(tx, userId, body.to))) throw notFound()
    const stockIds = await r.stockIdsIn(tx, userId, id)
    await r.lockStockRows(tx, userId, stockIds)
    const moved = await r.moveEntries(tx, userId, id, body.to)
    for (const stockId of stockIds) {
      const log = (await listEntries(tx, userId, stockId)).map(toTransaction)
      await syncPositions(tx, userId, stockId, log)
    }
    // Portfolio Cash FR-013: the trades leave one balance and land on another, so both are checked.
    await assertCash(tx, userId, [id, body.to])
    return { moved, stocks: stockIds.length }
  })
}
