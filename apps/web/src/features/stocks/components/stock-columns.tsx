import { dataTableColumns, type DataTableColumn } from '@/components/data-table/data-table-features'
import type { ReactNode } from 'react'
import type { Stock } from '../types'
import { ActionCell, ActionsHead, FavoriteCell, Head, HeldCell, LensCell, ListsCell, SectorCell, TickerCell } from './stock-cells'
import { Badge } from '@/components/ui/badge'

const col = dataTableColumns<Stock>()

/**
 * The stock table's columns in display order (data-tables D-4, FR-008): Star, Ticker and the row action cannot
 * be hidden; Name is pinned from 640 px. `label` names a column in the Columns menu. Build this once per
 * language (`useMemo`), not per render.
 */
export function stockColumns({ names, showLists, hasActions }: { names: Record<'name' | 'market' | 'exchange' | 'sector' | 'held' | 'size' | 'style' | 'lists', string>; showLists: boolean; hasActions: boolean }): DataTableColumn<Stock>[] {
  const cell = (render: (stock: Stock) => ReactNode) => ({ cell: ({ row }: { row: { original: Stock } }) => render(row.original) })
  return [
    col.display({
      id: 'favorite',
      // Wide enough for the header's star and sort arrow (about 54 px); a pinned column has a fixed width.
      size: 56,
      enableHiding: false,
      header: () => <Head column="favorite" iconOnly />,
      ...cell((stock) => <FavoriteCell stock={stock} />),
      meta: { cellClassName: 'px-1', stopRowClick: true },
    }),
    col.display({
      id: 'ticker',
      size: 104,
      enableHiding: false,
      header: () => <Head column="ticker" />,
      ...cell((stock) => <TickerCell stock={stock} />),
      meta: { cellClassName: 'font-medium tabular-nums' },
    }),
    col.display({
      // Star + Ticker + Name = 296 px, under half of the 608 px box at 640 px (FR-005).
      id: 'name',
      size: 136,
      header: () => <Head column="name" />,
      ...cell((stock) => (
        <span className="block max-w-full truncate" title={stock.name}>
          {stock.name}
        </span>
      )),
      meta: { label: names.name },
    }),
    col.display({
      id: 'market',
      header: () => <Head column="market" />,
      ...cell((stock) => (
        <Badge variant="outline" className="font-mono">
          {stock.market}
        </Badge>
      )),
      meta: { label: names.market },
    }),
    col.display({
      id: 'exchange',
      header: () => <Head column="exchange" />,
      ...cell((stock) => stock.exchange),
      meta: { label: names.exchange },
    }),
    col.display({
      id: 'sector',
      header: () => <Head column="sector" />,
      ...cell((stock) => <SectorCell stock={stock} />),
      meta: { label: names.sector },
    }),
    col.display({
      id: 'held',
      header: () => <Head column="held" />,
      ...cell((stock) => <HeldCell stock={stock} />),
      meta: { label: names.held },
    }),
    col.display({
      id: 'size',
      header: () => <Head column="size" />,
      ...cell((stock) => <LensCell stock={stock} lens="size" />),
      meta: { label: names.size },
    }),
    col.display({
      id: 'style',
      header: () => <Head column="style" />,
      ...cell((stock) => <LensCell stock={stock} lens="style" />),
      meta: { label: names.style },
    }),
    ...(showLists
      ? [
          col.display({
            id: 'lists',
            header: () => <Head column="lists" />,
            ...cell((stock) => <ListsCell stock={stock} />),
            meta: { label: names.lists },
          }),
        ]
      : []),
    ...(hasActions
      ? [
          col.display({
            id: 'actions',
            enableHiding: false,
            header: () => <ActionsHead />,
            ...cell((stock) => <ActionCell stock={stock} />),
            meta: { cellClassName: 'text-right', stopRowClick: true },
          }),
        ]
      : []),
  ]
}
