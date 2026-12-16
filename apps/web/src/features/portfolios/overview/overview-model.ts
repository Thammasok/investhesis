import { formatDecimal, parseDecimal, percentOneDecimal, type PortfolioSummary } from '@investhesis/domain'
import type { Stock } from '@/features/stocks/types'
import { cardFigures } from '../portfolios-model'

/** Money is THB at this scale (shares x cost at 8 places x rate at 6 places), exact, the scale of `HoldingRow.value`. */
const SCALE = 14
const RATE_SCALE = 6
const CARD_SCALE = 2
const pow10 = (n: number): bigint => 10n ** BigInt(n)

export type Money = bigint

export type CurrencyKey = 'usStocks' | 'thaiStocks' | 'usdCash' | 'thbCash'

export type CombinedLine = {
  portfolioId: string
  portfolioName: string
  shares: string
  averageCost: string
  /** shares x average cost in the stock's own currency, 2 places. */
  cost: string
}

export type CombinedRow = {
  stock: Stock
  currency: 'USD' | 'THB'
  /** The sum, 4 places. */
  shares: string
  /** Cost over shares, half up, 4 places. */
  averageCost: string
  /** Sum of shares x average cost per portfolio, 2 places. */
  costOwn: string
  /** THB at `VALUE_SCALE`; null for USD without a rate. */
  costThb: Money | null
  /** Share of the known cost of every held stock, one decimal; null without a THB cost. */
  weight: string | null
  lines: CombinedLine[]
}

export type Overview = {
  /** Invested plus cash in THB; 0 when nothing counted. */
  total: Money
  invested: Money
  cash: Money
  own: { usStocks: string | null; thaiStocks: string | null; usdCash: string; thbCash: string }
  counts: { portfolios: number; heldStocks: number; trades: number }
  rate: string | null
  /** A USD amount exists and there is no rate to count it. */
  usdLeftOut: boolean
  byPortfolio: { id: string; name: string; invested: Money; cash: Money; total: Money; share: string | null }[]
  byCurrency: { key: CurrencyKey; value: Money | null; own: string; share: string | null }[]
  holdings: CombinedRow[]
  /** Held with no amounts and in no portfolio (FR-008). */
  heldUnknownCount: number
}

const cmp = (a: bigint | string, b: bigint | string) => (a < b ? -1 : a > b ? 1 : 0)
const parse = (text: string | null | undefined, scale: number): bigint => (text == null ? 0n : (parseDecimal(text, scale) ?? 0n))
const share = (part: bigint, total: bigint): string | null => (total > 0n ? percentOneDecimal(part, total) : null)

/** Everything the overview section shows, computed once from the three reads (overview design §Data Model). */
export function overviewOf({
  portfolios,
  stocks,
  rate,
}: {
  portfolios: readonly PortfolioSummary[]
  stocks: readonly Stock[]
  rate: string | null
}): Overview {
  const scaledRate = rate === null ? null : parseDecimal(rate, RATE_SCALE)
  const lift = (v: bigint, places: number): bigint => v * pow10(SCALE - places)

  let usCost = 0n
  let thaiCost = 0n
  let usdCashSum = 0n
  let thbCashSum = 0n
  let usUsd = 0n
  let thaiOwn = 0n
  let anyUsdCost = false
  let anyThaiCost = false
  let trades = 0
  const perPortfolio = portfolios.map((p) => {
    const f = cardFigures(p, rate)
    const usdCash = parse(p.cash.USD, 4)
    const thbCash = parse(p.cash.THB, 4)
    const usdCashThb = scaledRate === null ? 0n : usdCash * scaledRate * pow10(SCALE - 4 - RATE_SCALE)
    const invested = lift(f.counted, CARD_SCALE)
    const cash = lift(thbCash, 4) + usdCashThb
    if (f.usd !== null) {
      anyUsdCost = true
      usUsd += f.usd
    }
    if (f.thb !== null) {
      anyThaiCost = true
      thaiOwn += f.thb
    }
    usCost += lift(f.converted ?? 0n, CARD_SCALE)
    thaiCost += lift(f.thb ?? 0n, CARD_SCALE)
    usdCashSum += usdCash
    thbCashSum += thbCash
    trades += p.transactions
    return { id: p.id, name: p.name, invested, cash, total: invested + cash, usdCashThb }
  })

  const invested = perPortfolio.reduce((s, p) => s + p.invested, 0n)
  const cash = perPortfolio.reduce((s, p) => s + p.cash, 0n)
  const total = invested + cash
  const usdLeftOut = scaledRate === null && (anyUsdCost || usdCashSum > 0n)

  const byCurrency: Overview['byCurrency'] = [
    { key: 'usStocks', value: scaledRate === null && anyUsdCost ? null : usCost, own: formatDecimal(usUsd, 2), share: null },
    { key: 'thaiStocks', value: thaiCost, own: formatDecimal(thaiOwn, 2), share: null },
    { key: 'usdCash', value: scaledRate === null && usdCashSum > 0n ? null : perPortfolio.reduce((s, p) => s + p.usdCashThb, 0n), own: formatDecimal(usdCashSum, 4, 2), share: null },
    { key: 'thbCash', value: lift(thbCashSum, 4), own: formatDecimal(thbCashSum, 4, 2), share: null },
  ]
  for (const c of byCurrency) c.share = c.value === null ? null : share(c.value, total)

  // Combined holdings: one row per stock held in at least one portfolio.
  const names = new Map(portfolios.map((p) => [p.id, p.name]))
  const held = stocks.filter((s) => s.portfolios.length > 0)
  const rows = held.map((stock) => {
    const lines = stock.portfolios
      .map((h) => ({ h, name: names.get(h.portfolioId) ?? '' }))
      .sort((a, b) => cmp(a.name, b.name) || cmp(a.h.portfolioId, b.h.portfolioId))
    let shares = 0n
    let basis = 0n
    let thb: bigint | null = 0n
    const out: CombinedLine[] = lines.map(({ h, name }) => {
      const s = parse(h.shares, 4)
      const b = s * parse(h.averageCost, 4)
      shares += s
      basis += b
      if (thb !== null) {
        const v = h.costCurrency === 'THB' ? b * pow10(RATE_SCALE) : scaledRate === null ? null : b * scaledRate
        thb = v === null ? null : thb + v
      }
      return { portfolioId: h.portfolioId, portfolioName: name, shares: formatDecimal(s, 4), averageCost: formatDecimal(parse(h.averageCost, 4), 4), cost: formatDecimal(b, 8, 2) }
    })
    const average = shares > 0n ? (basis * 2n + shares) / (2n * shares) : 0n
    return {
      stock,
      currency: stock.portfolios[0]!.costCurrency,
      shares: formatDecimal(shares, 4),
      averageCost: formatDecimal(average, 4),
      costOwn: formatDecimal(basis, 8, 2),
      costThb: thb,
      weight: null as string | null,
      lines: out,
    } satisfies CombinedRow
  })
  const base = rows.reduce((s, r) => s + (r.costThb ?? 0n), 0n)
  const holdings = rows
    .map((r) => ({ ...r, weight: r.costThb === null ? null : share(r.costThb, base) }))
    .sort((a, b) => {
      if (a.costThb === null || b.costThb === null) return a.costThb === b.costThb ? cmp(a.stock.ticker, b.stock.ticker) : a.costThb === null ? 1 : -1
      return cmp(b.costThb, a.costThb) || cmp(a.stock.ticker, b.stock.ticker)
    })

  return {
    total,
    invested,
    cash,
    own: {
      usStocks: anyUsdCost ? formatDecimal(usUsd, 2) : null,
      thaiStocks: anyThaiCost ? formatDecimal(thaiOwn, 2) : null,
      usdCash: formatDecimal(usdCashSum, 4, 2),
      thbCash: formatDecimal(thbCashSum, 4, 2),
    },
    counts: { portfolios: portfolios.length, heldStocks: held.length, trades },
    rate,
    usdLeftOut,
    byPortfolio: perPortfolio.map((p) => ({ id: p.id, name: p.name, invested: p.invested, cash: p.cash, total: p.total, share: share(p.total, total) })),
    byCurrency,
    holdings,
    heldUnknownCount: stocks.filter((s) => s.holding !== null && s.portfolios.length === 0).length,
  }
}
