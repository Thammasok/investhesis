import { chainKey } from '@investhesis/domain'
import type { Stock } from '@/features/stocks/types'

/** The chains the given stocks belong to: id and name, first seen wins (names are unique per investor). */
export type ChainRef = { chainId: string; name: string }

export const CHAIN_LENSES: readonly string[] = ['valueChain', 'valueChainPosition']

export function chainRefsOf(stocks: readonly Pick<Stock, 'chains'>[]): ChainRef[] {
  const byId = new Map<string, ChainRef>()
  for (const stock of stocks) {
    for (const c of stock.chains) if (!byId.has(c.chainId)) byId.set(c.chainId, { chainId: c.chainId, name: c.name })
  }
  return [...byId.values()]
}

/** Chain id to name, for labels. */
export const chainNamesOf = (stocks: readonly Pick<Stock, 'chains'>[]): ReadonlyMap<string, string> =>
  new Map(chainRefsOf(stocks).map((c) => [c.chainId, c.name]))

/** The id of the chain with this name (case and outer spaces ignored), or `undefined`. */
export function chainIdByName(refs: readonly ChainRef[], name: string): string | undefined {
  const key = chainKey(name)
  return refs.find((c) => chainKey(c.name) === key)?.chainId
}
