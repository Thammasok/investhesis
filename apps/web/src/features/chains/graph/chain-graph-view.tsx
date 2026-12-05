import type { Chain, Relation } from '@investhesis/domain'
import { TriangleAlertIcon } from 'lucide-react'
import { Component, lazy, Suspense, useId, type ReactNode, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import type { Stock } from '@/features/stocks/types'
import { leftOutText } from '../chains-model'
import { ChainHeader } from '../components/chain-header'
import { ChainList } from './chain-list'
import { ChainRelationsList } from './chain-relations-list'
import { loadChainGraph } from './load-graph'

// The canvas is its own chunk: this is the only import of it, so React Flow never loads for Lanes or on a phone (NFR-102).
let LazyGraph = lazy(loadChainGraph)
/** A failed `lazy` keeps its rejection for good, so Try again swaps in a fresh one that calls `import()` again. */
const reloadGraph = () => {
  LazyGraph = lazy(loadChainGraph)
}

/** Reads the current `LazyGraph` when it mounts, so the remount after Try again picks up the fresh one. */
function Canvas(props: { chain: Chain; stocksById: ReadonlyMap<string, Stock>; title: string; relations?: readonly Relation[] | undefined }) {
  const Graph = LazyGraph
  return <Graph {...props} />
}

const CANVAS_BOX = 'relative h-[min(70vh,720px)] min-h-[420px] overflow-hidden rounded-lg border bg-muted/30'

/** Catches a failed chunk (or a render fault in the canvas) so it never reaches the route's error page. */
class GraphBoundary extends Component<{ fallback: (reset: () => void) => ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  reset = () => this.setState({ failed: false })
  render() {
    return this.state.failed ? this.props.fallback(this.reset) : this.props.children
  }
}

type Props = {
  chains: readonly Chain[]
  chain: Chain
  params: URLSearchParams
  stocksById: ReadonlyMap<string, Stock>
  stocksHref: string
  menu?: ReactNode
  addSlot?: ReactNode
  headingRef: Ref<HTMLHeadingElement>
  onShowLanes: () => void
  /** With Show relations on: what `chainRelations` found for this chain; `null` keeps the page as it was. */
  relations?: { drawn: readonly Relation[]; leaveChain: number } | null
}

/** The Graph view's body: the chain list beside the selected chain's card (FR-102, FR-110). */
export function ChainGraphView({ chains, chain, params, stocksById, stocksHref, menu, addSlot, headingRef, onShowLanes, relations = null }: Props) {
  const { t } = useTranslation('chains')
  const headingId = useId()
  const leftOut = leftOutText(chain.leftOut)
  return (
    <div className="grid gap-4 md:grid-cols-[13rem_minmax(0,1fr)] lg:grid-cols-[15rem_minmax(0,1fr)]">
      <ChainList chains={chains} selectedId={chain.id} params={params} />
      <Card role="region" aria-labelledby={headingId} className="min-w-0">
        <ChainHeader chain={chain} headingId={headingId} headingRef={headingRef} stocksHref={stocksHref} menu={menu} addSlot={addSlot} />
        <CardContent className="space-y-3">
          <div className={CANVAS_BOX}>
            <GraphBoundary
              fallback={(reset) => (
                <div className="p-4">
                  <Alert>
                    <TriangleAlertIcon aria-hidden="true" className="text-destructive" />
                    <div className="space-y-2">
                      <p className="text-foreground">{t('graph.loadFailed')}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            reloadGraph()
                            reset()
                          }}
                        >
                          {t('graph.tryAgain')}
                        </Button>
                        <Button type="button" variant="link" size="sm" onClick={onShowLanes}>
                          {t('graph.showLanes')}
                        </Button>
                      </div>
                    </div>
                  </Alert>
                </div>
              )}
            >
              <Suspense fallback={<Skeleton role="status" aria-label={t('graph.loading')} className="h-full w-full rounded-lg" />}>
                <Canvas chain={chain} stocksById={stocksById} title={chain.title} relations={relations?.drawn} />
              </Suspense>
            </GraphBoundary>
          </div>
          {relations ? <ChainRelationsList drawn={relations.drawn} leaveChain={relations.leaveChain} stocksById={stocksById} /> : null}
          {leftOut ? <p className="text-sm text-muted-foreground">{leftOut}</p> : null}
        </CardContent>
      </Card>
    </div>
  )
}
