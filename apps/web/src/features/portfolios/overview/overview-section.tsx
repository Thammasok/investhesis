import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { formatMoney } from '@/lib/number-format'
import { VALUE_SCALE } from '../portfolio-ring-model'
import type { Overview } from './overview-model'
import { ownMoney } from './overview-format'
import { CombinedHoldingsTable } from './combined-holdings-table'
import { OverviewSummary } from './overview-summary'
import { SplitCard, type SplitRow } from './split-card'

/** The overview at the top of `/portfolios` (portfolio-overview FR-001..FR-005): summary, then the two split cards. */
export function OverviewSection({ overview }: { overview: Overview }) {
  const { t } = useTranslation('portfolios')
  const titleId = useId()
  const thb = (v: bigint) => formatMoney(v, VALUE_SCALE, 'THB')
  // Nothing to split: no cash, nothing held, and no USD amount left out for want of a rate (R-4).
  const isEmpty = overview.total === 0n && !overview.usdLeftOut

  // By portfolio keeps the order of the cards (R-1).
  const byPortfolio: SplitRow[] = overview.byPortfolio.map((p) => ({
    key: p.id,
    name: p.name,
    href: `/portfolios/${p.id}`,
    value: p.total,
    share: p.share,
    cells: [thb(p.invested), thb(p.cash), thb(p.total)],
  }))
  const currencyOwn = { usStocks: 'USD', thaiStocks: 'THB', usdCash: 'USD', thbCash: 'THB' } as const
  const byCurrency: SplitRow[] = overview.byCurrency.map((c) => ({
    key: c.key,
    name: t(`overview.${c.key}`),
    value: c.value,
    share: c.share,
    cells: [ownMoney(c.own, currencyOwn[c.key]), c.value === null ? t('overview.notCounted') : thb(c.value)],
  }))

  return (
    <section aria-labelledby={titleId} className="grid gap-4">
      <h2 id={titleId} className="font-heading text-lg font-semibold">
        {t('overview.title')}
      </h2>
      <OverviewSummary overview={overview} />
      <div className="grid gap-4 lg:grid-cols-2">
        <SplitCard
          title={t('overview.byPortfolio')}
          caption={t('overview.capPortfolio')}
          headers={[t('overview.portfolio'), t('overview.invested'), t('card.cash'), t('overview.total'), t('overview.share')]}
          rows={byPortfolio}
          total={overview.total}
          emptyText={t('overview.empty')}
          isEmpty={isEmpty}
        />
        <SplitCard
          title={t('overview.byCurrency')}
          caption={t('overview.capCurrency')}
          headers={[t('overview.part'), t('overview.amount'), t('card.thb'), t('overview.share')]}
          rows={byCurrency}
          total={overview.total}
          emptyText={t('overview.empty')}
          isEmpty={isEmpty}
        />
      </div>
      {isEmpty ? null : <CombinedHoldingsTable rows={overview.holdings} />}
    </section>
  )
}
