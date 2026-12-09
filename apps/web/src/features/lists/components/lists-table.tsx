import { ArrowUpIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { DataTable } from '@/components/data-table/data-table'
import { dataTableColumns, type DataTableColumn } from '@/components/data-table/data-table-features'
import { useDataTable } from '@/components/data-table/use-data-table'
import type { ListSummary } from '@/features/stocks/types'
import { ListRowActions } from './list-row-actions'

const col = dataTableColumns<ListSummary>()
const PIN = { always: ['name'] } as const

function NameHead() {
  const { t } = useTranslation('lists')
  return (
    <span className="inline-flex items-center gap-1">
      {t('table.name')}
      <ArrowUpIcon className="size-3.5" aria-hidden="true" />
    </span>
  )
}
const StocksHead = () => <>{useTranslation('lists').t('table.stocks')}</>
function ActionsHead() {
  return <span className="sr-only">{useTranslation('lists').t('table.actions')}</span>
}

/** Name pinned (data-tables D-4); no Columns menu and no pages: a user has few lists (P-5). */
const columns: DataTableColumn<ListSummary>[] = [
  col.display({
    id: 'name',
    size: 224,
    enableHiding: false,
    header: () => <NameHead />,
    cell: ({ row }) => (
      <Link to={`/lists/${row.original.id}`} className="underline-offset-4 hover:underline focus-visible:underline">
        {row.original.name}
      </Link>
    ),
    meta: { cellClassName: 'font-medium whitespace-normal break-words' },
  }),
  col.display({ id: 'stocks', header: () => <StocksHead />, cell: ({ row }) => row.original.stockCount, meta: { cellClassName: 'text-right tabular-nums', headClassName: 'text-right' } }),
  col.display({ id: 'actions', size: 48, enableHiding: false, header: () => <ActionsHead />, cell: ({ row }) => <ListRowActions list={row.original} />, meta: { cellClassName: 'text-right', headClassName: 'w-12', stopRowClick: true } }),
]

/** The user's lists by name, each with its stock count and a row menu. */
export function ListsTable({ lists }: { lists: readonly ListSummary[] }) {
  const { t } = useTranslation('lists')
  // A user has few lists: sort on every render, so the rows always follow the list the page was given.
  const sorted = [...lists].sort((a, b) => a.name.localeCompare(b.name))
  const table = useDataTable({ data: sorted, columns, getRowId: (list) => list.id, pin: PIN })
  return <DataTable table={table} caption={t('table.caption')} ariaSort={(id) => (id === 'name' ? 'ascending' : undefined)} />
}
