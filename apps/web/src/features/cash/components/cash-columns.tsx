import { dataTableColumns, type DataTableColumn } from '@/components/data-table/data-table-features'
import type { CashLogRow } from '../cash-types'
import { ActionsHead, BalanceCell, DateCell, DetailsCell, EffectCell, Head, KindCell, RowMenu } from './cash-cells'

const col = dataTableColumns<CashLogRow>()
type Names = Record<'kind' | 'details' | 'thb' | 'usd' | 'balanceThb' | 'balanceUsd', string>

/**
 * The cash columns in display order. Date (pinned, and Kind from 640 px) and the row menu cannot be hidden; the two balance columns start hidden
 * below 1024 px (the tab asks for that through `hiddenByDefault`). No column sorts: the log is always newest first.
 */
export function cashColumns(names: Names): DataTableColumn<CashLogRow>[] {
  const right = { cellClassName: 'text-right tabular-nums', headClassName: 'text-right' }
  return [
    col.display({ id: 'date', size: 144, enableHiding: false, header: () => <Head column="date" />, cell: ({ row }) => <DateCell row={row.original} />, meta: { cellClassName: 'whitespace-nowrap' } }),
    col.display({ id: 'kind', header: () => <Head column="kind" />, cell: ({ row }) => <KindCell row={row.original} />, meta: { label: names.kind } }),
    col.display({ id: 'details', header: () => <Head column="details" />, cell: ({ row }) => <DetailsCell row={row.original} />, meta: { label: names.details, cellClassName: 'max-w-64 whitespace-pre-wrap wrap-anywhere' } }),
    col.display({ id: 'thb', header: () => <Head column="thb" />, cell: ({ row }) => <EffectCell value={row.original.thb} />, meta: { label: names.thb, ...right } }),
    col.display({ id: 'usd', header: () => <Head column="usd" />, cell: ({ row }) => <EffectCell value={row.original.usd} />, meta: { label: names.usd, ...right } }),
    col.display({ id: 'balanceThb', header: () => <Head column="balanceThb" />, cell: ({ row }) => <BalanceCell value={row.original.balanceThb} />, meta: { label: names.balanceThb, ...right } }),
    col.display({ id: 'balanceUsd', header: () => <Head column="balanceUsd" />, cell: ({ row }) => <BalanceCell value={row.original.balanceUsd} />, meta: { label: names.balanceUsd, ...right } }),
    col.display({
      id: 'actions',
      enableHiding: false,
      header: () => <ActionsHead />,
      cell: ({ row }) => (row.original.source === 'cash' ? <RowMenu row={row.original} /> : null),
      meta: { stopRowClick: true },
    }),
  ]
}
