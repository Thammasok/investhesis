import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useMemo, useRef, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { mediaAt } from '@/test/media'
import { renderInThai } from '@/test/i18n'
import { ColumnsMenu } from './columns-menu'
import { DataTable } from './data-table'
import { dataTableColumns } from './data-table-features'
import { DataTablePagination } from './data-table-pagination'
import type { PageSize } from './data-table-store'
import { useDataTable, useDataTablePrefs } from './use-data-table'

type Item = { id: string; ticker: string; name: string; market: string; size: string }

const items = (n: number): Item[] =>
  Array.from({ length: n }, (_, i) => ({ id: `id-${i + 1}`, ticker: `T${i + 1}`, name: `Company ${i + 1}`, market: 'US', size: 'Mega' }))

const col = dataTableColumns<Item>()
const COLUMNS = [
  col.display({ id: 'favorite', size: 40, enableHiding: false, header: 'Star', cell: () => '☆' }),
  col.accessor('ticker', { id: 'ticker', size: 120, enableHiding: false, header: 'Ticker' }),
  col.accessor('name', { id: 'name', size: 224, header: 'Name', meta: { label: 'Name' } }),
  col.accessor('market', { id: 'market', header: 'Market', meta: { label: 'Market' } }),
  col.accessor('size', { id: 'size', header: 'Size', meta: { label: 'Size' } }),
]

function TestTable({ rows, paged = false }: { rows: Item[]; paged?: boolean }) {
  const box = useRef<HTMLDivElement | null>(null)
  const prefs = useDataTablePrefs('stocks')
  const [pageIndex, setPageIndex] = useState(0)
  const pagination = useMemo(() => ({ pageIndex, pageSize: prefs.pageSize }), [pageIndex, prefs.pageSize])
  const table = useDataTable({
    data: rows,
    columns: COLUMNS,
    getRowId: (row) => row.id,
    pin: { always: ['favorite', 'ticker'], fromSm: ['name'] },
    tableId: 'stocks',
    ...(paged ? { pagination, onPaginationChange: (next) => setPageIndex(next.pageIndex) } : {}),
  })
  return (
    <div>
      <ColumnsMenu table={table} onReset={prefs.resetHidden} />
      <DataTable table={table} caption="Stocks" boxRef={box} />
      {paged ? (
        <DataTablePagination
          rowCount={rows.length}
          pageIndex={pageIndex}
          pageSize={prefs.pageSize}
          onPageChange={setPageIndex}
          onPageSizeChange={(size: PageSize) => {
            prefs.setPageSize(size)
            setPageIndex(0)
          }}
          countLabel={`${rows.length} stocks`}
          caption="Stocks"
          focusTarget={box}
        />
      ) : null}
    </div>
  )
}

const head = (name: string) => screen.getByRole('columnheader', { name })
const styleOf = (el: HTMLElement) => ({ position: el.style.position, start: el.style.insetInlineStart })

describe('DataTable', () => {
  it('TC-U-2100 pinned offsets follow the visible pinned columns', async () => {
    const { unmount } = render(<TestTable rows={items(3)} />)
    expect(styleOf(head('Star'))).toEqual({ position: 'sticky', start: '0px' })
    expect(styleOf(head('Ticker'))).toEqual({ position: 'sticky', start: '40px' })
    expect(styleOf(head('Name'))).toEqual({ position: 'sticky', start: '160px' })
    expect(head('Market').style.position).toBe('')
    unmount()

    vi.stubGlobal('matchMedia', mediaAt(360))
    const phone = render(<TestTable rows={items(3)} />)
    expect(head('Ticker').style.position).toBe('sticky')
    expect(head('Name').style.position).toBe('')
    phone.unmount()

    vi.stubGlobal('matchMedia', mediaAt(1024))
    render(<TestTable rows={items(3)} />)
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Name' }))
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('columnheader', { name: 'Name', hidden: true })).toBeNull()
    // The divider class goes to the last visible pinned column: Ticker now.
    expect(head('Ticker').className).toContain('group-data-[scrolled=true]/box')
    expect(head('Star').className).not.toContain('group-data-[scrolled=true]/box')
  })

  it('TC-U-2101 pinned columns get a fixed width', () => {
    render(<TestTable rows={items(1)} />)
    const ticker = head('Ticker')
    expect([ticker.style.width, ticker.style.minWidth, ticker.style.maxWidth]).toEqual(['120px', '120px', '120px'])
    const cell = screen.getByRole('cell', { name: 'T1' })
    expect(cell.style.position).toBe('sticky')
    expect(cell.style.width).toBe('120px')
    expect(cell.className).toContain('bg-background')
  })

  it('TC-U-2102 the box knows it is scrolled', () => {
    render(<TestTable rows={items(1)} />)
    const box = screen.getByRole('region', { name: 'Stocks' })
    expect(box).toHaveAttribute('data-scrolled', 'false')
    act(() => {
      box.scrollLeft = 12
      fireEvent.scroll(box)
    })
    expect(box).toHaveAttribute('data-scrolled', 'true')
    act(() => {
      box.scrollLeft = 0
      fireEvent.scroll(box)
    })
    expect(box).toHaveAttribute('data-scrolled', 'false')
  })

  it('TC-U-2103 the scroll box is a named region with scroll padding for the pinned area', () => {
    render(<TestTable rows={items(1)} />)
    const box = screen.getByRole('region', { name: 'Stocks' })
    expect(box).toHaveAttribute('tabindex', '-1')
    expect(box.style.scrollPaddingInlineStart).toBe('384px')
  })

  it('TC-U-2109 the Columns menu toggles columns, stays open, and Reset shows them again', async () => {
    render(<TestTable rows={items(2)} />)
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitemcheckbox').map((item) => item.textContent)).toEqual(['Name', 'Market', 'Size'])
    await userEvent.click(within(menu).getByRole('menuitemcheckbox', { name: 'Market' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(within(menu).getByRole('menuitemcheckbox', { name: 'Market' })).toHaveAttribute('aria-checked', 'false')
    // The open menu is modal (the page is aria-hidden behind it), so look past that.
    expect(screen.queryByRole('columnheader', { name: 'Market', hidden: true })).toBeNull()
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Reset columns' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Market', hidden: true })).toBeInTheDocument()
  })

  it('TC-U-2109 a stored hidden column that is unknown or locked is ignored', () => {
    localStorage.setItem('investhesis.dataTable', JSON.stringify({ v: 1, pageSize: 50, hidden: { stocks: ['nope', 'ticker', 'size'] } }))
    render(<TestTable rows={items(1)} />)
    expect(head('Ticker')).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Size' })).toBeNull()
  })
})

describe('DataTablePagination', () => {
  it('TC-U-2110 the bar shows the range and moves pages', async () => {
    render(<TestTable rows={items(120)} paged />)
    expect(screen.getAllByRole('row')).toHaveLength(51)
    expect(screen.getByText('1–50 of 120')).toBeInTheDocument()
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'First page' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(screen.getByText('51–100 of 120')).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'T51' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Last page' }))
    expect(screen.getByText('101–120 of 120')).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(21)
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Last page' })).toBeDisabled()
    expect(screen.getByRole('navigation', { name: 'Pages of Stocks' })).toBeInTheDocument()
  })

  it('TC-U-2110 a new page size is saved and starts at page 1', async () => {
    render(<TestTable rows={items(120)} paged />)
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await userEvent.click(screen.getByRole('combobox', { name: 'Rows per page' }))
    await userEvent.click(await screen.findByRole('option', { name: '25' }))
    expect(screen.getByText('1–25 of 120')).toBeInTheDocument()
    expect(screen.getByText('Page 1 of 5')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('investhesis.dataTable') as string).pageSize).toBe(25)
  })

  it('TC-U-2111 one page shows only the count', () => {
    render(<TestTable rows={items(12)} paged />)
    expect(screen.getByText('12 stocks')).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Rows per page' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Next page' })).toBeNull()
  })

  it('TC-U-2112 a page change focuses the box and announces the page', async () => {
    render(<TestTable rows={items(120)} paged />)
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Stocks' }))
    expect(screen.getByRole('status')).toHaveTextContent('Page 2 of 3')
  })

  it('TC-U-2113 the bar and the menu speak Thai with Arabic digits', async () => {
    await renderInThai(<TestTable rows={items(1200)} paged />)
    expect(screen.getByText('หน้า 1 จาก 24')).toBeInTheDocument()
    expect(screen.getByText('1–50 จาก 1,200')).toBeInTheDocument()
    expect(screen.getByText('แถวต่อหน้า')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'คอลัมน์' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'หน้าถัดไป' })).toBeInTheDocument()
  })
})
