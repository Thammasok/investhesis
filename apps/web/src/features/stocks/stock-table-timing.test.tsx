import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { makeStock } from '@/test/stock-fixtures'
import { StockTable } from './components/stock-table'
import { DEFAULT_SORT, nextSort } from './sort-stocks'

// Timing files run alone, one at a time (TIMING_FILES in vite.config.ts), so they measure no other file's load.

/** The table with its sort kept in state, as a page keeps it in the address; the page is the table's own. */
function Harness({ stocks }: { stocks: ReturnType<typeof makeStock>[] }) {
  const [sort, setSort] = useState(DEFAULT_SORT)
  return <StockTable stocks={stocks} sort={sort} onSort={(column) => setSort((s) => nextSort(s, column))} />
}

const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil(xs.length * 0.95) - 1)] as number

describe('stock table timing (data-tables NFR-001)', () => {
  it('TC-U-2131 a sort, a page and a page-size change of 1,000 stocks render in under 200 ms at p95', async () => {
    const stocks = Array.from({ length: 1000 }, (_, i) =>
      makeStock({ ticker: `T${String(i).padStart(4, '0')}`, name: `Company ${(i * 7919) % 1000}`, size: ['Mega', 'Large', 'Mid'][i % 3] ?? null, listIds: i % 4 === 0 ? [] : ['a'] }),
    )
    const router = createMemoryRouter([{ path: '/', element: <Harness stocks={stocks} /> }])
    render(<RouterProvider router={router} />)
    await screen.findByRole('table')

    const sorts: number[] = []
    const pages: number[] = []
    const sizes: number[] = []
    const columns = ['Name', 'Size', 'Exchange', 'Lists', 'Style', 'Market']
    for (let run = 0; run < 20; run++) {
      const sortButton = screen.getByRole('button', { name: `Sort by ${columns[run % columns.length]}` })
      let t = performance.now()
      act(() => void fireEvent.click(sortButton))
      sorts.push(performance.now() - t)

      t = performance.now()
      act(() => void fireEvent.click(screen.getByRole('button', { name: run % 2 === 0 ? 'Next page' : 'Previous page' })))
      pages.push(performance.now() - t)
    }
    for (const size of ['25', '100', '50']) {
      const t = performance.now()
      const trigger = screen.getByRole('combobox', { name: 'Rows per page' })
      fireEvent.keyDown(trigger, { key: 'ArrowDown' })
      const option = await screen.findByRole('option', { name: size })
      act(() => void fireEvent.click(option))
      sizes.push(performance.now() - t)
    }
    console.log(`TC-U-2131 p95 sort ${p95(sorts).toFixed(1)} ms, page ${p95(pages).toFixed(1)} ms; size changes ${sizes.map((s) => s.toFixed(0)).join('/')} ms`)
    expect(p95(sorts)).toBeLessThan(200)
    expect(p95(pages)).toBeLessThan(200)
    expect(Math.max(...sizes)).toBeLessThan(200)
  })
})
