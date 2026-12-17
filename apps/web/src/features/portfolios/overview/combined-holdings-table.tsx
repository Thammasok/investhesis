import { useCallback, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { ColumnsMenu } from '@/components/data-table/columns-menu'
import { DataTable } from '@/components/data-table/data-table'
import { DataTablePagination } from '@/components/data-table/data-table-pagination'
import { setPageSize as storePageSize, type PageSize } from '@/components/data-table/data-table-store'
import { clampPage } from '@/components/data-table/page-address'
import { pageNoteText } from '@/components/data-table/page-note'
import { ariaSortOf } from '@/components/data-table/sort-state'
import { useDataTable, useDataTablePrefs } from '@/components/data-table/use-data-table'
import { AddressNotes } from '@/features/stock-filters/address-notes'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { TableCell, TableRow } from '@/components/ui/table'
import { formatExactMoney, formatShares } from '@/lib/number-format'
import { combinedColumns } from './combined-columns'
import { CombinedContext } from './combined-context'
import { combinedPairs, nextCombinedSort, readCombinedView, sortCombined, type CombinedSort } from './combined-sort'
import { ownMoney } from './overview-format'
import type { CombinedRow } from './overview-model'

const PIN = { always: ['ticker'], fromSm: ['name'] } as const

/**
 * The stocks held across every portfolio (portfolio-overview FR-006..FR-008, FR-010) on the shared data table. Sort, direction
 * and page live in the address (`sort`, `dir`, `page`, written with `replace`; the route skips its reads for a query-only
 * change); the rows a stock held in 2+ portfolios opens are component state keyed by stock id (R-6).
 */
export function CombinedHoldingsTable({ rows }: { rows: readonly CombinedRow[] }) {
  const { t, i18n } = useTranslation('portfolios')
  const titleId = useId()
  const idBase = useId()
  const box = useRef<HTMLDivElement | null>(null)
  const [params, setParams] = useSearchParams()
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- the notes are worded when read, so a language switch reads again
  const view = useMemo(() => readCombinedView(params), [params, i18n.language])
  const { pageSize } = useDataTablePrefs('overview')
  const sorted = useMemo(() => sortCombined(rows, view.sort), [rows, view.sort])

  const write = useCallback(
    (change: (now: { sort: typeof view.sort; page: number }) => { sort: typeof view.sort; page: number }) => {
      const now = readCombinedView(params)
      const next = change({ sort: now.sort, page: now.page })
      const out = new URLSearchParams(params)
      for (const name of ['sort', 'dir', 'page']) out.delete(name)
      for (const [name, value] of combinedPairs(next.sort, next.page)) out.append(name, value)
      // The same address is no navigation.
      if (out.toString() !== params.toString()) setParams(out, { replace: true, preventScrollReset: true })
    },
    [params, setParams],
  )
  const onSort = useCallback((column: CombinedSort) => write((c) => ({ sort: nextCombinedSort(c.sort, column), page: 1 })), [write])
  const setPage = (page: number) => write((c) => ({ ...c, page: Math.max(1, Math.floor(page)) }))
  const setSize = (size: PageSize) => {
    setPage(1)
    storePageSize(size)
  }

  // A page past the end shows the last, with a note and no rewrite of the address (nothing shrank through an action here).
  const clamped = clampPage(view.page, sorted.length, pageSize, false)
  const notes = useMemo(() => (clamped.note ? [...view.notes, pageNoteText(clamped.note)] : view.notes), [view.notes, clamped.note])
  const pagination = useMemo(() => ({ pageIndex: clamped.pageIndex, pageSize }), [clamped.pageIndex, pageSize])

  // An open row stays open across a sort and a page change (its key is the stock id); a key that is no longer a row draws nothing.
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const toggle = useCallback(
    (id: string) =>
      setOpen((prev) => {
        const next = new Set(prev)
        if (!next.delete(id)) next.add(id)
        return next
      }),
    [],
  )
  const subId = useCallback((id: string) => `${idBase}-${id}`, [idBase])
  const context = useMemo(() => ({ sort: view.sort, onSort, open, toggle, subId }), [view.sort, onSort, open, toggle, subId])

  const columns = useMemo(
    () =>
      combinedColumns({
        name: t('overview.holdings.columns.name'),
        market: t('overview.holdings.columns.market'),
        shares: t('overview.holdings.columns.shares'),
        averageCost: t('overview.holdings.columns.averageCost'),
        costOwn: t('overview.holdings.columns.costOwn'),
        costThb: t('overview.holdings.columns.costThb'),
        weight: t('overview.holdings.columns.weight'),
      }),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the names follow the language; `t` changes with it
    [i18n.language],
  )
  const table = useDataTable({ data: sorted, columns, getRowId: (row) => row.stock.id, pin: PIN, tableId: 'overview', pagination })
  const prefs = useDataTablePrefs('overview')
  const caption = t('overview.holdings.caption')

  return (
    <Card aria-labelledby={titleId}>
      <CardHeader>
        <CardTitle>
          <h3 id={titleId}>{t('overview.holdings.title', { count: rows.length })}</h3>
        </CardTitle>
        {rows.length > 0 ? (
          <CardAction>
            <ColumnsMenu table={table} onReset={prefs.resetHidden} />
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('overview.holdings.empty')}</p>
        ) : (
          <CombinedContext.Provider value={context}>
            <AddressNotes notes={notes} />
            <DataTable
              table={table}
              caption={caption}
              boxRef={box}
              ariaSort={(id) => ariaSortOf(view.sort.column === id, view.sort.direction)}
              renderSubRow={(row) =>
                open.has(row.original.stock.id) && row.original.lines.length > 1 ? (
                  <TableRow id={subId(row.original.stock.id)} className="bg-background hover:bg-background">
                    <TableCell colSpan={row.getVisibleCells().length}>
                      {/* As wide as the box and at its start, so the lines stay in view however far the table is scrolled. */}
                      <ul className="sticky start-0 grid w-(--dt-box-width) max-w-full gap-1 pl-6 text-sm text-muted-foreground tabular-nums">
                        {row.original.lines.map((line) => (
                          <li key={line.portfolioId} className="flex flex-wrap gap-x-4">
                            <Link to={`/portfolios/${line.portfolioId}`} className="text-foreground underline-offset-4 hover:underline">
                              {line.portfolioName}
                            </Link>{' '}
                            <span>{formatShares(line.shares)}</span>{' '}
                            <span>{formatExactMoney(line.averageCost, row.original.currency)}</span>{' '}
                            <span>{ownMoney(line.cost, row.original.currency)}</span>
                          </li>
                        ))}
                      </ul>
                    </TableCell>
                  </TableRow>
                ) : null
              }
            />
            <DataTablePagination
              rowCount={sorted.length}
              pageIndex={pagination.pageIndex}
              pageSize={pagination.pageSize}
              onPageChange={(index) => setPage(index + 1)}
              onPageSizeChange={setSize}
              countLabel={t('card.held', { count: rows.length })}
              caption={caption}
              focusTarget={box}
            />
          </CombinedContext.Provider>
        )}
      </CardContent>
    </Card>
  )
}
