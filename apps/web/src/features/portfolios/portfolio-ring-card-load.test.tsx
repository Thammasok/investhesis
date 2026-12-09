import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { makeStock } from '@/test/stock-fixtures'
import { PortfolioRingCard } from './components/portfolio-ring-card'
import { holdingRows } from './portfolios-model'

// Its own file: the lazy component caches its first load for the whole file.
const load = vi.hoisted(() => ({ fn: vi.fn() }))
vi.mock('./components/ring/load-ring', () => ({ loadRing: () => load.fn() }))

const held = (ticker: string, cost: string) =>
  makeStock({ id: `id-${ticker}`, ticker, name: `${ticker} Corporation`, market: 'TH', portfolios: [{ portfolioId: 'p', shares: '1.0000', averageCost: cost, costCurrency: 'THB' }] })

describe('ring chunk failure (portfolios v1.2 NFR-002)', () => {
  it('TC-U-2238 a failed chunk shows the alert with the legend still listed, and Try again imports again', async () => {
    load.fn.mockRejectedValueOnce(new Error('chunk')).mockImplementation(() => import('./components/ring/portfolio-ring'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <MemoryRouter>
        <PortfolioRingCard rows={holdingRows([held('NVDA', '412.0000'), held('AAPL', '220.0000')], 'p', null)} />
      </MemoryRouter>,
    )
    expect(await screen.findByText('The chart could not load.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^NVDA/ })).toBeInTheDocument()
    expect(load.fn).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByText('The chart could not load.')).not.toBeInTheDocument())
    expect(load.fn).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('link', { name: /^NVDA/ })).toBeInTheDocument()
  })
})
