import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { PageSize } from '@/components/data-table/data-table-store'
import { useDataTable } from '@/components/data-table/use-data-table'
import { useMinWidth } from '@/hooks/use-min-width'
import type { CashLogRow } from '../cash-types'
import { cashColumns } from './cash-columns'

const PIN = { always: ['date'], fromSm: ['kind'] } as const
const BALANCES = ['balanceThb', 'balanceUsd'] as const
const LG_WIDTH = 1024

/** The cash table instance. The tab builds it, so the Columns button beside the actions can drive it. */
export function useCashDataTable({ rows, pagination }: { rows: readonly CashLogRow[]; pagination: { pageIndex: number; pageSize: PageSize } }) {
  const { t, i18n } = useTranslation('cash')
  const wide = useMinWidth(LG_WIDTH)
  const columns = useMemo(
    () =>
      cashColumns({
        kind: t('columns.kind'),
        details: t('columns.details'),
        thb: t('columns.thb'),
        usd: t('columns.usd'),
        balanceThb: t('columns.balanceThb'),
        balanceUsd: t('columns.balanceUsd'),
      }),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the names follow the language; `t` changes with it
    [i18n.language],
  )
  return useDataTable({ data: rows, columns, getRowId: (row) => row.id, pin: PIN, tableId: 'cash', ...(wide ? {} : { hiddenByDefault: BALANCES }), pagination })
}
