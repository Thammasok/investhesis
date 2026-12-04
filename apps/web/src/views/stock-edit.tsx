import { useTranslation } from 'react-i18next'
import { useLoaderData, useRouteLoaderData } from 'react-router'
import { PageHeader } from '@/components/page-header'
import { StockForm } from '@/features/stocks/components/stock-form'
import type { StockEditData } from '@/features/stocks/stocks-data'
import type { Stock } from '@/features/stocks/types'
import { STOCK_ROUTE_ID } from '@/routers/route-ids'

export function Component() {
  const { t } = useTranslation('stocks')
  const stock = useRouteLoaderData(STOCK_ROUTE_ID) as Stock
  const { chains } = useLoaderData() as StockEditData
  return (
    <section className="space-y-6">
      <PageHeader title={t('edit.title', { ticker: stock.ticker })} description={t('edit.description')} />
      <StockForm key={stock.id} mode="edit" stock={stock} chains={chains} />
    </section>
  )
}
