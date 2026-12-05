import { useTranslation } from 'react-i18next'
import { useLoaderData, useRouteLoaderData } from 'react-router'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { StockForm } from '@/features/stocks/components/stock-form'
import type { StockEditData } from '@/features/stocks/stocks-data'
import type { Stock } from '@/features/stocks/types'
import { useRouteDialogClose } from '@/hooks/use-route-dialog-close'
import { STOCK_ROUTE_ID } from '@/routers/route-ids'

/** `/stocks/:id/edit`: the Edit stock form (with its Value chains card) as a dialog over the stock page. */
export function Component() {
  const { t } = useTranslation('stocks')
  const stock = useRouteLoaderData(STOCK_ROUTE_ID) as Stock
  const { chains } = useLoaderData() as StockEditData
  const close = useRouteDialogClose(`/stocks/${encodeURIComponent(stock.id)}`)
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : close())}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-4 overflow-hidden sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{t('edit.title', { ticker: stock.ticker })}</DialogTitle>
          <DialogDescription>{t('edit.description')}</DialogDescription>
        </DialogHeader>
        <div className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4">
          <StockForm key={stock.id} mode="edit" stock={stock} chains={chains} inDialog onCancel={close} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
