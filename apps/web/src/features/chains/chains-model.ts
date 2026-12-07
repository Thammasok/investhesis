import { applyStockFilters, chainKey, groupChains, type Chain, type ChainsResult, type FilterState, type PortfolioSummary } from '@investhesis/domain'
import { filterSearch } from '@/features/stock-filters/filter-address'
import { readScope, stocksInScope, type ScopeRead } from '@/features/stock-filters/scope'
import { thb } from '@/features/concentration/concentration-model'
import { i18n } from '@/i18n/i18n'
import type { ListSummary, Stock } from '@/features/stocks/types'
import type { ChainSummary } from './chains-data'

export { concentrationHref } from '@/features/concentration/concentration-model'

export type ChainsViewMode = 'lanes' | 'graph'

/** What the address asks for, after the fallback: the scope, the view, and the raw `chain` key (FR-101, FR-103). */
export type ChainsView = ScopeRead & {
  view: ChainsViewMode
  /** The decoded `chain` param, never validated here: `selectChain` decides what it means. */
  chain: string | null
  /** `rel=1`: the Graph draws the relations between the chain's stocks (FR-310). */
  rel: boolean
}

/** Reads `?scope=`, `?view=` (`graph`, else lanes with a note when present but wrong) and `?chain=`. */
export const readChainsView = (params: URLSearchParams, lists: readonly ListSummary[], portfolios: readonly PortfolioSummary[] = []): ChainsView => {
  const read = readScope(params, lists, portfolios)
  const notes = [...read.notes]
  let view: ChainsViewMode = 'lanes'
  const views = params.getAll('view')
  if (views.length > 0) {
    if (views.length === 1 && views[0] === 'graph') view = 'graph'
    else notes.push(i18n.t('chains:notes.unknownView', { view: views.join(', ') }))
  }
  let rel = false
  const rels = params.getAll('rel')
  if (rels.length > 0) {
    if (rels.length === 1 && rels[0] === '1') rel = true
    else notes.push(i18n.t('relations:chain.unknownRel', { value: rels.join(', ') }))
  }
  return { ...read, notes, view, chain: params.get('chain'), rel }
}

/**
 * The chain to draw: the one whose id is `value`, else (an old address) the one whose `chainKey` equals it,
 * else the first (`notInView` when a value was given but matches none of `chains`).
 */
export function selectChain(chains: readonly Chain[], value: string | null): { chain: Chain | null; notInView: boolean } {
  const first = chains[0] ?? null
  if (first === null || value === null) return { chain: first, notInView: false }
  const found = chains.find((c) => c.id === value) ?? chains.find((c) => c.key === chainKey(value))
  return found ? { chain: found, notInView: false } : { chain: first, notInView: true }
}

/**
 * The query string after changing the view or the chain: every other param kept, `view` written only
 * for the graph, `chain` left out for `null` and for the first chain's key (FR-101, OQ-101).
 */
export function chainGraphSearch(
  params: URLSearchParams,
  change: { view?: ChainsViewMode; chain?: string | null; rel?: boolean },
  firstKey: string | null = null,
): string {
  const parts: string[] = []
  let viewDone = false
  let chainDone = false
  let relDone = false
  const rel = 'rel' in change ? change.rel : undefined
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
    } else if (k === 'rel' && 'rel' in change) {
      if (rel === true && !relDone) parts.push('rel=1')
      relDone = true
    } else parts.push(`${enc(k)}=${enc(v)}`)
  }
  if (view === 'graph' && !viewDone) parts.push('view=graph')
  if (chain != null && chain !== firstKey && !chainDone) parts.push(`chain=${enc(chain)}`)
  if (rel === true && !relDone) parts.push('rel=1')
  return parts.join('&')
}

export type ChainsPlan = {
  /** How many stocks the scope has before the search and filters. */
  scopeCount: number
  /** The stocks in view: the scope's stocks that pass the search and filters. */
  inView: Stock[]
  narrowed: boolean
  result: ChainsResult
}

/** Scope, then search and filters, then grouping. Pure and synchronous: it reruns on every control change (NFR-001). */
export function planChains(args: {
  stocks: readonly Stock[]
  scope: string
  filters: FilterState
  usdThbRate: string | null
  chains: readonly ChainSummary[]
}): ChainsPlan {
  const scoped = stocksInScope(args.stocks, args.scope)
  const inView = applyStockFilters(scoped, args.filters)
  // Narrowed: a scope, a search or a filter is on, so chains with nothing in view are left out and counted.
  const narrowed = args.scope !== 'all' || args.filters.q.trim() !== '' || [...args.filters.picks.values()].some((v) => v.size > 0)
  return {
    scopeCount: scoped.length,
    inView,
    narrowed,
    result: groupChains({ chains: args.chains, stocks: inView, usdThbRate: args.usdThbRate, narrowed }),
  }
}

/**
 * The stocks page (or the list page for a list scope) with the current search and filters, the held
 * filter for the held scope, and the value-chain pick replaced by `chain` (`null` is "Not set"), FR-006 and FR-008.
 */
export function chainStocksHref(scope: string, filters: FilterState, chain: string | null): string {
  const picks = new Map(filters.picks)
  picks.set('valueChain', new Set([chain]))
  if (scope === 'held') picks.set('held', new Set(['yes']))
  if (scope === 'favorites') picks.set('favorite', new Set(['yes']))
  const base = scope === 'all' || scope === 'held' || scope === 'favorites' ? '/stocks' : `/lists/${scope}`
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

const byTicker = (a: Stock, b: Stock) => (a.ticker < b.ticker ? -1 : a.ticker > b.ticker ? 1 : 0)

/** Held first, then by ticker, as the lanes. */
export function candidatesOf(stocks: readonly Stock[], chainId: string): Stock[] {
  return stocks
    .filter((s) => !s.chains.some((c) => c.chainId === chainId))
    .sort((a, b) => (a.holding !== null) === (b.holding !== null) ? byTicker(a, b) : a.holding !== null ? -1 : 1)
}

