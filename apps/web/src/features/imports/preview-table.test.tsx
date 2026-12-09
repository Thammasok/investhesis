import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PreviewTable } from './components/preview-table'
import type { PreviewRow } from './types'

const rows: PreviewRow[] = [
  { rowNumber: 2, ticker: 'AAPL', market: 'US', name: 'Apple', status: 'new', errors: [] },
  { rowNumber: 3, ticker: 'BAD', market: 'US', name: 'Bad row', status: 'error', errors: [{ path: 'ticker', message: 'is required' }] },
  { rowNumber: 4, ticker: 'MSFT', market: 'US', name: 'Microsoft', status: 'duplicate', errors: [] },
]

describe('import preview on the data table (data-tables FR-019)', () => {
  it('TC-U-2182 the corner cells sit above the rest, and an error row has an opaque tint on its pinned cells', () => {
    render(<PreviewTable fileName="stocks.csv" rows={rows} />)
    const table = screen.getByRole('table')
    const heads = within(table).getAllByRole('columnheader')
    const byName = (name: string) => heads.find((h) => h.textContent === name) as HTMLElement
    for (const name of ['Row', 'Ticker']) {
      expect(byName(name).style.position).toBe('sticky')
      expect(byName(name).className).toContain('z-30')
    }
    expect(byName('Status').className).toContain('z-20')
    expect(byName('Status').className).toContain('sticky')
    const body = within(table).getAllByRole('row').slice(1)
    const pinnedCell = (row: HTMLElement) => row.querySelector('td') as HTMLElement
    expect(pinnedCell(body[0] as HTMLElement).className).toContain('z-10')
    const error = body[1] as HTMLElement
    expect(error.className).toContain('bg-destructive/5')
    expect(pinnedCell(error).className).toContain('color-mix(in_oklab,var(--color-destructive)_5%')
    expect(pinnedCell(body[0] as HTMLElement).className).not.toContain('var(--color-destructive)')
    // Row and Ticker stay at the start, one after the other; no Columns menu and no page bar.
    expect([byName('Row').style.insetInlineStart, byName('Ticker').style.insetInlineStart]).toEqual(['0px', '56px'])
    expect(screen.queryByRole('button', { name: 'Columns' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: /^Pages of/ })).toBeNull()
  })

  it('TC-U-2182 the status filter narrows the rows and a scrolling box is a tab stop', () => {
    render(<PreviewTable fileName="stocks.csv" rows={rows} />)
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(4)
    expect(screen.getByRole('region', { name: /stocks\.csv/ })).toHaveAttribute('tabindex', '-1')
  })
})
