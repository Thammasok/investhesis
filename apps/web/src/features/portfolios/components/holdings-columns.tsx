import { dataTableColumns, type DataTableColumn } from '@/components/data-table/data-table-features'
import type { HoldingRow } from '../portfolios-model'
import { AverageCostCell, CostBasisCell, Head, NameCell, SharesCell, TickerCell, WeightCell } from './holdings-cells'

const col = dataTableColumns<HoldingRow>()

type Names = Record<'name' | 'market' | 'shares' | 'averageCost' | 'costBasis' | 'weight', string>

/** The holdings columns in display order; Ticker cannot be hidden, Name is pinned from 640 px. Build once per language. */
export function holdingsColumns(names: Names): DataTableColumn<HoldingRow>[] {
  const right = { cellClassName: 'text-right tabular-nums', headClassName: 'text-right' }
  return [
    col.display({ id: 'ticker', size: 104, enableHiding: false, header: () => <Head column="ticker" />, cell: ({ row }) => <TickerCell row={row.original} />, meta: { cellClassName: 'font-medium' } }),
    col.display({ id: 'name', size: 176, header: () => <Head column="name" />, cell: ({ row }) => <NameCell row={row.original} />, meta: { label: names.name } }),
    col.display({ id: 'market', header: () => <Head column="market" />, cell: ({ row }) => row.original.stock.market, meta: { label: names.market } }),
    col.display({ id: 'shares', header: () => <Head column="shares" />, cell: ({ row }) => <SharesCell row={row.original} />, meta: { label: names.shares, ...right } }),
    col.display({ id: 'averageCost', header: () => <Head column="averageCost" />, cell: ({ row }) => <AverageCostCell row={row.original} />, meta: { label: names.averageCost, ...right } }),
    col.display({ id: 'costBasis', header: () => <Head column="costBasis" />, cell: ({ row }) => <CostBasisCell row={row.original} />, meta: { label: names.costBasis, ...right } }),
    col.display({ id: 'weight', header: () => <Head column="weight" />, cell: ({ row }) => <WeightCell row={row.original} />, meta: { label: names.weight, ...right } }),
  ]
}
