import type { Transaction } from '@investhesis/domain'
import { dataTableColumns, type DataTableColumn } from '@/components/data-table/data-table-features'
import { ActionsHead, DateCell, FeeCell, Head, NoteCell, PlainHead, PortfolioCell, PriceCell, RowMenu, SharesCell, TypeCell, ValueCell } from './transaction-cells'

const col = dataTableColumns<Transaction>()
type Names = Record<'type' | 'portfolio' | 'shares' | 'price' | 'fee' | 'value' | 'note', string>

/**
 * The trade columns in display order: Date (pinned) and the row menu cannot be hidden; Portfolio exists only for a
 * stock traded in 2+ portfolios. Build once per language and `showPortfolio`.
 */
export function transactionColumns({ names, showPortfolio }: { names: Names; showPortfolio: boolean }): DataTableColumn<Transaction>[] {
  const right = { cellClassName: 'text-right tabular-nums', headClassName: 'text-right' }
  return [
    col.display({ id: 'date', size: 176, enableHiding: false, header: () => <Head column="date" />, cell: ({ row }) => <DateCell entry={row.original} />, meta: { cellClassName: 'whitespace-nowrap' } }),
    col.display({ id: 'type', header: () => <Head column="type" />, cell: ({ row }) => <TypeCell entry={row.original} />, meta: { label: names.type } }),
    ...(showPortfolio
      ? [col.display({ id: 'portfolio', header: () => <PlainHead column="portfolio" />, cell: ({ row }) => <PortfolioCell entry={row.original} />, meta: { label: names.portfolio, cellClassName: 'max-w-40 whitespace-nowrap wrap-anywhere' } })]
      : []),
    col.display({ id: 'shares', header: () => <Head column="shares" />, cell: ({ row }) => <SharesCell entry={row.original} />, meta: { label: names.shares, ...right } }),
    col.display({ id: 'price', header: () => <Head column="price" />, cell: ({ row }) => <PriceCell entry={row.original} />, meta: { label: names.price, ...right } }),
    col.display({ id: 'fee', header: () => <PlainHead column="fee" />, cell: ({ row }) => <FeeCell entry={row.original} />, meta: { label: names.fee, ...right } }),
    col.display({ id: 'value', header: () => <Head column="value" />, cell: ({ row }) => <ValueCell entry={row.original} />, meta: { label: names.value, ...right } }),
    col.display({ id: 'note', header: () => <PlainHead column="note" />, cell: ({ row }) => <NoteCell entry={row.original} />, meta: { label: names.note, cellClassName: 'max-w-64 whitespace-pre-wrap wrap-anywhere' } }),
    col.display({ id: 'actions', enableHiding: false, header: () => <ActionsHead />, cell: ({ row }) => <RowMenu entry={row.original} />, meta: { stopRowClick: true } }),
  ]
}
