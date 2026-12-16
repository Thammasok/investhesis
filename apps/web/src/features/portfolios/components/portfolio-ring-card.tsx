import { ChevronRightIcon, InfoIcon } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { formatMoney } from '@/lib/number-format'
import type { HoldingRow } from '../portfolios-model'
import { ringSlices, VALUE_SCALE, type RingSlice } from '../portfolio-ring-model'
import type { RingDatum } from './ring/portfolio-ring'
import { RingView } from './ring/ring-view'
import { swatch } from './ring/swatch'

const ROW = 'flex items-center gap-2 rounded-md px-2 py-1.5 outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[active=true]:bg-muted'
const stockHref = (id: string) => `/stocks/${id}?tab=transactions#position`

/** The Weights card of the portfolio page: the ring, its legend, Other, and the notes (portfolios v1.2 FR-002..FR-008). */
export function PortfolioRingCard({ rows }: { rows: readonly HoldingRow[] }) {
  const { t } = useTranslation('portfolios')
  const titleId = useId()
  const summaryId = useId()
  const otherId = useId()
  const reducedMotion = useReducedMotion()
  const model = useMemo(() => ringSlices(rows), [rows])
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const [otherOpen, setOtherOpen] = useState(false)

  const { slices, leftOut, total } = model
  const cost = (value: bigint) => formatMoney(value, VALUE_SCALE, 'THB')
  const active = slices.find((s) => s.key === activeKey) ?? null
  const label = (s: RingSlice) => (s.ticker ?? t('ring.otherShort'))
  const data: RingDatum[] = useMemo(
    () =>
      slices.map((s) => ({
        key: s.key,
        angle: Number(s.value),
        fill: swatch(s),
        title: s.ticker === null ? t('ring.other', { count: s.members.length }) : `${s.ticker} · ${s.name ?? ''}`,
        weight: s.weight,
        cost: formatMoney(s.value, VALUE_SCALE, 'THB'),
      })),
    [slices, t],
  )
  const largest = slices.reduce<RingSlice | null>((best, s) => (best === null || (s.stockId !== null && s.value > best.value) ? s : best), null)
  const activeProps = (key: string) => ({
    'data-active': activeKey === key,
    onMouseEnter: () => setActiveKey(key),
    onMouseLeave: () => setActiveKey(null),
    onFocus: () => setActiveKey(key),
    onBlur: () => setActiveKey(null),
  })

  const body = (() => {
    if (rows.length === 0) {
      return (
        <div className="space-y-1 py-8 text-center text-sm text-muted-foreground">
          <p className="font-medium text-foreground">{t('ring.nothingHeld')}</p>
        </div>
      )
    }
    if (slices.length === 0) {
      return (
        <p role="note" className="flex items-start gap-2 py-8 text-sm text-muted-foreground">
          <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {t('ring.noWeights', { tickers: leftOut.map((s) => s.ticker).join(', ') })}
        </p>
      )
    }
    return (
      <>
        {/* portfolios v1.4: ring on the left, the list on the right once the card is 36rem wide (a container query on the
            card content, owner decision 2026-12-11: the open sidebar at 768 px left the list 192 px); stacked below. */}
        <div className="flex w-full flex-col items-center gap-6 @xl:flex-row @xl:items-start">
          <figure aria-labelledby={titleId} aria-describedby={summaryId} className="relative size-56 shrink-0 lg:size-64">
            <p id={summaryId} className="sr-only">
              {t('ring.summary', { count: slices.reduce((n, s) => n + (s.stockId === null ? s.members.length : 1), 0), ticker: largest?.ticker ?? '', weight: largest?.weight ?? '' })}
            </p>
            <RingView data={data} activeKey={activeKey} onActiveChange={setActiveKey} reducedMotion={reducedMotion} />
            <div className="pointer-events-none absolute inset-0 grid place-content-center text-center" data-testid="ring-centre">
              {active ? (
                <>
                  <span className="font-heading text-lg font-semibold">{label(active)}</span>
                  <span className="text-sm tabular-nums">{active.weight} %</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{cost(active.value)}</span>
                </>
              ) : (
                <>
                  <span className="font-heading text-lg font-semibold tabular-nums">{cost(total)}</span>
                  <span className="text-xs text-muted-foreground">{t('ring.centreStocks', { count: model.heldCount })}</span>
                </>
              )}
            </div>
            <p className="sr-only" aria-live="polite" data-testid="ring-live">
              {active ? t('ring.announce', { ticker: label(active), weight: active.weight, cost: cost(active.value) }) : ''}
            </p>
          </figure>
          <ol className="w-full min-w-0 flex-1 space-y-0.5 text-sm">
            {slices.map((s) =>
              s.stockId === null ? (
                <li key={s.key}>
                  <Collapsible open={otherOpen} onOpenChange={setOtherOpen}>
                    <CollapsibleTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-controls={otherId}
                        className="h-auto w-full justify-start gap-2 px-2 py-1.5 font-normal data-[active=true]:bg-muted"
                        {...activeProps(s.key)}
                      >
                        <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 transition-transform data-[state=open]:rotate-90 motion-reduce:transition-none" data-state={otherOpen ? 'open' : 'closed'} />
                        <span aria-hidden="true" className="size-3 shrink-0 rounded-sm bg-muted-foreground" />
                        <span className="font-medium">{t('ring.other', { count: s.members.length })}</span>{' '}
                        <span className="ms-auto whitespace-nowrap tabular-nums">{s.weight} %</span>
                      </Button>
                    </CollapsibleTrigger>
                    <CollapsibleContent id={otherId}>
                      <ul aria-label={t('ring.otherMembers')} className="ms-7 space-y-0.5 text-sm">
                        {s.members.map((m) => (
                          <li key={m.stock.id}>
                            <Link to={stockHref(m.stock.id)} className={ROW}>
                              <span className="font-medium">{m.stock.ticker}</span>{' '}
                              <span className="min-w-0 truncate text-muted-foreground">{m.stock.name}</span>{' '}
                              <span className="ms-auto whitespace-nowrap tabular-nums">{m.weight} %</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </CollapsibleContent>
                  </Collapsible>
                </li>
              ) : (
                <li key={s.key}>
                  <Link to={stockHref(s.stockId)} className={ROW} {...activeProps(s.key)}>
                    <span aria-hidden="true" className="size-3 shrink-0 rounded-sm" style={{ background: swatch(s) }} />
                    <span className="font-medium">{s.ticker}</span>{' '}
                    <span className="min-w-0 truncate text-muted-foreground">{s.name}</span>{' '}
                    <span className="ms-auto whitespace-nowrap tabular-nums">{s.weight} %</span>
                  </Link>
                </li>
              ),
            )}
          </ol>
        </div>
        {leftOut.length > 0 ? (
          <p role="note" className="flex items-start gap-2 text-sm text-muted-foreground">
            <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {t('ring.leftOut', { tickers: leftOut.map((x) => x.ticker).join(', ') })}
          </p>
        ) : null}
      </>
    )
  })()

  return (
    <Card aria-labelledby={titleId} className="min-w-0">
      <CardHeader>
        <CardTitle>
          <h2 id={titleId} tabIndex={-1}>
            {t('ring.title')}
          </h2>
        </CardTitle>
        <CardDescription>{t('ring.description')}</CardDescription>
      </CardHeader>
      <CardContent className="@container flex flex-col gap-4">{body}</CardContent>
    </Card>
  )
}
