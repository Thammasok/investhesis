import type { Stock } from '@/features/stocks/types'
import type { HoldingRow } from './portfolios-model'
import { foldSlices } from './overview/fold-slices'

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

/**
 * The slices of the weights ring (portfolios v1.2 FR-002, FR-003). The weights are the ones `holdingRows` computed, so
 * the legend and the Weight column agree; the fold itself is `foldSlices`. Nothing here goes through a float.
 */
export function ringSlices(rows: readonly HoldingRow[]): RingModel {
  const weighted = rows.filter((r): r is HoldingRow & { value: bigint; weight: string } => r.value !== null && r.weight !== null)
  const total = weighted.reduce((sum, r) => sum + r.value, 0n)
  const folded = foldSlices(
    weighted.map((r) => ({ key: r.stock.id, tie: r.stock.ticker, value: r.value, weight: r.weight, member: r })),
    RING_STOCKS,
  )
  const slices: RingSlice[] = folded.map((s) => ({
    key: s.key,
    stockId: s.member?.stock.id ?? null,
    ticker: s.member?.stock.ticker ?? null,
    name: s.member?.stock.name ?? null,
    weight: s.weight,
    value: s.value,
    members: s.members,
    colorIndex: s.colorIndex,
  }))
  const leftOut = rows.filter((r) => r.weight === null).map((r) => r.stock).sort((a, b) => cmp(a.ticker, b.ticker))
  return { slices, leftOut, heldCount: rows.length, total }
}
