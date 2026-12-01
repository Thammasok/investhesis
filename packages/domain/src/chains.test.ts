import { describe, expect, it } from 'vitest'
import { CHAIN_AREAS, ChainRename, chainKey, groupChains, valueAtCost } from './index.ts'
import type { GroupableStock } from './index.ts'

type Holding = NonNullable<GroupableStock['holding']>
type ChainStock = Parameters<typeof groupChains>[0]['stocks'][number]

const thb = (shares: string | null, averageCost: string | null): Holding => ({ shares, averageCost, costCurrency: 'THB' })
const usd = (shares: string | null, averageCost: string | null): Holding => ({ shares, averageCost, costCurrency: 'USD' })

let seq = 0
const stock = (over: Partial<ChainStock> & { ticker?: string } = {}): ChainStock => {
  seq += 1
  return {
    id: `s${seq}`,
    ticker: `T${seq}`,
    name: `Stock ${seq}`,
    createdAt: '2026-01-01T00:00:00.000Z',
    market: 'US',
    gicsSector: null,
    setIndustryGroup: null,
    chains: [],
    valueChain: null,
    valueChainPosition: null,
    size: null,
    style: null,
    economicCycle: null,
    lynchType: null,
    lifeCycle: null,
    customers: [],
    revenueTypes: [],
    moat: null,
    themes: [],
    volatility: null,
    indexMembership: [],
    holding: null,
    ...over,
  }
}
const idOf = (name: string) => `c-${chainKey(name)}`
/** A stock in the chain `name` (position from `valueChainPosition`, the old way of writing a test). */
const inChain = (name: string, over: Partial<ChainStock> & { valueChainPosition?: string | null } = {}) => {
  const { valueChainPosition, ...rest } = over
  const position = (['Upstream', 'Midstream', 'Downstream', 'Integrated'] as const).find((p) => p === valueChainPosition) ?? null
  return stock({ chains: [{ chainId: idOf(name), name, order: 0, position }], ...rest })
}
/** The list of chains for the names, in the order of first use. */
const listOf = (...names: string[]) =>
  [...new Map(names.map((n) => [chainKey(n), n])).values()].map((name, order) => ({ id: idOf(name), name, description: null, order }))
const group = (stocks: ChainStock[], usdThbRate: string | null = null, names?: string[], narrowed = false) =>
  groupChains({
    chains: listOf(...(names ?? stocks.flatMap((s) => s.chains.map((c) => c.name)))),
    stocks,
    usdThbRate,
    narrowed,
  })

describe('chains', () => {
  it('TC-U-900 chainKey folds case and surrounding spaces only', () => {
    const keys = [' AI & Semis ', 'ai & semis', 'AI &  Semis', 'น้ำมัน'].map(chainKey)
    expect(keys).toEqual(['ai & semis', 'ai & semis', 'ai &  semis', 'น้ำมัน'])
    expect(keys[0]).toBe(keys[1])
    expect(keys[2]).not.toBe(keys[1])
  })

  it('TC-U-901 valueAtCost matches what groupConcentration used to compute', () => {
    const scaled = (r: ReturnType<typeof valueAtCost>) => ('value' in r ? Number(r.value) / 1e14 : r.reason)
    expect(valueAtCost(thb('10', '12.5'), null)).toEqual({ value: 125n * 10n ** 14n / 1n })
    expect(scaled(valueAtCost(thb('10', '12.5'), null))).toBe(125)
    expect(scaled(valueAtCost(usd('2', '100.25'), '36.5'))).toBe(7318.25)
    expect(valueAtCost(usd('2', '100.25'), null)).toEqual({ reason: 'needs-rate' })
    expect(valueAtCost(thb(null, '1'), null)).toEqual({ reason: 'no-amount' })
    expect(valueAtCost(thb('1', null), null)).toEqual({ reason: 'no-amount' })
    expect(valueAtCost(null, null)).toEqual({ reason: 'not-held' })
  })

  it('TC-U-902 chains follow the saved list order, not size; a name differing in case is one chain', () => {
    const stocks = [inChain('Oil & Gas'), inChain('AI & Semis'), inChain('ai & semis'), inChain('AI & Semis'), inChain('Banks')]
    const { chains } = group(stocks, null, ['Oil & Gas', 'AI & Semis', 'Banks'])
    expect(chains.map((c) => [c.title, c.count, c.order])).toEqual([
      ['Oil & Gas', 1, 0],
      ['AI & Semis', 3, 1],
      ['Banks', 1, 2],
    ])
    expect(chains[1]?.key).toBe('ai & semis')
    expect(chains[1]?.id).toBe(idOf('AI & Semis'))
  })

  it('TC-U-903 the title is the chain name and carries its description; there are no spellings', () => {
    const { chains } = groupChains({
      chains: [{ id: 'x', name: 'X Chain', description: 'About X', order: 0 }],
      stocks: [],
      usdThbRate: null,
      narrowed: false,
    })
    expect(chains[0]).toMatchObject({ id: 'x', title: 'X Chain', description: 'About X', order: 0, count: 0 })
    expect('spellings' in (chains[0] ?? {})).toBe(false)
  })

  it('TC-U-904 areas follow the position; lanes always present, extra areas only when used', () => {
    const positions = ['Upstream', 'Downstream', 'Integrated', 'None', null]
    const stocks = [
      ...positions.map((p) => inChain('Big', { valueChainPosition: p })),
      inChain('Small', { valueChainPosition: 'Midstream' }),
    ]
    const { chains } = group(stocks)
    expect(chains[0]?.areas.map((a) => [a.position, a.count])).toEqual([
      ['Upstream', 1],
      ['Midstream', 0],
      ['Downstream', 1],
      ['Integrated', 1],
      ['NoPosition', 2],
    ])
    expect(chains[1]?.areas.map((a) => a.position)).toEqual(['Upstream', 'Midstream', 'Downstream'])
    expect(CHAIN_AREAS).toEqual(['Upstream', 'Midstream', 'Downstream', 'Integrated', 'NoPosition'])
  })

  it('TC-U-905 order inside an area is valued held, unvalued held, not held, each by ticker', () => {
    const lane = { valueChainPosition: 'Midstream' }
    const stocks = [
      inChain('C', { ...lane, ticker: 'INTC' }),
      inChain('C', { ...lane, ticker: 'NVDA', holding: thb(null, null) }),
      inChain('C', { ...lane, ticker: 'MSFT', holding: thb('1', '100') }),
      inChain('C', { ...lane, ticker: 'ARM' }),
      inChain('C', { ...lane, ticker: 'AMD', holding: thb(null, null) }),
      inChain('C', { ...lane, ticker: 'AAPL', holding: thb('1', '300') }),
    ]
    const byId = new Map(stocks.map((s) => [s.id, s.ticker]))
    const area = group(stocks).chains[0]?.areas[1]
    expect(area?.stocks.map((s) => byId.get(s.id))).toEqual(['AAPL', 'MSFT', 'AMD', 'NVDA', 'ARM', 'INTC'])
    expect(area?.stocks.map((s) => [s.held, s.value])).toEqual([
      [true, '300.00'],
      [true, '100.00'],
      [true, null],
      [true, null],
      [false, null],
      [false, null],
    ])
  })

  it('TC-U-906 counts, values and shares per area and per chain are exact', () => {
    const stocks = [
      inChain('C', { valueChainPosition: 'Upstream', holding: thb('1', '100') }),
      inChain('C', { valueChainPosition: 'Midstream', holding: thb('1', '200') }),
      inChain('C', { valueChainPosition: 'Midstream' }),
      inChain('C', { valueChainPosition: 'Downstream', holding: usd('1', '0.01') }),
    ]
    const chain = group(stocks, '36.123456').chains[0]
    expect(chain).toMatchObject({ value: '300.36', held: 3, count: 4 })
    const [up, mid, down] = chain?.areas ?? []
    expect(up).toMatchObject({ value: '100.00', valueShare: '33.3', count: 1, held: 1 })
    expect(mid).toMatchObject({ value: '200.00', valueShare: '66.6', count: 2, held: 1 })
    expect(down).toMatchObject({ value: '0.36', valueShare: '0.1', count: 1, held: 1 })
  })

  it('TC-U-907 left-out held stocks are counted, rate need is reported, zero value gives null shares', () => {
    const stocks = [
      inChain('C', { valueChainPosition: 'Upstream', holding: thb(null, '5') }),
      inChain('C', { valueChainPosition: 'Upstream', holding: usd('1', '5') }),
    ]
    const result = group(stocks)
    const chain = result.chains[0]
    expect(result.needsRate).toBe(true)
    expect(chain).toMatchObject({ leftOut: { noAmount: 1, needsRate: 1 }, value: '0.00', held: 2 })
    expect(chain?.areas.every((a) => a.valueShare === null)).toBe(true)
  })

  it('TC-U-908 stocks with no chain name are reported, not grouped', () => {
    const none = [stock(), stock(), stock()]
    const result = group([...none, inChain('Banks')])
    expect(result.chains).toHaveLength(1)
    expect(result.noChainIds).toEqual(none.map((s) => s.id))
    expect(result.needsRate).toBe(false)
  })

  it('TC-U-909 ChainRename accepts a valid body and applies the name rules to "to"', () => {
    expect(ChainRename.parse({ from: 'AI semis', to: '  AI & Semis  ' })).toEqual({
      from: 'AI semis',
      to: 'AI & Semis',
      merge: false,
    })
    const paths = (input: unknown) => {
      const r = ChainRename.safeParse(input)
      return r.success ? null : r.error.issues.map((i) => i.path.join('.'))
    }
    expect(paths({ from: 'x', to: '' })).toEqual(['to'])
    expect(paths({ from: 'x', to: 'a'.repeat(61) })).toEqual(['to'])
    expect(paths({ from: 'x', to: '😀'.repeat(60) })).toBeNull()
  })

  it('TC-U-910 ChainRename rejects a missing from, a non-boolean merge and unknown keys', () => {
    const paths = (input: unknown) => {
      const r = ChainRename.safeParse(input)
      return r.success ? null : r.error.issues.map((i) => i.path.join('.'))
    }
    expect(paths({ to: 'X' })).toEqual(['from'])
    expect(paths({ from: 'A', to: 'X', merge: 'yes' })).toEqual(['merge'])
    expect(paths({ from: 'A', to: 'X', userId: 'u' })).toEqual(['userId'])
  })

  it('TC-U-1370 groupChains follows the list order and shows empty chains when not narrowed', () => {
    const chains = [
      { id: 'x', name: 'x', description: null, order: 0 },
      { id: 'y', name: 'y', description: null, order: 1 },
    ]
    const s1 = stock({ chains: [{ chainId: 'y', name: 'y', order: 1, position: 'Upstream' }] })
    const all = groupChains({ chains, stocks: [s1], usdThbRate: null, narrowed: false })
    expect(all.chains.map((c) => [c.id, c.count])).toEqual([['x', 0], ['y', 1]])
    expect(all.chains[0]?.areas.map((a) => a.position)).toEqual(['Upstream', 'Midstream', 'Downstream'])
    expect(all.hiddenEmpty).toBe(0)
    const narrowed = groupChains({ chains, stocks: [s1], usdThbRate: null, narrowed: true })
    expect(narrowed.chains.map((c) => c.id)).toEqual(['y'])
    expect(narrowed.hiddenEmpty).toBe(1)
  })

  it('TC-U-1371 a stock in two chains counts in each', () => {
    const chains = [
      { id: 'a', name: 'a', description: null, order: 0 },
      { id: 'b', name: 'b', description: null, order: 1 },
    ]
    const s1 = stock({
      holding: thb('10', '10'),
      chains: [
        { chainId: 'a', name: 'a', order: 0, position: 'Upstream' },
        { chainId: 'b', name: 'b', order: 1, position: 'Downstream' },
      ],
    })
    const r = groupChains({ chains, stocks: [s1], usdThbRate: null, narrowed: false })
    expect(r.chains.map((c) => [c.id, c.count, c.held, c.value])).toEqual([['a', 1, 1, '100.00'], ['b', 1, 1, '100.00']])
    expect(r.noChainIds).toEqual([])
  })
})
