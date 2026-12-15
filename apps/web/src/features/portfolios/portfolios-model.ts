import { formatDecimal, parseDecimal, percentOneDecimal, type PortfolioSummary } from '@investhesis/domain'
import type { Stock } from '@/features/stocks/types'

/** Money here is exact BigInt: costs have 2 places, rates 6, shares and average costs 4. */
const RATE_SCALE = 6
const pow10 = (n: number): bigint => 10n ** BigInt(n)

/** Rounds `scaled` (at `from` places) to `to` places, half up, for non-negative values. */
const rescale = (scaled: bigint, from: number, to: number): bigint => {
  if (from <= to) return scaled * pow10(to - from)
  const unit = pow10(from - to)
  return (scaled + unit / 2n) / unit
}

export type CardFigures = {
  /** THB part of the cost, 2 places (`null` when none). */
  thb: bigint | null
  usd: bigint | null
  /** The USD part at the saved rate, 2 places; `null` without USD or without a rate. */
  converted: bigint | null
  /** What the card adds to the page total (THB + converted USD), 2 places. */
  counted: bigint
  /** USD cost that no rate could convert. */
  usdLeftOut: boolean
}

/** A card's figures from the API's two-decimal cost sums and the saved USD/THB rate. */
export function cardFigures(portfolio: Pick<PortfolioSummary, 'costBasis'>, rate: string | null): CardFigures {
  const thb = portfolio.costBasis.THB === null ? null : parseDecimal(portfolio.costBasis.THB, 2)
  const usd = portfolio.costBasis.USD === null ? null : parseDecimal(portfolio.costBasis.USD, 2)
  const scaledRate = rate === null ? null : parseDecimal(rate, RATE_SCALE)
  const converted = usd !== null && scaledRate !== null ? rescale(usd * scaledRate, 2 + RATE_SCALE, 2) : null
  return { thb, usd, converted, counted: (thb ?? 0n) + (converted ?? 0n), usdLeftOut: usd !== null && converted === null }
}

/** The page total: every portfolio's converted cost, USD left out without a rate. */
export function pageTotal(portfolios: readonly PortfolioSummary[], rate: string | null): { total: bigint; usdLeftOut: boolean } {
  let total = 0n
  let usdLeftOut = false
  for (const p of portfolios) {
    const f = cardFigures(p, rate)
    total += f.counted
    usdLeftOut ||= f.usdLeftOut
  }
  return { total, usdLeftOut }
}

export type HoldingRow = {
  stock: Stock
  shares: string
  averageCost: string
  currency: 'USD' | 'THB'
  /** shares x average cost, 8 places, exact. */
  basis: bigint
  /** The basis in THB at the 14-place common scale; `null` for a USD row without a rate. */
  value: bigint | null
  /** Share of the portfolio's THB value, one decimal ("93.8"); `null` when the row has no value. */
  weight: string | null
}

/** One row per stock held in the portfolio, with exact cost and weights (weights count only rows that have a value). */
export function holdingRows(stocks: readonly Stock[], portfolioId: string, rate: string | null): HoldingRow[] {
  const scaledRate = rate === null ? null : parseDecimal(rate, RATE_SCALE)
  const rows = stocks.flatMap((stock) => {
    const held = stock.portfolios.find((p) => p.portfolioId === portfolioId)
    if (!held) return []
    const basis = (parseDecimal(held.shares, 4) ?? 0n) * (parseDecimal(held.averageCost, 4) ?? 0n)
    const value = held.costCurrency === 'THB' ? basis * pow10(RATE_SCALE) : scaledRate === null ? null : basis * scaledRate
    return [{ stock, shares: held.shares, averageCost: held.averageCost, currency: held.costCurrency, basis, value, weight: null as string | null }]
  })
  const total = rows.reduce((sum, r) => sum + (r.value ?? 0n), 0n)
  return rows.map((r) => ({ ...r, weight: r.value !== null && total > 0n ? percentOneDecimal(r.value, total) : null }))
}

export type DetailSort = 'ticker' | 'name' | 'market' | 'shares' | 'averageCost' | 'costBasis' | 'weight'
export const DETAIL_SORTS: readonly DetailSort[] = ['ticker', 'name', 'market', 'shares', 'averageCost', 'costBasis', 'weight']
export type DetailSortState = { column: DetailSort; direction: 'asc' | 'desc' }
export const DEFAULT_DETAIL_SORT: DetailSortState = { column: 'ticker', direction: 'asc' }

const TEXT_SORTS: readonly DetailSort[] = ['ticker', 'name', 'market']
/** The direction a column starts in: text ascending, numbers descending (largest first). */
export const defaultDetailDirection = (column: DetailSort): 'asc' | 'desc' => (TEXT_SORTS.includes(column) ? 'asc' : 'desc')

/** `?sort=&dir=` of the detail page; anything else is the default (a bad part is ignored, like the rest of the page). */
export function readDetailSort(params: URLSearchParams): DetailSortState {
  const column = DETAIL_SORTS.find((c) => c === params.get('sort')) ?? DEFAULT_DETAIL_SORT.column
  const dir = params.get('dir')
  return { column, direction: dir === 'asc' || dir === 'desc' ? dir : defaultDetailDirection(column) }
}

export const PORTFOLIO_TABS = ['stocks', 'weights', 'cash'] as const
export type PortfolioTab = (typeof PORTFOLIO_TABS)[number]

/** The tab asked for in the address (portfolios v1.3 R-3, Cash added by portfolio-cash): Stocks is the default; any other value is a bad value (`bad`). */
export function readPortfolioTab(params: URLSearchParams): { tab: PortfolioTab; bad: string | null } {
  const raw = params.get('tab')
  if (raw === null || raw === 'stocks') return { tab: 'stocks', bad: null }
  if (raw === 'weights') return { tab: 'weights', bad: null }
  if (raw === 'cash') return { tab: 'cash', bad: null }
  return { tab: 'stocks', bad: raw }
}

/** The sort a header press asks for: a new column starts in its own direction, the same column flips. */
export function nextDetailSort(current: DetailSortState, column: DetailSort): DetailSortState {
  if (current.column === column) return { column, direction: current.direction === 'asc' ? 'desc' : 'asc' }
  return { column, direction: defaultDetailDirection(column) }
}

const compareBig = (a: bigint, b: bigint) => (a < b ? -1 : a > b ? 1 : 0)
const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/**
 * Sorts a copy: ticker by code unit, name without case, market by code, the numbers by exact value; a missing value
 * is last in either direction, ties by ticker.
 */
export function sortRows(rows: readonly HoldingRow[], sort: DetailSortState): HoldingRow[] {
  const sign = sort.direction === 'asc' ? 1 : -1
  const number = (r: HoldingRow): bigint | null => {
    switch (sort.column) {
      case 'shares':
        return parseDecimal(r.shares, 4) ?? 0n
      case 'averageCost':
        return r.averageCost == null ? null : parseDecimal(r.averageCost, 4)
      case 'costBasis':
      case 'weight':
        return r.value
      default:
        return null
    }
  }
  const text = (r: HoldingRow): string => (sort.column === 'name' ? r.stock.name.toLowerCase() : sort.column === 'market' ? r.stock.market : r.stock.ticker)
  return [...rows].sort((a, b) => {
    const byTicker = compareText(a.stock.ticker, b.stock.ticker)
    if (TEXT_SORTS.includes(sort.column)) return sign * compareText(text(a), text(b)) || byTicker
    const ka = number(a)
    const kb = number(b)
    if (ka === null || kb === null) return ka === kb ? byTicker : ka === null ? 1 : -1
    return sign * compareBig(ka, kb) || byTicker
  })
}

/** shares x average cost as two-place text for a display in the row's own currency. */
export const basisText = (row: HoldingRow): { scaled: bigint; scale: number } => ({ scaled: row.basis, scale: 8 })

/** Two-place text of a scaled amount (for tests and labels). */
export const twoPlaces = (scaled: bigint, scale: number): string => formatDecimal(scaled, scale, 2)
