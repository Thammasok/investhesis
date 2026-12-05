import type { Edge, Node } from '@xyflow/react'
import { CHAIN_AREAS, type Chain, type ChainArea, type ChainAreaGroup, type Relation } from '@investhesis/domain'
import type { Stock } from '@/features/stocks/types'

/** Fixed sizes: the layout never measures a node (design.md ADR-103). */
export const STAGE_WIDTH = 256
export const STAGE_GAP = 96
export const STAGE_HEADER = 88
export const NODE_HEIGHT = 64
export const NODE_GAP = 8
export const PADDING = 12
export const ROW_GAP = 48

const STAGE_COUNT = 3
const WIDE_COLUMNS = 3
const FULL_WIDTH = STAGE_COUNT * STAGE_WIDTH + (STAGE_COUNT - 1) * STAGE_GAP

// Mapped types (not the interface itself) so they satisfy React Flow's Record<string, unknown> bound.
export type StageNodeData = { [K in keyof ChainAreaGroup]: ChainAreaGroup[K] }
export type StockNodeData = { stock: Stock; held: boolean; value: string | null; area: ChainArea }
export type StageNode = Node<StageNodeData, 'stage'>
export type StockNode = Node<StockNodeData, 'stock'>
export type GraphNode = StageNode | StockNode
export type GraphEdge = Edge

export interface ChainGraph {
  nodes: GraphNode[]
  edges: GraphEdge[]
  bounds: { width: number; height: number }
}

const groupHeight = (rows: number): number =>
  PADDING + STAGE_HEADER + rows * NODE_HEIGHT + Math.max(rows - 1, 0) * NODE_GAP + PADDING

/** Criticalities drawn thick (FR-310); the text list names every criticality, so width is never the only cue. */
// React Flow words an unlabelled edge "Edge from <node id> to <node id>" in English; only `null` removes the attribute, and its type leaves `null` out.
// The arrows are decorative (aria-hidden), the list below the canvas carries the facts.
const NO_EDGE_LABEL = null as unknown as undefined
const STRONG = new Set(['very_high', 'high'])

/** One arrow per `supplies` relation (default bezier, arrowhead at the customer), a dashed line per `competes`. */
function relationEdge(r: Pick<Relation, 'id' | 'kind' | 'fromId' | 'toId' | 'criticality'>): GraphEdge {
  const supplies = r.kind === 'supplies'
  return {
    id: `rel:${r.id}`,
    source: `stock:${r.fromId}`,
    target: `stock:${r.toId}`,
    type: 'default',
    className: [supplies ? 'rel-supplies' : 'rel-competes', supplies && r.criticality !== null && STRONG.has(r.criticality) ? 'rel-strong' : ''].filter(Boolean).join(' '),
    ...(supplies && { markerEnd: { type: 'arrowclosed' as const } }),
    focusable: false,
    // The arrow is decorative (the list below the canvas carries the same facts); the default label is English text with node ids.
    ariaLabel: NO_EDGE_LABEL,
  }
}

/**
 * Turns one chain into stage groups and stock children. The arrows are the stage order (upstream to downstream) unless
 * `relations` holds some: then they are the relations between the chain's stocks (`chainRelations(...).drawn`).
 * Pure and synchronous.
 */
export function buildChainGraph({
  chain,
  stocksById,
  relations = [],
}: {
  chain: Chain
  stocksById: ReadonlyMap<string, Stock> | Record<string, Stock>
  relations?: readonly Pick<Relation, 'id' | 'kind' | 'fromId' | 'toId' | 'criticality'>[]
}): ChainGraph {
  const lookup = (id: string): Stock | undefined => (stocksById instanceof Map ? stocksById.get(id) : (stocksById as Record<string, Stock>)[id])
  const byArea = new Map<ChainArea, ChainAreaGroup>(chain.areas.map((a) => [a.position, a]))
  const visible = (area: ChainArea) =>
    (byArea.get(area)?.stocks ?? []).flatMap((s) => {
      const stock = lookup(s.id)
      return stock ? [{ s, stock }] : []
    })
  const emptyGroup = (position: ChainArea): ChainAreaGroup => ({ position, stocks: [], count: 0, held: 0, value: '0.00', valueShare: null })

  const rows = Math.max(...CHAIN_AREAS.slice(0, STAGE_COUNT).map((a) => Math.max(visible(a).length, 1)))
  const stageHeight = groupHeight(rows)

  const nodes: GraphNode[] = []
  let nextY = stageHeight + ROW_GAP
  let bottom = stageHeight
  const wideWidth = Math.floor((FULL_WIDTH - 2 * PADDING - (WIDE_COLUMNS - 1) * NODE_GAP) / WIDE_COLUMNS)

  CHAIN_AREAS.forEach((area, index) => {
    const items = visible(area)
    const wide = index >= STAGE_COUNT
    if (wide && items.length === 0) return
    const group = byArea.get(area) ?? emptyGroup(area)
    const nodeRows = wide ? Math.ceil(items.length / WIDE_COLUMNS) : 0
    const width = wide ? FULL_WIDTH : STAGE_WIDTH
    const height = wide ? groupHeight(nodeRows) : stageHeight
    const x = wide ? 0 : index * (STAGE_WIDTH + STAGE_GAP)
    const y = wide ? nextY : 0
    if (wide) {
      nextY += height + ROW_GAP
      bottom = y + height
    }
    const parentId = `stage:${area}`
    nodes.push({ id: parentId, type: 'stage', position: { x, y }, width, height, data: group, draggable: false, selectable: false, focusable: false })
    items.forEach(({ s, stock }, i) => {
      const col = wide ? i % WIDE_COLUMNS : 0
      const row = wide ? Math.floor(i / WIDE_COLUMNS) : i
      const w = wide ? wideWidth : STAGE_WIDTH - 2 * PADDING
      nodes.push({
        id: `stock:${s.id}`,
        type: 'stock',
        parentId,
        extent: 'parent',
        position: { x: PADDING + col * (w + NODE_GAP), y: PADDING + STAGE_HEADER + row * (NODE_HEIGHT + NODE_GAP) },
        width: w,
        height: NODE_HEIGHT,
        data: { stock, held: s.held, value: s.value, area },
        draggable: false,
      })
    })
  })

  const edge = (from: ChainArea, to: ChainArea): GraphEdge => ({
    id: `edge:${from}-${to}`,
    source: `stage:${from}`,
    target: `stage:${to}`,
    type: 'smoothstep',
    markerEnd: { type: 'arrowclosed' as const },
    focusable: false,
    ariaLabel: NO_EDGE_LABEL,
  })

  const edges = relations.length > 0 ? relations.map(relationEdge) : [edge('Upstream', 'Midstream'), edge('Midstream', 'Downstream')]
  return { nodes, edges, bounds: { width: FULL_WIDTH, height: bottom } }
}
