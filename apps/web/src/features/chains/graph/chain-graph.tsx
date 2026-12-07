import {
  Background,
  BackgroundVariant,
  ControlButton,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useStore,
  useStoreApi,
} from '@xyflow/react'
import type { Chain, Relation } from '@investhesis/domain'
import { MaximizeIcon, MinusIcon, PlusIcon } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, type FocusEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { Stock } from '@/features/stocks/types'
import { useTheme } from '@/theme/use-theme'
import { buildChainGraph } from './chain-graph-model'
import { StageGroupNode } from './stage-group-node'
import { StockNode } from './stock-node'
import './chain-graph.css'
import './relation-edge.css'

// Defined once: a new object per render would remount every node.
const NODE_TYPES = { stage: StageGroupNode, stock: StockNode }
const FIT_PADDING = 0.15
const MIN_ZOOM = 0.2
const MAX_ZOOM = 1.5
// Nodes are not focusable, so React Flow's "press enter to select, delete to remove" hints would only mislead.
const ARIA_LABELS = { 'node.a11yDescription.default': '', 'edge.a11yDescription.default': '' }
// React Flow gives a node `pointer-events: none` unless it can be selected, dragged or clicked. The links inside must
// stay clickable, so a click handler (which does nothing) is what keeps them live.
const noop = () => {}

/** 0 under prefers-reduced-motion, else 200 ms. Read when used, so a change of setting applies at once. */
const motion = () => ({ duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200 })

type Props = {
  chain: Chain
  stocksById: ReadonlyMap<string, Stock> | Record<string, Stock>
  /** The chain's title as shown (its earliest spelling). */
  title: string
  /** The relations to draw as arrows (already limited to this chain's stocks in view); none keeps the stage arrows. */
  relations?: readonly Relation[] | undefined
}

/** Zoom in, zoom out and fit. React Flow's own Controls has no group role, so this is the same three buttons in a labelled group. */
function GraphControls() {
  const { t } = useTranslation('chains')
  const { zoomIn, zoomOut, fitView } = useReactFlow()
  const atMin = useStore((s) => s.transform[2] <= s.minZoom)
  const atMax = useStore((s) => s.transform[2] >= s.maxZoom)
  const button = (label: string, onClick: () => void, icon: React.ReactNode, disabled = false) => (
    <ControlButton onClick={onClick} aria-label={label} title={label} disabled={disabled}>
      {icon}
    </ControlButton>
  )
  return (
    <Panel position="bottom-left" className="react-flow__controls" role="group" aria-label={t('graph.controls')}>
      {button(t('graph.zoomIn'), () => void zoomIn(motion()), <PlusIcon aria-hidden="true" className="size-3.5" />, atMax)}
      {button(t('graph.zoomOut'), () => void zoomOut(motion()), <MinusIcon aria-hidden="true" className="size-3.5" />, atMin)}
      {button(t('graph.fitView'), () => void fitView({ padding: FIT_PADDING, ...motion() }), <MaximizeIcon aria-hidden="true" className="size-3.5" />)}
    </Panel>
  )
}

function Canvas({ chain, stocksById, title, relations }: Props) {
  const { t } = useTranslation('chains')
  const { t: tr } = useTranslation('relations')
  const { resolved } = useTheme()
  const descriptionId = useId()
  const flow = useReactFlow()
  const store = useStoreApi()
  const graph = useMemo(() => buildChainGraph({ chain, stocksById, relations: relations ?? [] }), [chain, stocksById, relations])
  // The arrows only repeat the order of the headings, so they are hidden from assistive technology.
  const edges = useMemo(() => graph.edges.map((e) => ({ ...e, domAttributes: { 'aria-hidden': true as const } })), [graph])

  // Fit on mount and for every other chain, not when the same chain is redrawn for a new scope or filter.
  const latest = useRef(flow)
  useEffect(() => {
    latest.current = flow
  })
  useEffect(() => {
    void latest.current.fitView({ padding: FIT_PADDING, ...motion() })
  }, [chain.id])

  // The pane is a CSS transform, so the browser cannot scroll a focused link into view: centre it at the current zoom.
  const followFocus = (event: FocusEvent<HTMLElement>) => {
    if (!(event.target instanceof HTMLAnchorElement)) return
    const id = event.target.closest<HTMLElement>('.react-flow__node')?.dataset.id
    const node = id ? flow.getInternalNode(id) : undefined
    if (!node) return
    const { x: tx, y: ty, zoom } = flow.getViewport()
    const { width: viewW, height: viewH } = store.getState()
    const { x, y } = node.internals.positionAbsolute
    const w = node.measured.width ?? node.width ?? 0
    const h = node.measured.height ?? node.height ?? 0
    const inside = x * zoom + tx >= 0 && y * zoom + ty >= 0 && (x + w) * zoom + tx <= viewW && (y + h) * zoom + ty <= viewH
    if (!inside) void flow.setCenter(x + w / 2, y + h / 2, { zoom, ...motion() })
  }

  return (
    <section aria-label={t('graph.label', { title })} aria-describedby={descriptionId} onFocus={followFocus} className="h-full w-full">
      <p id={descriptionId} className="sr-only">
        {t('graph.description')}
        {relations && relations.length > 0 ? ` ${tr('chain.arrowsHelp')}` : ''}
      </p>
      <ReactFlow
        className="chain-graph"
        colorMode={resolved}
        nodes={graph.nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        disableKeyboardA11y
        ariaLabelConfig={ARIA_LABELS}
        onNodeClick={noop}
        deleteKeyCode={null}
        selectionKeyCode={null}
        panOnDrag
        zoomOnScroll
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        defaultMarkerColor="var(--foreground)"
      >
        <Background variant={BackgroundVariant.Dots} gap={20} />
        <GraphControls />
      </ReactFlow>
    </section>
  )
}

/** One value chain drawn as stages and arrows, read-only. The only module (with its two node components) that runs React Flow. */
export default function ChainGraph(props: Props) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  )
}
