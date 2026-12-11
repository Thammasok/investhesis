import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { makeStock } from '@/test/stock-fixtures'
import { PortfolioRingCard } from './components/portfolio-ring-card'
import { holdingRows } from './portfolios-model'

// portfolios v1.4 T-001: ring on the left, stock list on the right (R-1..R-5).
// The lazy ring caches its first load for the whole file, so the failed-chunk case runs first.
const load = vi.hoisted(() => ({ fn: vi.fn() }))
vi.mock('./components/ring/load-ring', () => ({ loadRing: () => load.fn() }))

const held = (ticker: string, cost: string, currency: 'USD' | 'THB' = 'THB') =>
  makeStock({ id: `id-${ticker}`, ticker, name: `${ticker} Corporation`, market: currency === 'USD' ? 'US' : 'TH', portfolios: [{ portfolioId: 'p', shares: '1.0000', averageCost: cost, costCurrency: currency }] })
const show = (stocks: ReturnType<typeof held>[], rate: string | null = null) =>
  render(
    <MemoryRouter>
      <PortfolioRingCard rows={holdingRows(stocks, 'p', rate)} />
    </MemoryRouter>,
  )
const parts = () => {
  const figure = screen.getByRole('figure')
  const list = screen.getByRole('list')
  return { figure, list, row: figure.parentElement! }
}

describe('weights layout (portfolios v1.4)', () => {
  it('TC-U-2503 a failed ring chunk shows its alert in the left slot and keeps every legend link on the right', async () => {
    load.fn.mockRejectedValueOnce(new Error('chunk')).mockImplementation(() => import('./components/ring/portfolio-ring'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    show([held('NVDA', '412.0000'), held('AAPL', '220.0000'), held('MSFT', '368.0000')])
    const alert = await screen.findByText('The chart could not load.')
    const { figure, list, row } = parts()
    expect(figure).toContainElement(alert)
    expect(list.parentElement).toBe(row)
    expect(within(list).getAllByRole('link').map((l) => l.textContent)).toHaveLength(3)
  })

  it('TC-U-2500 the ring and the list share one row, the figure first', () => {
    show([held('NVDA', '412.0000'), held('AAPL', '220.0000')])
    const { figure, list, row } = parts()
    expect([...row.children]).toEqual([figure, list])
  })

  it('TC-U-2501 the row stacks until the card content is 36rem wide, then is a row with no lg stacking; the list takes the rest', () => {
    show([held('NVDA', '412.0000'), held('AAPL', '220.0000')])
    const { list, row } = parts()
    // The breakpoint is the card content's own width (a container query), not the screen's (owner decision 2026-12-11).
    expect(row.parentElement).toHaveClass('@container')
    expect(row).toHaveClass('flex', 'flex-col', '@xl:flex-row', '@xl:items-start')
    expect(row.className).not.toMatch(/(^|\s)(sm|md|lg):flex-(row|col)/)
    expect(list).toHaveClass('flex-1', 'min-w-0')
  })

  it('TC-U-2502 the left-out note sits after the row, spanning the card, not inside it', () => {
    show([held('PTT', '100.0000'), held('AAPL', '50.0000', 'USD')], null)
    const note = screen.getByRole('note')
    const { row } = parts()
    expect(row).not.toContainElement(note)
    expect(row.nextElementSibling).toBe(note)
  })
})
