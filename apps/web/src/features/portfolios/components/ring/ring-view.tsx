import { TriangleAlertIcon } from 'lucide-react'
import { Component, lazy, Suspense, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { loadRing } from './load-ring'
import type { RingDatum } from './portfolio-ring'

// The ring is its own chunk and this is the only place that loads it (portfolios v1.2 ADR-004, NFR-002).
let LazyRing = lazy(loadRing)
/** A failed `lazy` keeps its rejection for good, so Try again swaps in a fresh one that calls `import()` again. */
const reloadRing = () => {
  LazyRing = lazy(loadRing)
}

type RingProps = { data: readonly RingDatum[]; activeKey: string | null; onActiveChange: (key: string | null) => void; reducedMotion: boolean }

/** Reads the current `LazyRing` when it mounts, so the remount after Try again picks up the fresh one. */
function Ring(props: RingProps) {
  const Drawn = LazyRing
  return <Drawn {...props} />
}

/** Catches a failed chunk so it never reaches the route's error page; the legend stays on screen. */
class RingBoundary extends Component<{ fallback: (reset: () => void) => ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  reset = () => this.setState({ failed: false })
  render() {
    return this.state.failed ? this.props.fallback(this.reset) : this.props.children
  }
}

/** The lazy ring with its loading skeleton and its failed-chunk alert with Try again; fills a positioned box (Weights card, overview cards). */
export function RingView(props: RingProps) {
  const { t } = useTranslation('portfolios')
  return (
    <RingBoundary
      fallback={(reset) => (
        <Alert className="absolute inset-0 overflow-auto">
          <TriangleAlertIcon aria-hidden="true" className="text-destructive" />
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-foreground">{t('ring.loadFailed')}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                reloadRing()
                reset()
              }}
            >
              {t('ring.retry')}
            </Button>
          </div>
        </Alert>
      )}
    >
      <Suspense
        fallback={
          <div aria-busy="true" role="status" aria-label={t('ring.loading')} className="size-full">
            <Skeleton aria-hidden="true" className="size-full rounded-full motion-reduce:animate-none" />
          </div>
        }
      >
        <Ring {...props} />
      </Suspense>
    </RingBoundary>
  )
}
