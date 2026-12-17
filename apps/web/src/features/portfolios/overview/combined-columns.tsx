import { dataTableColumns, type DataTableColumn } from '@/components/data-table/data-table-features'
import { AverageCostCell, CostOwnCell, CostThbCell, Head, NameCell, SharesCell, TickerCell, WeightCell } from './combined-cells'
import type { CombinedRow } from './overview-model'

const col = dataTableColumns<CombinedRow>()

type Names = Record<'name' | 'market' | 'shares' | 'averageCost' | 'costOwn' | 'costThb' | 'weight', string>

/** The combined holdings columns; Ticker cannot be hidden and is pinned, Name is pinned from 640 px. Build once per language. */
export function combinedColumns(names: Names): DataTableColumn<CombinedRow>[] {
  const right = { cellClassName: 'text-right tabular-nums', headClassName: 'text-right' }
  return [
    col.display({ id: 'ticker', size: 136, enableHiding: false, header: () => <Head column="ticker" />, cell: ({ row }) => <TickerCell row={row.original} />, meta: { cellClassName: 'font-medium' } }),
    col.display({ id: 'name', size: 176, header: () => <Head column="name" />, cell: ({ row }) => <NameCell row={row.original} />, meta: { label: names.name } }),
    col.display({ id: 'market', header: () => <Head column="market" />, cell: ({ row }) => row.original.stock.market, meta: { label: names.market } }),
    col.display({ id: 'shares', header: () => <Head column="shares" />, cell: ({ row }) => <SharesCell row={row.original} />, meta: { label: names.shares, ...right } }),
    col.display({ id: 'averageCost', header: () => <Head column="averageCost" />, cell: ({ row }) => <AverageCostCell row={row.original} />, meta: { label: names.averageCost, ...right } }),
    col.display({ id: 'costOwn', header: () => <Head column="costOwn" />, cell: ({ row }) => <CostOwnCell row={row.original} />, meta: { label: names.costOwn, ...right } }),
    col.display({ id: 'costThb', header: () => <Head column="costThb" />, cell: ({ row }) => <CostThbCell row={row.original} />, meta: { label: names.costThb, ...right } }),
    col.display({ id: 'weight', header: () => <Head column="weight" />, cell: ({ row }) => <WeightCell row={row.original} />, meta: { label: names.weight, ...right } }),
  ]
}
