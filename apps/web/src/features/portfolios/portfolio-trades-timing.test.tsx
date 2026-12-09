import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, useLoaderData } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { describe, expect, it } from 'vitest'
import { revalidateUnlessQueryOnly } from '@/routers/should-revalidate'
import { PortfolioTradesCard } from './components/portfolio-trades-card'
import type { PortfolioTrade } from './portfolios-data'

// A wall-clock check: it lives in TIMING_FILES (vite.config.ts), so it runs after the others, alone.
const BUDGET_MS = 200

const trades: PortfolioTrade[] = Array.from({ length: 5000 }, (_, i) => ({
  id: `t-${i}`,
  portfolioId: 'p',
  type: i % 3 === 0 ? 'sell' : 'buy',
  date: `2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`,
  time: null,
  shares: `${(i % 90) + 1}.0000`,
  price: `${(i % 500) + 1}.2500`,
  fee: null,
  currency: 'USD',
  note: null,
  openingBalance: false,
  seq: i + 1,
  createdAt: '',
  updatedAt: '',
  stock: { id: `s-${i % 100}`, ticker: `T${String(i % 100).padStart(3, '0')}`, name: `Company ${i % 100}`, market: 'US' },
}))

function Page() {
  const { list } = useLoaderData() as { list: Promise<PortfolioTrade[]> }
  return <PortfolioTradesCard trades={list} portfolio={{ id: 'p', name: 'Dime' }} />
}

describe('portfolio trades timing (portfolios v1.2 NFR-003)', () => {
  it('TC-U-2248 a sort and a page change on 5,000 trades each finish within 200 ms', async () => {
    const router = createMemoryRouter([{ path: '/', loader: () => ({ list: Promise.resolve(trades) }), Component: Page, shouldRevalidate: revalidateUnlessQueryOnly }])
    render(<RouterProvider router={router} />)
    await screen.findByText('5000 trades')
    const card = screen.getByRole('heading', { name: 'Trades' }).closest('[data-slot="card"]') as HTMLElement

    const sortStart = performance.now()
    await userEvent.click(within(card).getByRole('button', { name: 'Sort by Value' }))
    await waitFor(() => expect(router.state.location.search).toBe('?tsort=value'))
    const sortMs = performance.now() - sortStart

    const pageStart = performance.now()
    await userEvent.click(within(card).getByRole('button', { name: /^Next/ }))
    await waitFor(() => expect(router.state.location.search).toBe('?tsort=value&tpage=2'))
    const pageMs = performance.now() - pageStart

    console.log(`TC-U-2248 sort ${sortMs.toFixed(0)} ms, page ${pageMs.toFixed(0)} ms over 5000 trades`)
    expect(sortMs).toBeLessThan(BUDGET_MS)
    expect(pageMs).toBeLessThan(BUDGET_MS)
  })
})
