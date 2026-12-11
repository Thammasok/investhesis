import { FREQUENCIES, marginsOf, parseSignedDecimal, STATEMENTS, type MarginId } from '@investhesis/domain'
import type { FinancialItem, FinancialPeriodHeader, Frequency, FrequencyBlock, Kind, Statement } from './types'

export const DEFAULT_STATEMENT: Statement = 'income'
export const DEFAULT_FREQUENCY: Frequency = 'annual'

export type FinancialsView = {
  statement: Statement
  frequency: Frequency
  /** The raw text of a bad `fin` / `freq`, worded by the panel (the address is not rewritten). */
  badStatement: string | null
  badFrequency: string | null
}

/** The statement and frequency asked for in the address; the first value of each parameter wins. */
export function readFinancialsView(params: URLSearchParams): FinancialsView {
  const fin = params.get('fin')
  const freq = params.get('freq')
  const statement = fin === null ? DEFAULT_STATEMENT : (STATEMENTS as readonly string[]).includes(fin) ? (fin as Statement) : null
  const frequency = freq === null ? DEFAULT_FREQUENCY : (FREQUENCIES as readonly string[]).includes(freq) ? (freq as Frequency) : null
  return {
    statement: statement ?? DEFAULT_STATEMENT,
    frequency: frequency ?? DEFAULT_FREQUENCY,
    badStatement: statement === null ? fin : null,
    badFrequency: frequency === null ? freq : null,
  }
}

/** The query text after a switch: the defaults are not written, every other parameter is kept. */
export function financialsSearch(params: URLSearchParams, change: { statement?: Statement; frequency?: Frequency }): string {
  const next = new URLSearchParams(params)
  if (change.statement !== undefined) {
    if (change.statement === DEFAULT_STATEMENT) next.delete('fin')
    else next.set('fin', change.statement)
  }
  if (change.frequency !== undefined) {
    if (change.frequency === DEFAULT_FREQUENCY) next.delete('freq')
    else next.set('freq', change.frequency)
  }
  return next.toString()
}

// ---------------------------------------------------------------------------------------------
// Figures

const groupThousands = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/** Divides a scaled integer by `divisor`, half away from zero. */
const divideRounded = (abs: bigint, divisor: bigint) => (abs * 2n + divisor) / (2n * divisor)

/**
 * A canonical decimal as shown: money and shares in thousands (half up, no decimals), per-share and ratio with two
 * decimals; grouped, a minus sign for a negative, never "-0". Exact (BigInt), never through a float.
 */
export function formatFigure(value: string, kind: Kind): string {
  const scaled = parseSignedDecimal(value, 4)
  if (scaled === null) return value
  const negative = scaled < 0n
  const abs = negative ? -scaled : scaled
  const thousands = kind === 'money' || kind === 'shares'
  const rounded = divideRounded(abs, thousands ? 10_000_000n : 100n)
  const text = thousands
    ? groupThousands(rounded.toString())
    : `${groupThousands((rounded / 100n).toString())}.${(rounded % 100n).toString().padStart(2, '0')}`
  return negative && rounded !== 0n ? `-${text}` : text
}

// ---------------------------------------------------------------------------------------------
// Rows

export type TreeRow = {
  key: string
  label: string
  kind: Kind
  /** 0 at the top level. */
  depth: number
  hasChildren: boolean
  expanded: boolean
}

const hasValue = (block: FrequencyBlock, key: string) => (block.values[key] ?? []).some((v) => v !== null)

/**
 * The rows to show, in tree order. An item is shown in a frequency only when it or a descendant has a value there;
 * a row shows when every ancestor is expanded. `hasChildren` counts the shown children only.
 */
export function treeRows(items: readonly FinancialItem[], block: FrequencyBlock, expanded: ReadonlySet<string>): TreeRow[] {
  const byKey = new Map(items.map((item) => [item.key, item]))
  const shown = new Set<string>()
  for (const item of items) {
    if (!hasValue(block, item.key)) continue
    // Walk up: a value shows its whole ancestry (a cycle cannot exist, but never loop on bad data).
    let at: string | null = item.key
    for (let hops = 0; at !== null && !shown.has(at) && hops <= items.length; hops += 1) {
      shown.add(at)
      at = byKey.get(at)?.parent ?? null
    }
  }
  const depthOf = new Map<string, number>()
  const hasShownChild = new Set<string>()
  for (const item of items) {
    if (!shown.has(item.key)) continue
    const parentDepth = item.parent === null ? -1 : (depthOf.get(item.parent) ?? 0)
    depthOf.set(item.key, parentDepth + 1)
    if (item.parent !== null) hasShownChild.add(item.parent)
  }
  const rows: TreeRow[] = []
  for (const item of items) {
    if (!shown.has(item.key)) continue
    let visible = true
    for (let at = item.parent; at !== null; at = byKey.get(at)?.parent ?? null) {
      if (!expanded.has(at)) {
        visible = false
        break
      }
    }
    if (!visible) continue
    rows.push({
      key: item.key,
      label: item.label,
      kind: item.kind,
      depth: depthOf.get(item.key) ?? 0,
      hasChildren: hasShownChild.has(item.key),
      expanded: expanded.has(item.key),
    })
  }
  return rows
}

/** Every key that has a shown child in this frequency: what Expand all opens. */
export function expandableKeys(items: readonly FinancialItem[], block: FrequencyBlock): string[] {
  return treeRows(items, block, new Set(items.map((i) => i.key))).filter((row) => row.hasChildren).map((row) => row.key)
}

/** The margins of each period, in period order (income statement only). */
export function marginColumns(block: FrequencyBlock): Record<MarginId, (string | null)[]> {
  const out: Record<MarginId, (string | null)[]> = { gross: [], operating: [], net: [] }
  block.periods.forEach((_period, index) => {
    const column: Record<string, string | null> = {}
    for (const [key, values] of Object.entries(block.values)) column[key] = values[index] ?? null
    const margins = marginsOf(column)
    out.gross.push(margins.gross)
    out.operating.push(margins.operating)
    out.net.push(margins.net)
  })
  return out
}

// ---------------------------------------------------------------------------------------------
// Header and provenance

/** True when the shown periods are not all in one currency (the unit line then drops it). */
export const mixedCurrency = (periods: readonly FinancialPeriodHeader[]) => new Set(periods.map((p) => p.currency)).size > 1

/** The provenance of the shown periods: the newest retrieval, with the source's name (the host, `Yahoo Finance` for Yahoo). */
export function newestProvenance(periods: readonly FinancialPeriodHeader[]): { source: string; day: string } | null {
  let best: FinancialPeriodHeader | null = null
  for (const p of periods) {
    if (p.sourceNote === null && p.retrievedAt === null) continue
    if (best === null || (p.retrievedAt ?? '') > (best.retrievedAt ?? '')) best = p
  }
  if (best === null || best.sourceNote === null) return null
  return { source: sourceName(best.sourceNote), day: best.retrievedAt ?? '' }
}

/** `https://finance.yahoo.com/...` is "Yahoo Finance"; any other URL is its host; other text is kept as typed. */
export function sourceName(note: string): string {
  try {
    const host = new URL(note).hostname.replace(/^www\./, '')
    return host === 'finance.yahoo.com' ? 'Yahoo Finance' : host
  } catch {
    return note
  }
}
