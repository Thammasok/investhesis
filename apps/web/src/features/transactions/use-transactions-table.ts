import type { Transaction } from '@investhesis/domain'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { PageSize } from '@/components/data-table/data-table-store'
import { useDataTable } from '@/components/data-table/use-data-table'
import { transactionColumns } from './components/transaction-columns'

const PIN = { always: ['date'] } as const

/** The trade table instance. The section builds it, so the Columns button in the card actions can drive it. */
export function useTransactionsTable({ rows, showPortfolio, pagination }: { rows: readonly Transaction[]; showPortfolio: boolean; pagination: { pageIndex: number; pageSize: PageSize } }) {
  const { t, i18n } = useTranslation('shares')
  const columns = useMemo(
    () =>
      transactionColumns({
        names: {
          type: t('columns.type'),
          portfolio: t('columns.portfolio'),
          shares: t('columns.shares'),
          price: t('columns.price'),
          fee: t('columns.fee'),
          value: t('columns.value'),
          note: t('columns.note'),
        },
        showPortfolio,
      }),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the names follow the language; `t` changes with it
    [i18n.language, showPortfolio],
  )
  return useDataTable({ data: rows, columns, getRowId: (e) => e.id, pin: PIN, tableId: 'transactions', pagination })
}
