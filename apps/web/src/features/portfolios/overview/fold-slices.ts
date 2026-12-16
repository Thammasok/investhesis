import { formatDecimal, parseDecimal } from '@investhesis/domain'

/** One part to draw: `value` orders it, `weight` is its share with one decimal (already exact), `member` is the caller's own data. */
export type FoldPart<M> = {
  key: string
  /** Breaks equal values, by code unit; the key when absent. */
  tie?: string
  value: bigint
  weight: string
  member: M
}

export type FoldSlice<M> = {
  /** The part's key, or `other`. */
  key: string
  /** The part's member; `null` for Other. */
  member: M | null
  /** One decimal, exact. */
  weight: string
  value: bigint
  /** Other only: the parts folded into it; `[]` for a named slice. */
  members: M[]
  /** 1..max for a named slice, 0 for Other. */
  colorIndex: number
}

const cmp = (a: bigint | string, b: bigint | string) => (a < b ? -1 : a > b ? 1 : 0)
const tenths = (weight: string): bigint => parseDecimal(weight, 1) ?? 0n

/**
 * The shared fold of a ring (portfolios v1.2 FR-002, overview ADR-004): the `max` largest parts keep their own slice
 * (value descending, then `tie`), the rest fold into one Other whose weight is the exact remainder of the shown tenths,
 * so the legend adds up to 100.0 whenever Other exists. Nothing here goes through a float.
 */
export function foldSlices<M>(parts: readonly FoldPart<M>[], max: number): FoldSlice<M>[] {
  const ordered = [...parts].sort((a, b) => cmp(b.value, a.value) || cmp(a.tie ?? a.key, b.tie ?? b.key))
  const shown = ordered.slice(0, max)
  const slices: FoldSlice<M>[] = shown.map((p, i) => ({
    key: p.key,
    member: p.member,
    weight: p.weight,
    value: p.value,
    members: [],
    colorIndex: i + 1,
  }))
  const rest = ordered.slice(max)
  if (rest.length > 0) {
    const remainder = 1000n - shown.reduce((sum, p) => sum + tenths(p.weight), 0n)
    slices.push({
      key: 'other',
      member: null,
      weight: formatDecimal(remainder < 0n ? 0n : remainder, 1),
      value: rest.reduce((sum, p) => sum + p.value, 0n),
      members: rest.map((p) => p.member),
      colorIndex: 0,
    })
  }
  return slices
}
