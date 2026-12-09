import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, useLoaderData } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { describe, expect, it, vi } from 'vitest'
import { DATA_TABLE_STORAGE_KEY } from '@/components/data-table/data-table-store'
import { revalidateUnlessQueryOnly } from '@/routers/should-revalidate'
import { PortfolioTradesCard } from './components/portfolio-trades-card'
import type { PortfolioTrade } from './portfolios-data'

const P = 'p-dime'
let seq = 0
const trade = (ticker: string, over: Partial<PortfolioTrade> = {}): PortfolioTrade => ({
  id: `t-${++seq}`,
  portfolioId: P,
  type: 'buy',
  date: '2026-11-01',
  time: null,
  shares: '10.0000',
  price: '100.0000',
  fee: null,
  currency: 'USD',
  note: null,
  openingBalance: false,
  seq,
  createdAt: '',
  updatedAt: '',
  stock: { id: `s-${ticker.toLowerCase()}`, ticker, name: `${ticker} Corporation`, market: 'US' },
  ...over,
})
const many = (n: number): PortfolioTrade[] => Array.from({ length: n }, (_, i) => trade(`T${String(i).padStart(3, '0')}`, { date: `2026-0${(i % 9) + 1}-${String((i % 27) + 1).padStart(2, '0')}`, seq: i + 1 }))

/** The card under a data router, whose loader hands it the trades promise like the real page's loader does. */
function open(initial: string, load: () => Promise<PortfolioTrade[]>) {
  const loader = vi.fn(() => {
    const trades = load()
    trades.catch(() => undefined)
    return { trades }
  })
  function Page() {
    const { trades } = useLoaderData() as { trades: Promise<PortfolioTrade[]> }
    return <PortfolioTradesCard trades={trades} portfolio={{ id: P, name: 'Dime' }} />
  }
  const router = createMemoryRouter(
    [
      { path: '/portfolios/:id', loader, Component: Page, shouldRevalidate: revalidateUnlessQueryOnly },
      { path: '/stocks/:id', Component: () => <p>stock page</p> },
    ],
    { initialEntries: [initial] },
  )
  render(<RouterProvider router={router} />)
  return { router, loader }
}
const card = () => screen.getByRole('heading', { name: 'Trades' }).closest('[data-slot="card"]') as HTMLElement
const tickers = () => within(card()).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[1]?.textContent)

describe('portfolio trades card (portfolios v1.2 FR-009..FR-013)', () => {
  it('TC-U-2240 the skeleton shows until the trades arrive, then the count and the rows', async () => {
    let resolve!: (rows: PortfolioTrade[]) => void
    open(`/portfolios/${P}`, () => new Promise((r) => (resolve = r)))
    const busy = await screen.findByText('Loading trades')
    expect(busy.closest('[aria-busy="true"]')).not.toBeNull()
    await act(async () => resolve([trade('AAPL'), trade('MSFT'), trade('NVDA')]))
    expect(await screen.findByText('3 trades')).toBeInTheDocument()
    expect(tickers()).toHaveLength(3)
  })

  it('TC-U-2241 a failed read stays in the card, and Retry reads again', async () => {
    let calls = 0
    const { loader } = open(`/portfolios/${P}`, () => (++calls === 1 ? Promise.reject(new Error('500')) : Promise.resolve([trade('AAPL')])))
    expect(await screen.findByText('The trades could not be loaded.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Trades' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(tickers()).toEqual(['AAPL']))
    expect(loader).toHaveBeenCalledTimes(2)
  })

  it('TC-U-2242 sorting by stock writes tsort and reads nothing', async () => {
    const { router, loader } = open(`/portfolios/${P}`, async () => [trade('MSFT', { date: '2026-11-02' }), trade('AAPL', { date: '2026-11-01' }), trade('NVDA', { date: '2026-11-03' })])
    await screen.findByText('3 trades')
    expect(tickers()).toEqual(['NVDA', 'MSFT', 'AAPL'])
    await userEvent.click(within(card()).getByRole('button', { name: 'Sort by Stock' }))
    await waitFor(() => expect(router.state.location.search).toBe('?tsort=stock'))
    expect(tickers()).toEqual(['AAPL', 'MSFT', 'NVDA'])
    expect(loader).toHaveBeenCalledTimes(1)
    await userEvent.click(within(card()).getByRole('button', { name: 'Sort by Stock' }))
    await waitFor(() => expect(router.state.location.search).toBe('?tsort=stock&tdir=desc'))
    expect(tickers()).toEqual(['NVDA', 'MSFT', 'AAPL'])
  })

  it('TC-U-2243 the holdings parameters are kept when the page changes', async () => {
    const { router } = open(`/portfolios/${P}?sort=weight&q=nv`, async () => many(60))
    await screen.findByText('60 trades')
    await userEvent.click(within(card()).getByRole('button', { name: /^Next/ }))
    await waitFor(() => expect(router.state.location.search).toBe('?sort=weight&q=nv&tpage=2'))
    expect(tickers()).toHaveLength(10)
  })

  it('TC-U-2244 the stock link carries the portfolio', async () => {
    const { router } = open(`/portfolios/${P}`, async () => [trade('NVDA')])
    await screen.findByText('1 trade')
    await userEvent.click(within(card()).getByRole('link', { name: 'NVDA' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/stocks/s-nvda'))
    expect(router.state.location.hash).toBe('#transactions')
    expect(router.state.location.state).toEqual({ portfolioId: P })
  })

  it('TC-U-2245 columns hide per device except Date and Stock', async () => {
    const { router } = open(`/portfolios/${P}`, async () => [trade('NVDA', { fee: '1.0000', note: 'hi' })])
    await screen.findByText('1 trade')
    await userEvent.click(within(card()).getByRole('button', { name: 'Columns' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitemcheckbox').map((i) => i.textContent)).toEqual(['Name', 'Type', 'Shares', 'Price', 'Fee', 'Value', 'Note'])
    await userEvent.click(within(menu).getByRole('menuitemcheckbox', { name: 'Fee' }))
    await userEvent.click(within(menu).getByRole('menuitemcheckbox', { name: 'Note' }))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(within(card()).queryByRole('columnheader', { name: /Note/, hidden: true })).toBeNull())
    expect(JSON.parse(localStorage.getItem(DATA_TABLE_STORAGE_KEY) as string).hidden).toEqual({ portfolioTrades: ['fee', 'note'] })
    expect(router.state.location.search).toBe('')
  })

  it('TC-U-2246 a page past the end shows the last page with one note and leaves the address alone', async () => {
    const { router } = open(`/portfolios/${P}?tpage=9`, async () => many(60))
    await screen.findByText('60 trades')
    expect(tickers()).toHaveLength(10)
    expect(screen.getAllByText('Page 9 does not exist. Showing page 2, the last.')).toHaveLength(1)
    expect(router.state.location.search).toBe('?tpage=9')
  })

  it('TC-U-2247 value is shares x price in the trade’s currency; the fee is blank when there is none', async () => {
    open(`/portfolios/${P}`, async () => [
      trade('AAPL', { shares: '10.0000', price: '180.2500', fee: '1.5000', currency: 'USD', date: '2026-11-02' }),
      trade('PTT', { type: 'sell', shares: '100.0000', price: '35.5000', fee: null, currency: 'THB', date: '2026-11-01' }),
    ])
    await screen.findByText('2 trades')
    const [usd, thb] = within(card()).getAllByRole('row').slice(1)
    expect(usd).toHaveTextContent('$1,802.50')
    expect(usd).toHaveTextContent('$1.50')
    expect(thb).toHaveTextContent('฿3,550.00')
    expect(within(thb!).getAllByRole('cell').some((c) => c.textContent === '—')).toBe(true)
  })

  it('an empty portfolio says so and offers no table', async () => {
    open(`/portfolios/${P}`, async () => [])
    expect(await screen.findByText('No trades in this portfolio yet.')).toBeInTheDocument()
    expect(within(card()).queryByRole('table')).not.toBeInTheDocument()
    expect(within(card()).queryByRole('button', { name: 'Columns' })).not.toBeInTheDocument()
  })
})
