import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { DataTable } from '@/components/data-table/data-table'
import { useDataTable } from '@/components/data-table/use-data-table'
import { TableCell, TableRow } from '@/components/ui/table'
import { useLensLabels } from '@/i18n/labels'
import type { Stock } from '@/features/stocks/types'
import { chainNamesOf } from '@/features/stock-filters/chain-names'
import { scopeName } from '@/features/stock-filters/scope'
import type { Plan, Settings, View } from '../concentration-model'
import { groupColumns } from './group-columns'
import { GroupTableContext } from './group-table-context'

const PIN = { always: ['group'] } as const

/** The only figure on the page: a table whose Share cells carry a decorative bar (NFR-006). Group is pinned. */
export function GroupTable({ plan, view, stocks, settings }: { plan: Plan; view: View; stocks: readonly Stock[]; settings: Settings }) {
  const { t } = useTranslation(['concentration', 'stocks'])
  const labels = useLensLabels()
  const chainNames = useMemo(() => chainNamesOf(plan.inScope), [plan.inScope])
  const idBase = useId()
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const stocksById = useMemo(() => new Map(stocks.map((s) => [s.id, s])), [stocks])
  const isValue = plan.measure === 'value'
  const toggle = (label: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (!next.delete(label)) next.add(label)
      return next
    })

  const columns = useMemo(() => groupColumns(isValue), [isValue])
  const table = useDataTable({ data: plan.groups, columns, getRowId: (group) => group.label, pin: PIN })
  const context = {
    view,
    isValue,
    threshold: settings.concentrationThreshold,
    chainNames,
    subId: (index: number) => `${idBase}-group-${index}`,
    open,
    toggle,
  }
  const caption = t('concentration:table.caption', {
    lens: labels.lensName(view.lens.key as never),
    measure: isValue ? t('concentration:table.byValue') : t('concentration:table.byCount'),
    scope: scopeName(view),
  })

  return (
    <GroupTableContext.Provider value={context}>
      <DataTable
        table={table}
        caption={caption}
        renderSubRow={(row) =>
          open.has(row.original.label) ? (
            <TableRow id={context.subId(row.index)} className="bg-background hover:bg-background">
              <TableCell colSpan={row.getVisibleCells().length}>
                {/* As wide as the box and at its start, so the stocks stay in view however far the table is scrolled. */}
                <div className="sticky start-0 w-(--dt-box-width) max-w-full">
                  <ul className="flex flex-wrap gap-x-3 gap-y-1 pl-6 text-sm">
                    {row.original.stockIds.map((id) => {
                      const stock = stocksById.get(id)
                      return stock ? (
                        <li key={id}>
                          <Link to={`/stocks/${stock.id}`} className="underline underline-offset-4 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                            {stock.ticker}
                          </Link>
                        </li>
                      ) : null
                    })}
                  </ul>
                </div>
              </TableCell>
            </TableRow>
          ) : null
        }
      />
    </GroupTableContext.Provider>
  )
}
