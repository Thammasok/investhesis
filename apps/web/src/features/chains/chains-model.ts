import { applyStockFilters, chainKey, ChainRename, groupChains, type Chain, type ChainsResult, type FilterState } from '@investhesis/domain'
import { filterSearch } from '@/features/stock-filters/filter-address'
import { readScope, stocksInScope, type ScopeRead } from '@/features/stock-filters/scope'
import { thb } from '@/features/concentration/concentration-model'
import { i18n } from '@/i18n/i18n'
import type { ListSummary, Stock } from '@/features/stocks/types'

export { concentrationHref } from '@/features/concentration/concentration-model'

export type ChainsViewMode = 'lanes' | 'graph'

/** What the address asks for, after the fallback: the scope, the view, and the raw `chain` key (FR-101, FR-103). */
export type ChainsView = ScopeRead & {
  view: ChainsViewMode
  /** The decoded `chain` param, never validated here: `selectChain` decides what it means. */
  chain: string | null
}

/** Reads `?scope=`, `?view=` (`graph`, else lanes with a note when present but wrong) and `?chain=`. */
export const readChainsView = (params: URLSearchParams, lists: readonly ListSummary[]): ChainsView => {
  const read = readScope(params, lists)
  const notes = [...read.notes]
  let view: ChainsViewMode = 'lanes'
  const views = params.getAll('view')
  if (views.length > 0) {
    if (views.length === 1 && views[0] === 'graph') view = 'graph'
    else notes.push(i18n.t('chains:notes.unknownView', { view: views.join(', ') }))
  }
  return { ...read, notes, view, chain: params.get('chain') }
}

/** The chain to draw: the keyed one, else the first (`notInView` when a key was given but is not among `chains`). */
export function selectChain(chains: readonly Chain[], key: string | null): { chain: Chain | null; notInView: boolean } {
  const first = chains[0] ?? null
  if (first === null || key === null) return { chain: first, notInView: false }
  const found = chains.find((c) => c.key === key)
  return found ? { chain: found, notInView: false } : { chain: first, notInView: true }
}

/**
 * The query string after changing the view or the chain: every other param kept, `view` written only
 * for the graph, `chain` left out for `null` and for the first chain's key (FR-101, OQ-101).
 */
export function chainGraphSearch(
  params: URLSearchParams,
  change: { view?: ChainsViewMode; chain?: string | null },
  firstKey: string | null = null,
): string {
  const parts: string[] = []
  let viewDone = false
  let chainDone = false
  const view = 'view' in change ? change.view : undefined
  const chain = 'chain' in change ? change.chain : undefined
  const enc = encodeURIComponent
  for (const [k, v] of params) {
    if (k === 'view' && 'view' in change) {
      if (view === 'graph' && !viewDone) parts.push('view=graph')
      viewDone = true
    } else if (k === 'chain' && 'chain' in change) {
      if (chain != null && chain !== firstKey && !chainDone) parts.push(`chain=${enc(chain)}`)
      chainDone = true
    } else parts.push(`${enc(k)}=${enc(v)}`)
  }
  if (view === 'graph' && !viewDone) parts.push('view=graph')
  if (chain != null && chain !== firstKey && !chainDone) parts.push(`chain=${enc(chain)}`)
  return parts.join('&')
}

export type ChainsPlan = {
  /** How many stocks the scope has before the search and filters. */
  scopeCount: number
  /** The stocks in view: the scope's stocks that pass the search and filters. */
  inView: Stock[]
  result: ChainsResult
}

/** Scope, then search and filters, then grouping. Pure and synchronous: it reruns on every control change (NFR-001). */
export function planChains(args: {
  stocks: readonly Stock[]
  scope: string
  filters: FilterState
  usdThbRate: string | null
}): ChainsPlan {
  const scoped = stocksInScope(args.stocks, args.scope)
  const inView = applyStockFilters(scoped, args.filters)
  return { scopeCount: scoped.length, inView, result: groupChains({ stocks: inView, usdThbRate: args.usdThbRate }) }
}

/**
 * The stocks page (or the list page for a list scope) with the current search and filters, the held
 * filter for the held scope, and the value-chain pick replaced by `chain` (`null` is "Not set"), FR-006 and FR-008.
 */
export function chainStocksHref(scope: string, filters: FilterState, chain: string | null): string {
  const picks = new Map(filters.picks)
  picks.set('valueChain', new Set([chain]))
  if (scope === 'held') picks.set('held', new Set(['yes']))
  const base = scope === 'all' || scope === 'held' ? '/stocks' : `/lists/${scope}`
  return `${base}${filterSearch({ q: filters.q, picks })}`
}

/** `1 held stock has no shares or cost and is left out of the value.`; the rate part joins when both apply. */
export function leftOutText(leftOut: { noAmount: number; needsRate: number }): string | null {
  const { noAmount, needsRate } = leftOut
  if (noAmount === 0 && needsRate === 0) return null
  if (needsRate === 0) return i18n.t('chains:leftOut.amountOnly', { count: noAmount })
  if (noAmount === 0) return i18n.t('chains:leftOut.rateOnly', { count: needsRate })
  return i18n.t('chains:leftOut.both', {
    amount: i18n.t('chains:leftOut.amountPart', { count: noAmount }),
    rate: i18n.t('chains:leftOut.ratePart', { count: needsRate }),
  })
}

/**
 * `3 stocks · 2 held · ฿1,020,000.00 · 41.3%`: parts with nothing to say are dropped (`2 stocks · none held`).
 * The value shows only when a held stock was valued, never the domain's `0.00` for none (G-FR-005).
 */
export function countsText(counts: { count: number; held: number; value: string; valued: boolean; share?: string | null }): string {
  const parts: string[] = [
    i18n.t('stocks:count', { count: counts.count }),
    counts.held === 0 ? i18n.t('chains:counts.noneHeld') : i18n.t('chains:counts.held', { count: counts.held }),
  ]
  if (counts.valued) {
    parts.push(thb(counts.value))
    if (counts.share) parts.push(`${counts.share}%`)
  }
  return parts.join(' · ')
}

/** A chain as the rename dialog needs it: its title and every stock the investor has in it, in view or not. */
export type RenameTarget = { key: string; title: string; count: number }

export type RenameDecision =
  | { kind: 'invalid' }
  | { kind: 'unchanged' }
  | { kind: 'rename'; to: string }
  | { kind: 'merge'; to: string; other: RenameTarget }

/**
 * What submitting `typed` does (FR-009, FR-010). A name with the same key as the chain itself is a
 * plain rename (a case-only change counts as a change); another chain's key asks for a merge first.
 */
export function decideRename(typed: string, chain: RenameTarget, all: ReadonlyMap<string, RenameTarget>): RenameDecision {
  const to = typed.trim()
  if (!ChainRename.safeParse({ from: chain.title, to, merge: false }).success) return { kind: 'invalid' }
  if (to === chain.title) return { kind: 'unchanged' }
  const key = chainKey(to)
  const other = key === chain.key ? undefined : all.get(key)
  return other ? { kind: 'merge', to, other } : { kind: 'rename', to }
}
