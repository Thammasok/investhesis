import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeStock } from '@/test/stock-fixtures'
import { PortfolioRingCard } from './components/portfolio-ring-card'
import { holdingRows } from './portfolios-model'

const load = vi.hoisted(() => ({ fn: vi.fn() }))
vi.mock('./components/ring/load-ring', () => ({ loadRing: () => load.fn() }))

const held = (ticker: string, cost: string, currency: 'USD' | 'THB' = 'THB') =>
  makeStock({ id: `id-${ticker}`, ticker, name: `${ticker} Corporation`, market: currency === 'USD' ? 'US' : 'TH', portfolios: [{ portfolioId: 'p', shares: '1.0000', averageCost: cost, costCurrency: currency }] })
const rowsOf = (stocks: ReturnType<typeof held>[], rate: string | null = null) => holdingRows(stocks, 'p', rate)
const show = (rows: ReturnType<typeof rowsOf>) =>
  render(
    <MemoryRouter>
      <PortfolioRingCard rows={rows} />
    </MemoryRouter>,
  )
const centre = () => screen.getByTestId('ring-centre')
const live = () => screen.getByTestId('ring-live')

beforeEach(() => {
  load.fn.mockReset()
  load.fn.mockImplementation(() => import('./components/ring/portfolio-ring'))
})

describe('ring card (portfolios v1.2 FR-002..FR-008)', () => {
  it('TC-U-2234 no weights at all: no figure, no legend, the note names every ticker', async () => {
    show(rowsOf([held('MSFT', '10.0000', 'USD'), held('AAPL', '20.0000', 'USD')], null))
    expect(await screen.findByRole('note')).toHaveTextContent('No weights: these USD stocks need a USD/THB rate: AAPL, MSFT')
    expect(screen.queryByRole('figure')).not.toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(load.fn).not.toHaveBeenCalled()
  })

  it('TC-U-2235 nothing held says so and has no legend', () => {
    show([])
    expect(screen.getByText('Nothing held in this portfolio')).toBeInTheDocument()
    expect(screen.getByText('Its trades are listed alongside.')).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByRole('figure')).not.toBeInTheDocument()
  })

  it('TC-U-2236 legend focus drives the centre and the live region; blur restores the total', async () => {
    show(rowsOf([held('NVDA', '412.0000'), held('AAPL', '220.0000'), held('MSFT', '368.0000')]))
    expect(centre()).toHaveTextContent('฿1,000.00')
    const nvda = screen.getByRole('link', { name: 'NVDA, NVDA Corporation, 41.2 %' })
    await userEvent.tab()
    expect(nvda).toHaveFocus()
    expect(centre()).toHaveTextContent('NVDA')
    expect(centre()).toHaveTextContent('41.2 %')
    expect(centre()).toHaveTextContent('฿412.00')
    expect(live()).toHaveTextContent('NVDA · 41.2 % · ฿412.00')
    await userEvent.tab()
    expect(centre()).toHaveTextContent('MSFT')
    expect(live()).toHaveTextContent('MSFT · 36.8 % · ฿368.00')
    await userEvent.tab()
    await userEvent.tab()
    expect(centre()).toHaveTextContent('฿1,000.00')
    expect(centre()).toHaveTextContent('3 stocks')
    expect(live()).toHaveTextContent('')
  })

  it('TC-U-2237 Other opens its members with their own weights', async () => {
    const costs = ['300', '200', '150', '100', '80', '50', '38', '21', '21', '20', '20']
    show(rowsOf(costs.map((c, i) => held(`S${String.fromCharCode(65 + i)}`, `${c}.0000`))))
    const other = screen.getByRole('button', { name: 'Other, 3 stocks, 6.1 %' })
    expect(other).toHaveAttribute('aria-expanded', 'false')
    other.focus()
    await userEvent.keyboard('{Enter}')
    expect(other).toHaveAttribute('aria-expanded', 'true')
    const members = within(screen.getByRole('list', { name: 'Stocks in Other' })).getAllByRole('link')
    expect(members).toHaveLength(3)
    expect(members[0]).toHaveAccessibleName('SI, SI Corporation, 2.1 %')
    expect(members[0]).toHaveAttribute('href', '/stocks/id-SI#position')
    await userEvent.keyboard('{Enter}')
    expect(other).toHaveAttribute('aria-expanded', 'false')
  })

  it('the figure has a name and a description; a stock link goes to its position', () => {
    show(rowsOf([held('NVDA', '412.0000'), held('AAPL', '220.0000')]))
    const figure = screen.getByRole('figure', { name: 'Weights' })
    expect(figure).toHaveAccessibleDescription('Weights of 2 stocks at cost. Largest: NVDA 65.2 %.')
    expect(screen.getByRole('link', { name: /^NVDA/ })).toHaveAttribute('href', '/stocks/id-NVDA#position')
  })

  it('a USD stock without a rate is named in the left-out note while the rest is drawn', () => {
    show(rowsOf([held('PTT', '100.0000'), held('AAPL', '50.0000', 'USD')], null))
    expect(screen.getByRole('note')).toHaveTextContent('Left out (no USD/THB rate): AAPL')
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })
})
