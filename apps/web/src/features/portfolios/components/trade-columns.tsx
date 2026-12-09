import { dataTableColumns, type DataTableColumn } from '@/components/data-table/data-table-features'
import type { PortfolioTrade } from '../portfolios-data'
import { DateCell, FeeCell, Head, NameCell, NoteCell, PlainHead, PriceCell, SharesCell, StockCell, TypeCell, ValueCell } from './trade-cells'

const col = dataTableColumns<PortfolioTrade>()
type Names = Record<'name' | 'type' | 'shares' | 'price' | 'fee' | 'value' | 'note', string>

/**
 * The trade columns in display order: Date (pinned) and Stock (pinned from `sm`) cannot be hidden. Build once per
 * language, so the cells keep their identity across sorts (the table remounts a changed `cell`).
 */
export function tradeColumns({ names }: { names: Names }): DataTableColumn<PortfolioTrade>[] {
  const right = { cellClassName: 'text-right tabular-nums', headClassName: 'text-right' }
  return [
    col.display({ id: 'date', size: 176, enableHiding: false, header: () => <Head column="date" />, cell: ({ row }) => <DateCell entry={row.original} />, meta: { cellClassName: 'whitespace-nowrap' } }),
    col.display({ id: 'stock', size: 104, enableHiding: false, header: () => <Head column="stock" />, cell: ({ row }) => <StockCell entry={row.original} /> }),
    col.display({ id: 'name', header: () => <PlainHead column="name" />, cell: ({ row }) => <NameCell entry={row.original} />, meta: { label: names.name } }),
    col.display({ id: 'type', header: () => <Head column="type" />, cell: ({ row }) => <TypeCell entry={row.original} />, meta: { label: names.type } }),
    col.display({ id: 'shares', header: () => <Head column="shares" />, cell: ({ row }) => <SharesCell entry={row.original} />, meta: { label: names.shares, ...right } }),
    col.display({ id: 'price', header: () => <Head column="price" />, cell: ({ row }) => <PriceCell entry={row.original} />, meta: { label: names.price, ...right } }),
    col.display({ id: 'fee', header: () => <PlainHead column="fee" />, cell: ({ row }) => <FeeCell entry={row.original} />, meta: { label: names.fee, ...right } }),
    col.display({ id: 'value', header: () => <Head column="value" />, cell: ({ row }) => <ValueCell entry={row.original} />, meta: { label: names.value, ...right } }),
    col.display({ id: 'note', header: () => <PlainHead column="note" />, cell: ({ row }) => <NoteCell entry={row.original} />, meta: { label: names.note, cellClassName: 'max-w-64' } }),
  ]
}
