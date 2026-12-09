import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { PreviewTable } from '@/features/imports/components/preview-table'
import { renderApp } from '@/test/render-app'
import { makeList, makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import type { PreviewRow } from '@/features/imports/types'

const rows = (n: number): PreviewRow[] =>
  Array.from({ length: n }, (_, i) => ({ rowNumber: i + 2, ticker: `T${i}`, market: 'US', name: `Name ${i}`, status: i === 1 ? 'error' : i === 2 ? 'duplicate' : 'new', errors: i === 1 ? [{ path: 'ticker', message: 'is required' }] : [] }))

describe('the pinning-only tables (data-tables D-2, P-5, FR-006, FR-007, FR-019)', () => {
  it('TC-C-2141 Lists, the group table and the import preview have no Columns menu and no pages, and keep their responsive column classes', async () => {
    renderApp('/lists', new StubApi({ 'GET /lists': { items: [makeList('a', 'Alpha', 1)] }, 'GET /stocks': { items: [] } }))
    await screen.findByRole('heading', { level: 1, name: 'Lists' })
    expect(screen.queryByRole('button', { name: 'Columns' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: /^Pages of/ })).toBeNull()
    expect(screen.getByRole('columnheader', { name: /Name/ }).style.position).toBe('sticky')
  })

  it('TC-C-2141 the group table keeps hidden sm:table-cell on its figure columns and Group pinned', async () => {
    renderApp('/concentration?lens=gicsSector', new StubApi({ 'GET /stocks': { items: [makeStock({ ticker: 'AAA', gicsSector: 'Energy' })] }, 'GET /lists': { items: [] }, 'GET /settings': DEFAULT_SETTINGS, 'GET /portfolios': { items: [] } }))
    await screen.findByRole('heading', { level: 1, name: 'Concentration' }, { timeout: 8000 })
    const group = screen.getByRole('columnheader', { name: 'Group' })
    expect(group.style.position).toBe('sticky')
    expect(screen.getByRole('columnheader', { name: 'Stocks' }).className).toContain('hidden sm:table-cell')
    expect(screen.queryByRole('button', { name: 'Columns' })).toBeNull()
  })

  it('TC-C-2141 the import preview keeps hidden md:table-cell on market, name and details', () => {
    render(<PreviewTable fileName="a.csv" rows={rows(3)} />)
    for (const n of ['Market', 'Name', 'Details']) expect(screen.getByRole('columnheader', { name: n }).className, n).toContain('hidden')
    expect(screen.queryByRole('button', { name: 'Columns' })).toBeNull()
  })

  it('TC-C-2142 two groups open, one closed: sub-rows are one cell with a sticky inner block, and focus stays on the button', async () => {
    renderApp('/concentration?lens=gicsSector', new StubApi({
      'GET /stocks': { items: [makeStock({ ticker: 'AAA', gicsSector: 'Energy' }), makeStock({ ticker: 'BBB', gicsSector: 'Financials' })] },
      'GET /lists': { items: [] }, 'GET /settings': DEFAULT_SETTINGS, 'GET /portfolios': { items: [] },
    }))
    await screen.findByRole('heading', { level: 1, name: 'Concentration' }, { timeout: 8000 })
    const a = screen.getByRole('button', { name: 'Show stocks in Energy' })
    const b = screen.getByRole('button', { name: 'Show stocks in Financials' })
    await userEvent.click(a)
    await userEvent.click(b)
    for (const btn of [a, b]) {
      const sub = document.getElementById(btn.getAttribute('aria-controls') as string) as HTMLElement
      expect(sub.querySelectorAll('td')).toHaveLength(1)
      expect(sub.querySelector('td > div')?.className).toContain('sticky')
    }
    await userEvent.click(a)
    expect(a).toHaveAttribute('aria-expanded', 'false')
    expect(b).toHaveAttribute('aria-expanded', 'true')
    expect(a).toHaveFocus()
  })

  it('TC-C-2143 the import preview filter keeps the pinned columns and the box is a tab stop only while it overflows', async () => {
    render(<PreviewTable fileName="a.csv" rows={rows(3)} />)
    await userEvent.click(screen.getByRole('radio', { name: /Errors/ }))
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2)
    expect(screen.getByRole('columnheader', { name: 'Ticker' }).style.position).toBe('sticky')
    // jsdom has no layout, so nothing overflows: the box is not a tab stop.
    expect(screen.getByRole('region').getAttribute('tabindex')).toBe('-1')
  })
})
