import { dataTableColumns, type DataTableColumn } from '@/components/data-table/data-table-features'
import type { PreviewRow } from '../types'
import { Details, HeadText, StatusBadge, TickerCell } from './preview-cells'

const col = dataTableColumns<PreviewRow>()
const md = 'hidden md:table-cell'

/** Row and Ticker pinned (data-tables D-4); market, name and details keep their `md` breakpoint (P-5). */
export const previewColumns: DataTableColumn<PreviewRow>[] = [
  col.display({ id: 'row', size: 56, enableHiding: false, header: () => <HeadText column="row" />, cell: ({ row }) => row.original.rowNumber, meta: { cellClassName: 'text-right tabular-nums', headClassName: 'text-right' } }),
  col.display({ id: 'ticker', size: 176, enableHiding: false, header: () => <HeadText column="ticker" />, cell: ({ row }) => <TickerCell row={row.original} />, meta: { cellClassName: 'font-medium whitespace-normal' } }),
  col.display({ id: 'market', header: () => <HeadText column="market" />, cell: ({ row }) => row.original.market, meta: { cellClassName: md, headClassName: md } }),
  col.display({ id: 'name', header: () => <HeadText column="name" />, cell: ({ row }) => row.original.name, meta: { cellClassName: `${md} max-w-64 whitespace-normal break-words`, headClassName: md } }),
  col.display({ id: 'status', header: () => <HeadText column="status" />, cell: ({ row }) => <StatusBadge status={row.original.status} /> }),
  col.display({ id: 'details', header: () => <HeadText column="details" />, cell: ({ row }) => <Details row={row.original} />, meta: { cellClassName: `${md} max-w-80 whitespace-normal`, headClassName: md } }),
]
