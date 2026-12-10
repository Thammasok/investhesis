import { chainKey, type StockChain } from '@investhesis/domain'
import type { ListSummary, Stock } from '@/features/stocks/types'
import type { CeoYear } from '@/features/ceo/types'
import type { Thesis } from '@/features/theses/types'

const stamp = '2026-11-21T10:00:00.000Z'

/** A UUID-shaped chain id made from a chain's key, so equal names (ignoring case) share an id. */
export function chainIdFor(name: string): string {
  let hash = 2166136261
  for (const ch of chainKey(name)) hash = Math.imul(hash ^ (ch.codePointAt(0) ?? 0), 16777619) >>> 0
  return `00000000-0000-4000-8000-${hash.toString(16).padStart(12, '0')}`
}

const legacyPosition = (position: string | null | undefined): StockChain['position'] =>
  position === 'Upstream' || position === 'Midstream' || position === 'Downstream' || position === 'Integrated' ? position : null

/** A stock with no lenses set; override what a test needs. */
/** `valueChain` and `chainPosition` are shorthand for a one-chain membership; they are not on the web's `Stock`. */
export type StockOverrides = Partial<Stock> & { valueChain?: string | null; chainPosition?: string | null }

export function makeStock(input: StockOverrides = {}): Stock {
  const { valueChain, chainPosition, ...overrides } = input
  const ticker = overrides.ticker ?? 'AAPL'
  // A test that sets only the legacy first chain also gets the matching membership, with an id made from the chain key.
  const legacy = valueChain?.trim()
  const chains =
    overrides.chains ??
    (legacy
      ? [{ chainId: chainIdFor(legacy), name: legacy, order: 0, position: legacyPosition(chainPosition) }]
      : [])
  return {
    id: `s-${ticker}`,
    market: 'US',
    ticker,
    exchange: 'NASDAQ',
    currency: 'USD',
    name: `${ticker} Inc.`,
    indexMembership: [],
    gicsSector: null,
    setIndustryGroup: null,
    size: null,
    style: null,
    economicCycle: null,
    lynchType: null,
    lifeCycle: null,
    customers: [],
    revenueTypes: [],
    moat: null,
    ceoStyle: null,
    themes: [],
    volatility: null,
    holding: null,
    portfolios: [],
    favorite: false,
    lensSources: {},
    listIds: [],
    createdAt: stamp,
    updatedAt: stamp,
    ...overrides,
    chains,
  }
}

export function makeList(id: string, name: string, stockCount = 0): ListSummary {
  return { id, name, stockCount, createdAt: stamp, updatedAt: stamp }
}

/** A thesis entry of `stockId`; override what a test needs. `createdAt` equals `updatedAt`, so it is not edited. */
export function makeThesis(overrides: Partial<Thesis> = {}): Thesis {
  return {
    id: 't-1',
    stockId: 's-AAPL',
    type: 'buy',
    date: '2026-11-20',
    note: 'A reason to hold.',
    targetPrice: null,
    invalidation: null,
    createdAt: stamp,
    updatedAt: stamp,
    ...overrides,
  }
}

/** A CEO year of `stockId`; override what a test needs. `createdAt` equals `updatedAt`. */
export function makeCeoYear(overrides: Partial<CeoYear> = {}): CeoYear {
  return {
    id: 'c-2024',
    stockId: 's-AAPL',
    year: 2024,
    ceoName: 'Jane Doe',
    style: 'turnaround',
    note: null,
    createdAt: stamp,
    updatedAt: stamp,
    ...overrides,
  }
}
