import {
  CashEntryInput,
  StockInput,
  latestThesisDate,
  resolveEconomicCycle,
  transactionInput,
  type HeldMark,
  type StockChainRef,
  type StockPatch,
} from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import type { LensSource } from '../../db/schema/index.ts'
import { AppError, type FieldError } from '../../lib/app-error.ts'
import { uuidv7 } from '../../lib/ids.ts'
import { resolveChains, replaceMemberships } from '../chains/chain-refs.ts'
import { addMemberships, findOwnedList, pgError } from '../lists/lists.repository.ts'
import { lockChains } from '../chains/chain-lock.ts'
import { lockRelations } from '../relations/relation-lock.ts'
import { sweepOrphanCompanies } from '../relations/sweep.ts'
import { lockPortfolios } from '../portfolios/portfolio-lock.ts'
import { addInTx, resolvePortfolio } from '../transactions/transactions.service.ts'
import { transactionsRepo } from '../transactions/transactions.repository.ts'
import { assertCash } from '../cash/cash-check.ts'
import { cashRepo } from '../cash/cash.repository.ts'
import { deleteHolding, upsertHeldUnknown } from './holdings-writes.ts'
import * as repo from './stocks.repository.ts'

type Market = 'US' | 'TH'

const notFound = () => new AppError({ status: 404, code: 'not_found' })

/** The 12 lens fields whose origin lens_sources records (indexMembership is not a lens; chains are always the investor's own). */
export const LENS_KEYS = [
  'gicsSector',
  'setIndustryGroup',
  'size',
  'style',
  'economicCycle',
  'lynchType',
  'lifeCycle',
  'customers',
  'revenueTypes',
  'moat',
  'themes',
  'volatility',
] as const

const isSet = (v: unknown) => (Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined)

export type StockView = Omit<repo.StockRow, 'createdAt' | 'updatedAt' | 'lensSources' | 'market' | 'currency' | 'holding'> & {
  holding: repo.HoldingRow | null
  market: Market
  currency: 'USD' | 'THB'
  lensSources: Record<string, LensSource>
  createdAt: string
  updatedAt: string
}

export const view = (r: repo.StockRow): StockView => ({ ...r, market: r.market as Market, currency: r.currency as 'USD' | 'THB', createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() })

async function owned(db: Db, userId: string, id: string): Promise<repo.StockRow> {
  const row = await repo.findOwnedStock(db, userId, id)
  if (!row) throw notFound()
  return row
}

type Parsed = ReturnType<typeof StockInput.parse>

export function sourcesFor(input: Parsed, cycleSource: LensSource | null, previous: Record<string, LensSource> = {}, touched?: ReadonlySet<string>): Record<string, LensSource> {
  const out: Record<string, LensSource> = {}
  for (const key of LENS_KEYS) {
    if (!isSet(input[key])) continue
    if (key === 'economicCycle') {
      if (cycleSource) out[key] = cycleSource
    } else if (touched ? touched.has(key) : true) {
      out[key] = 'manual'
    } else if (previous[key]) {
      out[key] = previous[key]
    }
  }
  return out
}

/** Splits the chain refs off a stock write: what goes to the stocks row, and the refs go to the memberships separately. */
export function withoutChainFields<T extends { chains?: StockChainRef[] | undefined }>(input: T): Omit<T, 'chains'> {
  const { chains: _c, ...rest } = input
  return rest
}

/** Resolves the refs (creating missing names) and makes them the stock's whole set. Returns whether anything changed. */
export async function setStockChains(tx: Parameters<Parameters<Db['transaction']>[0]>[0], userId: string, stockId: string, refs: readonly StockChainRef[]): Promise<boolean> {
  const ids = await resolveChains(tx, userId, refs)
  return (await replaceMemberships(tx, userId, stockId, refs.map((r, i) => ({ chainId: ids[i] as string, position: r.position })))).changed
}

function toInput(row: repo.StockRow): Record<string, unknown> {
  const { id: _id, chains: _chains, currency: _currency, lensSources: _sources, listIds: _lists, holding: _holding, portfolios: _portfolios, favorite: _favorite, ceoStyle: _ceoStyle, createdAt: _c, updatedAt: _u, ...rest } = row
  return rest
}

export async function setFavorite(db: Db, userId: string, id: string, favorite: boolean): Promise<{ id: string; favorite: boolean }> {
  const row = await repo.setFavorite(db, userId, id, favorite)
  if (!row) throw notFound()
  return row
}

export async function listStocks(db: Db, userId: string, listId?: string): Promise<StockView[]> {
  if (listId && !(await findOwnedList(db, userId, listId))) throw notFound()
  return (await repo.listOwnedStocks(db, userId, listId)).map(view)
}

export async function getStock(db: Db, userId: string, id: string): Promise<StockView> {
  return view(await owned(db, userId, id))
}

/** A new stock row from validated input: default cycle resolved, every set lens `manual`. */
export function toNewStock(input: Parsed): repo.NewStock {
  const cycle = resolveEconomicCycle({ gicsSector: input.gicsSector, input: input.economicCycle })
  return {
    ...withoutChainFields(input),
    id: uuidv7(),
    economicCycle: cycle.economicCycle,
    lensSources: sourcesFor({ ...input, economicCycle: cycle.economicCycle }, cycle.source),
  }
}

const issues = (error: { issues: { path: PropertyKey[]; message: string }[] }): FieldError[] =>
  error.issues.map((i) => ({ path: ['firstBuy', ...i.path].join('.'), message: i.message }))

/** Checks `firstBuy` before anything is written: a buy that parses, dated no later than today. */
function parseFirstBuy(firstBuy: unknown, now: () => Date) {
  // `deposit` (Portfolio Cash FR-008) is not a trade field: take it out before the trade is checked.
  const { deposit, ...trade } = typeof firstBuy === 'object' && firstBuy !== null && !Array.isArray(firstBuy) ? (firstBuy as Record<string, unknown>) : { deposit: undefined, ...(firstBuy as object) }
  const today = latestThesisDate(now())
  const parsed = transactionInput({ today }).safeParse(firstBuy === null || typeof firstBuy !== 'object' || Array.isArray(firstBuy) ? firstBuy : trade)
  const errors: FieldError[] = parsed.success ? [] : issues(parsed.error)
  if (parsed.success) {
    if (parsed.data.type !== 'buy') errors.push({ path: 'firstBuy.type', message: 'must be buy' })
    if (parsed.data.note?.includes('\u0000')) errors.push({ path: 'firstBuy.note', message: 'must not contain a NUL character' })
    if (deposit !== undefined) {
      const amount = CashEntryInput({ today }).safeParse({ kind: 'deposit', date: parsed.data.date, currency: 'USD', amount: deposit })
      if (!amount.success) errors.push(...amount.error.issues.map((i) => ({ path: 'firstBuy.deposit', message: i.message })))
    }
  }
  if (errors.length > 0 || !parsed.success) throw new AppError({ status: 400, code: 'validation_failed', errors })
  return { buy: parsed.data, deposit: deposit === undefined ? undefined : String(deposit) }
}

export async function createStock(
  db: Db,
  userId: string,
  input: Parsed,
  listIds: readonly string[],
  holding?: HeldMark | null,
  firstBuy?: unknown,
  now: () => Date = () => new Date(),
): Promise<StockView> {
  const first = firstBuy === undefined || firstBuy === null ? undefined : parseFirstBuy(firstBuy, now)
  const buy = first?.buy
  const row = toNewStock(input)
  const id = row.id
  const wanted = [...new Set(listIds)]
  try {
    await db.transaction(async (tx) => {
      for (const listId of wanted) if (!(await findOwnedList(tx, userId, listId))) throw notFound()
      await repo.insertStock(tx, userId, row)
      for (const listId of wanted) await addMemberships(tx, userId, listId, [id])
      if (holding) await upsertHeldUnknown(tx, userId, id, row.currency as 'USD' | 'THB')
      if (buy) {
        await lockPortfolios(tx, userId)
        const portfolio = await resolvePortfolio(tx, userId, buy.portfolioId, row.currency as 'USD' | 'THB')
        // Portfolio Cash FR-008: the deposit goes in first, in the trade's currency, on the buy's date.
        if (first?.deposit !== undefined) {
          const at = now()
          await cashRepo.insertEntry(tx, userId, {
            portfolioId: portfolio.id, kind: 'deposit', entryDate: buy.date, entryTime: null, currency: portfolio.currency,
            amount: first.deposit, rate: null, amountReceived: null, stockId: null, note: null, createdAt: at, updatedAt: at,
          })
        }
        const { next } = await addInTx(tx, transactionsRepo, userId, id, portfolio.currency, [], buy, now(), portfolio.id)
        await transactionsRepo.syncPositions(tx, userId, id, next)
        await assertCash(tx, userId, [portfolio.id], { field: 'firstBuy' })
      }
      const refs = input.chains ?? []
      if (refs.length > 0) await setStockChains(tx, userId, id, refs)
    })
  } catch (e) {
    if (pgError(e)?.constraint === repo.STOCK_UNIQUE) {
      const existingStockId = await repo.findIdByMarketTicker(db, userId, input.market, input.ticker)
      throw new AppError({ status: 409, code: 'stock_exists', detail: 'You already saved this stock', extensions: { existingStockId } })
    }
    throw e
  }
  return view(await owned(db, userId, id))
}

/** `holding`: undefined = unchanged, null = not held, `{}` = held with no amounts; both marks only while the stock has no trades. */
export async function updateStock(db: Db, userId: string, id: string, patch: StockPatch, holding?: HeldMark | null): Promise<StockView> {
  const current = await owned(db, userId, id)
  const touched = new Set(Object.keys(patch).filter((k) => patch[k as keyof StockPatch] !== undefined))

  const merged: Record<string, unknown> = { ...toInput(current) }
  for (const key of touched) merged[key] = patch[key as keyof StockPatch]
  const parsed = StockInput.safeParse(merged)
  if (!parsed.success) {
    const errors: FieldError[] = parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
    throw new AppError({ status: 400, code: 'validation_failed', errors })
  }

  const cycle = resolveEconomicCycle({
    gicsSector: parsed.data.gicsSector,
    input: patch.economicCycle,
    current: { economicCycle: current.economicCycle as never, source: current.lensSources['economicCycle'] },
  })
  const next = { ...parsed.data, economicCycle: cycle.economicCycle }
  const { ticker: _t, market: _m, currency: _c, ...changes } = withoutChainFields(next)

  // Chains: `chains` replaces the whole set; absent keeps it.
  const refs: StockChainRef[] | undefined = patch.chains
  const chainKeys = new Set(['chains'])
  const otherTouched = [...touched].some((k) => !chainKeys.has(k))

  const saved = await db.transaction(async (tx) => {
    // A stock deleted since it was read makes the membership insert break its foreign key: the stock is gone, so 404.
    const setChanged = refs === undefined ? false : await setStockChains(tx, userId, id, refs).catch((e: unknown) => {
      if (pgError(e)?.code === '23503') throw notFound()
      throw e
    })
    // A stock write moves updated_at; a chains-only write does so only when the set changed.
    if (otherTouched || touched.size === 0 || setChanged) {
      const updated = await repo.updateStock(tx, userId, id, {
        ...changes,
        lensSources: sourcesFor(next, cycle.source, current.lensSources, touched),
      })
      if (!updated) return updated
    }
    if (holding !== undefined) {
      try {
        if ((await transactionsRepo.listEntries(tx, userId, id)).length > 0) {
          throw new AppError({ status: 409, code: 'has_transactions', detail: 'This stock has trades; change its position there.' })
        }
        if (holding === null) await deleteHolding(tx, userId, id)
        else await upsertHeldUnknown(tx, userId, id, current.currency as 'USD' | 'THB')
      } catch (e) {
        if (pgError(e)?.code === '23503') throw notFound()
        throw e
      }
    }
    return repo.findOwnedStock(tx, userId, id)
  })
  if (!saved) throw notFound()
  return view(saved)
}

export async function deleteStock(db: Db, userId: string, id: string): Promise<void> {
  // The delete cascades into the stock's memberships; taking the chain lock first keeps it from deadlocking with a chain write.
  const deleted = await db.transaction(async (tx) => {
    await lockChains(tx, userId)
    await lockRelations(tx, userId)
    // Portfolio Cash ADR-005: removing the stock removes its trades, so every portfolio they were in is checked afterwards.
    await lockPortfolios(tx, userId)
    const portfolioIds = await transactionsRepo.portfolioIdsOfStock(tx, userId, id)
    const gone = await repo.deleteStock(tx, userId, id)
    if (gone) {
      await sweepOrphanCompanies(tx, userId)
      await assertCash(tx, userId, portfolioIds)
    }
    return gone
  })
  if (!deleted) throw notFound()
}
