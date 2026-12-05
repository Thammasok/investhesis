import { describe, expect, it } from 'vitest'
import { CHAIN_AREAS, type Chain, type ChainArea } from '@investhesis/domain'
import { makeStock } from '@/test/stock-fixtures'
import type { Stock } from '@/features/stocks/types'
import { buildChainGraph, STAGE_GAP, STAGE_WIDTH, ROW_GAP } from './chain-graph-model'

type Spec = Partial<Record<ChainArea, (string | { t: string; held?: boolean; value?: string | null })[]>>

function setup(spec: Spec) {
  const stocksById = new Map<string, Stock>()
  const areas = CHAIN_AREAS.filter((a) => a === 'Upstream' || a === 'Midstream' || a === 'Downstream' || (spec[a]?.length ?? 0) > 0).map((position) => {
    const stocks = (spec[position] ?? []).map((e) => {
      const o = typeof e === 'string' ? { t: e } : e
      const stock = makeStock({ ticker: o.t })
      stocksById.set(stock.id, stock)
      return { id: stock.id, held: o.held ?? false, value: o.value ?? null }
    })
    return { position, stocks, count: stocks.length, held: stocks.filter((s) => s.held).length, value: '777.00', valueShare: '12.3' }
  })
  const chain: Chain = { id: 'k', key: 'k', title: 'K', description: null, order: 0, count: 0, held: 0, value: '0.00', leftOut: { noAmount: 0, needsRate: 0 }, areas }
  return { chain, stocksById }
}
const node = (g: ReturnType<typeof buildChainGraph>, id: string) => g.nodes.find((n) => n.id === id)!

describe('buildChainGraph', () => {
  it('TC-U-1112 three stages always, side by side, same height', () => {
    const g = buildChainGraph(setup({ Upstream: ['ASML', 'AMAT'], Midstream: ['TSM'] }))
    const stages = ['Upstream', 'Midstream', 'Downstream'].map((a) => node(g, `stage:${a}`))
    expect(stages.map((s) => s.position.x)).toEqual([0, 352, 704])
    expect(stages.map((s) => s.position.y)).toEqual([0, 0, 0])
    expect(stages.map((s) => s.height)).toEqual([248, 248, 248])
    expect(stages.every((s) => s.width === STAGE_WIDTH)).toBe(true)
    expect(STAGE_GAP).toBe(96)
    expect((stages[2].data as { count: number }).count).toBe(0)
  })

  it('TC-U-1113 an empty stage keeps room for one row', () => {
    const g = buildChainGraph(setup({ Downstream: ['MSFT'] }))
    expect(['Upstream', 'Midstream', 'Downstream'].map((a) => node(g, `stage:${a}`).height)).toEqual([176, 176, 176])
    const empty = buildChainGraph(setup({}))
    expect(node(empty, 'stage:Upstream').height).toBe(176)
  })

  it('TC-U-1114 stock nodes are children placed in order inside their stage', () => {
    const s = setup({ Midstream: [{ t: 'TSM', held: true, value: '1000.00' }, { t: 'NVDA', held: true }, 'AMD'] })
    const g = buildChainGraph(s)
    const kids = g.nodes.filter((n) => n.type === 'stock')
    expect(kids.map((n) => n.id)).toEqual(['stock:s-TSM', 'stock:s-NVDA', 'stock:s-AMD'])
    expect(kids.map((n) => n.parentId)).toEqual(Array(3).fill('stage:Midstream'))
    expect(kids.every((n) => n.extent === 'parent' && n.width === 232 && n.height === 64)).toBe(true)
    expect(kids.map((n) => n.position.x)).toEqual([12, 12, 12])
    expect(kids.map((n) => n.position.y)).toEqual([100, 172, 244])
  })

  it('TC-U-1115 parents come before children and areas follow CHAIN_AREAS', () => {
    const g = buildChainGraph(setup({ NoPosition: ['E'], Integrated: ['D'], Downstream: ['C'], Midstream: ['B'], Upstream: ['A'] }))
    expect(g.nodes.map((n) => n.id)).toEqual([
      'stage:Upstream', 'stock:s-A', 'stage:Midstream', 'stock:s-B', 'stage:Downstream', 'stock:s-C',
      'stage:Integrated', 'stock:s-D', 'stage:NoPosition', 'stock:s-E',
    ])
  })

  it('TC-U-1116 Integrated and No position appear only when used, full width, below', () => {
    const a = buildChainGraph(setup({ Upstream: ['X'] }))
    expect(a.nodes.some((n) => n.id === 'stage:Integrated' || n.id === 'stage:NoPosition')).toBe(false)
    const b = buildChainGraph(setup({ Upstream: ['X'], Integrated: ['INTC'], NoPosition: ['BCP'] }))
    const stageH = node(b, 'stage:Upstream').height!
    const i = node(b, 'stage:Integrated')
    const n = node(b, 'stage:NoPosition')
    expect(i.position).toEqual({ x: 0, y: stageH + ROW_GAP })
    expect(i.width).toBe(960)
    expect(n.position.y).toBe(i.position.y + i.height! + ROW_GAP)
    expect(n.width).toBe(960)
  })

  it('TC-U-1117 wide groups flow in three columns', () => {
    const g = buildChainGraph(setup({ Integrated: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] }))
    const kids = g.nodes.filter((n) => n.parentId === 'stage:Integrated')
    const colW = kids[0].width!
    const col = kids.map((k) => Math.round((k.position.x - 12) / (colW + 8)))
    const row = kids.map((k) => (k.position.y - 100) / 72)
    expect(col).toEqual([0, 1, 2, 0, 1, 2, 0])
    expect(row).toEqual([0, 0, 0, 1, 1, 1, 2])
    expect(node(g, 'stage:Integrated').height).toBe(320)
    expect(12 + 3 * colW + 2 * 8 + 12).toBeLessThanOrEqual(960)
  })

  it('TC-U-1118 two stage edges, always', () => {
    for (const spec of [{ Downstream: ['Z'] }, {}, { Integrated: ['I'] }] as Spec[]) {
      const { edges } = buildChainGraph(setup(spec))
      expect(edges.map((e) => [e.source, e.target])).toEqual([
        ['stage:Upstream', 'stage:Midstream'],
        ['stage:Midstream', 'stage:Downstream'],
      ])
      expect(edges.every((e) => e.focusable === false && e.type === 'smoothstep')).toBe(true)
      expect(edges.every((e) => (e.markerEnd as { type: string }).type === 'arrowclosed')).toBe(true)
    }
  })

  it('TC-U-1119 node data carries the stock, held flag, value and area; counts come from the group', () => {
    const s = setup({ Midstream: [{ t: 'TSM', held: true, value: '1000.00' }] })
    const g = buildChainGraph(s)
    const tsm = s.stocksById.get('s-TSM')
    expect(node(g, 'stock:s-TSM').data).toEqual({ stock: tsm, held: true, value: '1000.00', area: 'Midstream' })
    // the group's own figures, not recomputed (777.00 is not the sum of the stocks)
    expect(node(g, 'stage:Midstream').data).toBe(s.chain.areas[1])
    expect((node(g, 'stage:Midstream').data as { value: string }).value).toBe('777.00')
  })

  it('TC-U-1120 a stock missing from stocksById is skipped', () => {
    const s = setup({ Upstream: ['ASML', 'GONE'] })
    s.stocksById.delete('s-GONE')
    const g = buildChainGraph(s)
    expect(g.nodes.filter((n) => n.type === 'stock').map((n) => n.id)).toEqual(['stock:s-ASML'])
    expect(node(g, 'stage:Upstream').height).toBe(176)
  })

  it('TC-U-1121 bounds and speed for 200 stocks', () => {
    const make = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}${i}`)
    const s = setup({ Upstream: make('U', 60), Midstream: make('M', 60), Downstream: make('D', 60), Integrated: make('I', 10), NoPosition: make('N', 10) })
    const t0 = performance.now()
    const g = buildChainGraph(s)
    const ms = performance.now() - t0
    console.log(`TC-U-1121 buildChainGraph 200 stocks: ${ms.toFixed(2)} ms`)
    expect(ms).toBeLessThan(50)
    expect(g.bounds.width).toBe(960)
    const last = node(g, 'stage:NoPosition')
    expect(g.bounds.height).toBe(last.position.y + last.height!)
    expect(new Set(g.nodes.map((n) => n.id)).size).toBe(g.nodes.length)
    expect(g.nodes.filter((n) => n.type === 'stock')).toHaveLength(200)
    expect(buildChainGraph(s)).toEqual(g) // pure
  })
})

describe('buildChainGraph relation edges', () => {
  const rel = (id: string, from: string, to: string, extra: { kind?: 'supplies' | 'competes'; criticality?: 'very_high' | 'high' | 'medium' | 'low' | null } = {}) => ({
    id,
    kind: extra.kind ?? ('supplies' as const),
    fromId: `s-${from}`,
    toId: `s-${to}`,
    criticality: extra.criticality ?? null,
  })

  it('TC-U-1555 returns edges only for the relations it is given: arrows with a marker, strong ones thick, competes dashed', () => {
    const base = setup({ Upstream: ['MU'], Midstream: ['NVDA'], Downstream: ['MSFT'] })
    const g = buildChainGraph({ ...base, relations: [rel('a', 'MU', 'NVDA', { criticality: 'high' }), rel('b', 'NVDA', 'MSFT', { criticality: 'very_high' }), rel('c', 'MU', 'MSFT', { kind: 'competes' })] })
    expect(g.edges.map((e) => [e.source, e.target])).toEqual([
      ['stock:s-MU', 'stock:s-NVDA'],
      ['stock:s-NVDA', 'stock:s-MSFT'],
      ['stock:s-MU', 'stock:s-MSFT'],
    ])
    const [a, b, c] = g.edges
    expect(a?.markerEnd).toBeDefined()
    expect(a?.className).toBe('rel-supplies rel-strong')
    const weak = buildChainGraph({ ...base, relations: [rel('d', 'MU', 'NVDA', { criticality: 'medium' })] }).edges[0]
    expect(weak?.className).toBe('rel-supplies')
    expect(b?.className).toContain('rel-strong')
    expect(c?.markerEnd).toBeUndefined()
    expect(c?.className).toBe('rel-competes')
    expect(g.edges.every((e) => e.focusable === false)).toBe(true)
  })

  it('keeps the two stage arrows when no relation is given', () => {
    const g = buildChainGraph(setup({ Upstream: ['MU'], Midstream: ['NVDA'] }))
    expect(g.edges.map((e) => e.id)).toEqual(['edge:Upstream-Midstream', 'edge:Midstream-Downstream'])
  })
})
