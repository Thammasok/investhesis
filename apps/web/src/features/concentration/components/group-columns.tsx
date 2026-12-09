import { dataTableColumns, type DataTableColumn } from '@/components/data-table/data-table-features'
import type { Plan } from '../concentration-model'
import { CountCell, FlagCell, GroupCell, HeadText, ShareCell, ValueCell } from './group-cells'

type Group = Plan['groups'][number]
const col = dataTableColumns<Group>()
const num = 'text-right tabular-nums'
// The figures hide below `sm` (the group cell repeats them there): the responsive columns of P-5 stay as they were.
const narrowHidden = `hidden sm:table-cell ${num}`

/**
 * The group table's columns: Group pinned (data-tables D-4), the rest as the page always had them, in the order of the
 * measure. Build once per measure.
 */
export function groupColumns(isValue: boolean): DataTableColumn<Group>[] {
  const group = col.display({ id: 'group', size: 224, enableHiding: false, header: () => <HeadText column="group" />, cell: ({ row }) => <GroupCell group={row.original} index={row.index} /> })
  const share = col.display({ id: 'share', header: () => <HeadText column="share" />, cell: ({ row }) => <ShareCell group={row.original} />, meta: { cellClassName: num, headClassName: num } })
  const count = (id: string) => col.display({ id, header: () => <HeadText column="stocks" />, cell: ({ row }) => <CountCell group={row.original} />, meta: { cellClassName: narrowHidden, headClassName: narrowHidden } })
  if (isValue) {
    return [
      group,
      col.display({ id: 'valueThb', header: () => <HeadText column="valueThb" />, cell: ({ row }) => <ValueCell group={row.original} />, meta: { cellClassName: narrowHidden, headClassName: narrowHidden } }),
      share,
      count('stocks'),
    ]
  }
  return [group, count('stocks'), share, col.display({ id: 'flag', header: () => <HeadText column="flag" />, cell: ({ row }) => <FlagCell group={row.original} /> })]
}
