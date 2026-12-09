import { formatDecimal, parseDecimal } from '@investhesis/domain'
import type { Stock } from '@/features/stocks/types'
import type { HoldingRow } from './portfolios-model'

/** `HoldingRow.value` is shares x cost (8 places) x rate (6 places): THB at this scale. */
export const VALUE_SCALE = 14
/** The ring shows this many stocks of its own; the rest fold into Other. */
export const RING_STOCKS = 8

export type RingSlice = {
  /** The stock id, or `other`. */
  key: string
  /** `null` for Other. */
  stockId: string | null
  ticker: string | null
  name: string | null
  /** One decimal, exact ("31.4"). */
  weight: string
  /** THB at cost, at `VALUE_SCALE`. */
  value: bigint
  /** Other only; `[]` for a stock. */
  members: HoldingRow[]
  /** 1..8, 0 = Other. */
  colorIndex: number
}

export type RingModel = {
  /** At most nine: weight descending (exact value), ticker by code unit; Other last. */
  slices: RingSlice[]
  /** Held stocks with no weight (USD without a rate). */
  leftOut: Stock[]
  heldCount: number
  /** The sum of the known values: the centre figure. */
  total: bigint
}

const cmp = <T extends bigint | string>(a: T, b: T) => (a < b ? -1 : a > b ? 1 : 0)
const tenths = (weight: string): bigint => parseDecimal(weight, 1) ?? 0n

/**
 * The slices of the weights ring (portfolios v1.2 FR-002, FR-003). The weights are the ones `holdingRows` computed, so
 * the legend and the Weight column agree; Other is the exact remainder of the shown tenths, so the legend adds up to
 * 100.0 % whenever Other exists. Nothing here goes through a float.
 */
export function ringSlices(rows: readonly HoldingRow[]): RingModel {
  const weighted = rows.filter((r): r is HoldingRow & { value: bigint; weight: string } => r.value !== null && r.weight !== null)
  const ordered = [...weighted].sort((a, b) => cmp(b.value, a.value) || cmp(a.stock.ticker, b.stock.ticker))
  const total = weighted.reduce((sum, r) => sum + r.value, 0n)
  const shown = ordered.slice(0, RING_STOCKS)
  const slices: RingSlice[] = shown.map((r, i) => ({
    key: r.stock.id,
    stockId: r.stock.id,
    ticker: r.stock.ticker,
    name: r.stock.name,
    weight: r.weight,
    value: r.value,
    members: [],
    colorIndex: i + 1,
  }))
  const rest = ordered.slice(RING_STOCKS)
  if (rest.length > 0) {
    const remainder = 1000n - shown.reduce((sum, r) => sum + tenths(r.weight), 0n)
    slices.push({
      key: 'other',
      stockId: null,
      ticker: null,
      name: null,
      weight: formatDecimal(remainder < 0n ? 0n : remainder, 1),
      value: rest.reduce((sum, r) => sum + r.value, 0n),
      members: rest,
      colorIndex: 0,
    })
  }
  const leftOut = rows.filter((r) => r.weight === null).map((r) => r.stock).sort((a, b) => cmp(a.ticker, b.ticker))
  return { slices, leftOut, heldCount: rows.length, total }
}
