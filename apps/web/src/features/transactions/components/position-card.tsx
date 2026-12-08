import { InfoIcon, Loader2Icon, PlusIcon, TriangleAlertIcon } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useFetcher, useLocation, useRevalidator } from 'react-router'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { isLanguage } from '@/i18n/i18n'
import { formatDay } from '@/lib/format-date'
import { formatExactMoney, formatPlainMoney, formatShares, formatUnitMoney } from '@/lib/number-format'
import type { HeldMarkResult } from '@/features/stocks/stocks-data'
import { useTransactions } from '../transactions-context'
import type { PortfolioChoice, TransactionLog } from '../types'

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-medium tabular-nums wrap-anywhere">{value}</dd>
    </>
  )
}

/** The Position card: figures from the API's position (the domain's `positionOf`), never worked out here. */
export function PositionCard({ className }: { className?: string }) {
  const { t, i18n } = useTranslation(['shares', 'common'])
  const lng = isLanguage(i18n.language) ? i18n.language : 'en'
  const { state, stock, portfolios, onAdd } = useTransactions()
  const titleId = useId()
  const heldFetcher = useFetcher<HeldMarkResult>()
  const revalidator = useRevalidator()
  const handled = useRef<unknown>(null)
  const busy = heldFetcher.state !== 'idle'

  useEffect(() => {
    const result = heldFetcher.data
    if (!result || handled.current === result) return
    handled.current = result
    if (!result.ok) toast.error(result.message)
    else toast.success(t(result.intent === 'set-held-unknown' ? 'shares:position.marked' : 'shares:position.cleared', { ticker: stock.ticker }))
  }, [heldFetcher.data, stock.ticker, t])

  const submit = (intent: 'set-held-unknown' | 'clear-held-unknown') => {
    if (busy) return
    void heldFetcher.submit({ intent, ticker: stock.ticker }, { method: 'post' })
  }
  const loaded = state.status === 'ready'
  const log = state.log
  const full = (log?.transactions.length ?? 0) >= 1000
  const addDisabled = !loaded || full
  // `/stocks/:id#position` (the Edit stock link) lands here: only the copy that is shown can take focus.
  const { hash } = useLocation()
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const el = headingRef.current
    if (hash === '#position' && el && el.getClientRects().length > 0) el.focus()
  }, [hash])

  return (
    <Card aria-labelledby={titleId} className={className}>
      <CardHeader>
        <CardTitle>
          <h2 ref={headingRef} id={titleId} className="scroll-mt-20" tabIndex={-1}>
            {t('shares:position.title')}
          </h2>
        </CardTitle>
        <CardAction>
          <Button type="button" variant="outline" size="sm" aria-disabled={addDisabled} onClick={(e) => !addDisabled && onAdd(e.currentTarget)}>
            <PlusIcon aria-hidden="true" />
            {t('shares:position.addTrade')}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {state.status === 'loading' ? (
          <div aria-busy="true" className="space-y-2">
            <span className="sr-only">{t('shares:position.loading')}</span>
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-4 w-full motion-reduce:animate-none" />
            ))}
          </div>
        ) : state.status === 'error' ? (
          <Alert>
            <TriangleAlertIcon aria-hidden="true" />
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>{t('shares:position.loadFailed')}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-disabled={revalidator.state !== 'idle'}
                onClick={() => revalidator.state === 'idle' && void revalidator.revalidate()}
              >
                {revalidator.state !== 'idle' ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                {t('common:retry')}
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <Body log={state.log} portfolios={portfolios} currency={stock.currency} lng={lng} busy={busy} onAddBuy={addDisabled ? undefined : onAdd} onSubmit={submit} />
        )}
      </CardContent>
    </Card>
  )
}

/** Per-portfolio positions, only for a stock traded in 2+ portfolios; sold-out portfolios stay, marked. */
function Breakdown({ log, portfolios, currency }: { log: TransactionLog; portfolios: readonly PortfolioChoice[]; currency: 'USD' | 'THB' }) {
  const { t } = useTranslation('shares')
  const rows = log.positions ?? []
  if (rows.length < 2) return null
  return (
    <div className="mt-3 space-y-2 border-t pt-3 text-sm">
      <h3 className="font-medium">{t('position.byPortfolio')}</h3>
      <ul className="space-y-1">
        {rows.map(({ portfolioId, position: q }) => {
          const name = portfolios.find((p) => p.id === portfolioId)?.name ?? '—'
          return (
            <li key={portfolioId} className="flex flex-wrap items-baseline justify-between gap-x-3">
              <Link to={`/portfolios/${encodeURIComponent(portfolioId)}`} className="underline-offset-4 hover:underline wrap-anywhere">
                {name}
              </Link>
              {q.soldOut || q.shares === '0.0000' ? (
                <span className="text-muted-foreground">{t('position.soldOutRow')}</span>
              ) : (
                <span className="text-right tabular-nums wrap-anywhere">
                  {formatShares(q.shares)} · {formatExactMoney(q.averageCost, q.currency ?? currency)} · {formatUnitMoney(q.costBasis, q.currency ?? currency)}
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Body({
  log,
  portfolios,
  currency,
  lng,
  busy,
  onAddBuy,
  onSubmit,
}: {
  log: TransactionLog
  portfolios: readonly PortfolioChoice[]
  currency: 'USD' | 'THB'
  lng: 'en' | 'th'
  busy: boolean
  onAddBuy: ((opener?: HTMLElement) => void) | undefined
  onSubmit: (intent: 'set-held-unknown' | 'clear-held-unknown') => void
}) {
  const { t } = useTranslation('shares')
  const p = log.position
  const cur = p.currency ?? currency
  const lowHigh = (
    <>
      <Figure label={t('position.lowestBuy')} value={formatPlainMoney(p.minBuyPrice, cur) ?? '—'} />
      <Figure label={t('position.highestBuy')} value={formatPlainMoney(p.maxBuyPrice, cur) ?? '—'} />
    </>
  )
  if (p.count === 0) {
    return (
      <div className="space-y-3">
        <p>{log.heldUnknown ? t('position.heldUnknown') : t('position.notHeld')}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" aria-disabled={!onAddBuy} onClick={(e) => onAddBuy?.(e.currentTarget)}>
            <PlusIcon aria-hidden="true" />
            {t('position.addBuy')}
          </Button>
          <Button type="button" variant="ghost" size="sm" aria-disabled={busy} onClick={() => onSubmit(log.heldUnknown ? 'clear-held-unknown' : 'set-held-unknown')}>
            {busy ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
            {log.heldUnknown ? t('position.clearHeld') : t('position.markHeld')}
          </Button>
        </div>
      </div>
    )
  }
  if (p.soldOut) {
    return (
      <div className="space-y-3">
        <Alert>
          <InfoIcon aria-hidden="true" />
          <AlertDescription>{t('position.soldOut', { count: p.count, date: formatDay(p.lastDate ?? '', lng) })}</AlertDescription>
        </Alert>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">{lowHigh}</dl>
        <Breakdown log={log} portfolios={portfolios} currency={cur} />
      </div>
    )
  }
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
        <Figure label={t('position.shares')} value={formatShares(p.shares) ?? '—'} />
        <Figure label={t('position.averageCost')} value={formatExactMoney(p.averageCost, cur) ?? '—'} />
        <Figure label={t('position.costBasis')} value={formatUnitMoney(p.costBasis, cur) ?? '—'} />
        {lowHigh}
      </dl>
      <p className="text-muted-foreground">{t('position.summary', { count: p.count, date: formatDay(p.firstDate ?? '', lng) })}</p>
      <p className="text-xs text-muted-foreground">{t('position.feesIncluded')}</p>
      <Breakdown log={log} portfolios={portfolios} currency={cur} />
    </div>
  )
}
