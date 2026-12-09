import type { PortfolioSummary } from '@investhesis/domain'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import type { PortfolioTrade } from './portfolios-data'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const STAMP = '2026-01-01T00:00:00.000Z'
const dime = (extra: Partial<PortfolioSummary> = {}): PortfolioSummary => ({
  id: 'd', name: 'Dime', description: null, currency: 'THB', createdAt: STAMP, updatedAt: STAMP, heldStocks: 5, transactions: 3, costBasis: { USD: null, THB: '1000.00' }, ...extra,
})
const held = (ticker: string, cost: string) =>
  makeStock({ id: ticker.toLowerCase(), ticker, name: `${ticker} Corporation`, market: 'TH', portfolios: [{ portfolioId: 'd', shares: '1.0000', averageCost: cost, costCurrency: 'THB' }] })
const FIVE = [held('NVDA', '412.0000'), held('AAPL', '220.0000'), held('MSFT', '183.0000'), held('AMD', '120.0000'), held('INTC', '65.0000')]
const trade = (ticker: string, date: string): PortfolioTrade => ({
  id: `t-${ticker}`, portfolioId: 'd', type: 'buy', date, time: null, shares: '1.0000', price: '100.0000', fee: null, currency: 'THB', note: null, openingBalance: false, seq: 1, createdAt: '', updatedAt: '',
  stock: { id: ticker.toLowerCase(), ticker, name: `${ticker} Corporation`, market: 'TH' },
})
const api = (summary: PortfolioSummary, stocks: ReturnType<typeof held>[], trades: unknown) =>
  new StubApi({ 'GET /portfolios': { items: [summary] }, 'GET /settings': { ...DEFAULT_SETTINGS, usdThbRate: null }, 'GET /stocks': { items: stocks }, 'GET /lists': { items: [] }, 'GET /portfolios/:id/transactions': trades })
const headingNames = () => screen.getAllByRole('heading').map((h) => h.textContent)
const legend = () => within(screen.getByRole('figure', { name: 'Weights' }).closest('[data-slot="card"]') as HTMLElement).getByRole('list')

describe('portfolio panel on /portfolios/:id (portfolios v1.2 FR-001, FR-008)', () => {
  it('TC-U-2250 the panel sits between the header and the toolbar', async () => {
    renderApp('/portfolios/d', api(dime(), FIVE, { transactions: [trade('NVDA', '2026-11-01'), trade('AAPL', '2026-11-02'), trade('MSFT', '2026-11-03')] }))
    await screen.findByText('3 trades')
    const order = [screen.getByRole('heading', { level: 1, name: 'Dime' }), screen.getByRole('heading', { name: 'Weights' }), screen.getByRole('heading', { name: 'Trades' }), screen.getByRole('searchbox'), screen.getByRole('table', { name: 'Stocks held in Dime' })]
    for (let i = 1; i < order.length; i++) expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING, `element ${i}`).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Weights' }).closest('.lg\\:grid-cols-5')).not.toBeNull()
  })

  it('TC-U-2251 a search narrows the holdings table, not the ring, and sends no request', async () => {
    const stub = api(dime(), FIVE, { transactions: [trade('NVDA', '2026-11-01')] })
    renderApp('/portfolios/d', stub)
    await screen.findByText('1 trade')
    expect(within(legend()).getAllByRole('link')).toHaveLength(5)
    const weights = within(legend()).getAllByRole('link').map((l) => l.getAttribute('aria-label'))
    const before = stub.calls.length
    await userEvent.type(screen.getByRole('searchbox'), 'aapl')
    await waitFor(() => expect(within(screen.getByRole('table', { name: 'Stocks held in Dime' })).getAllByRole('row')).toHaveLength(2))
    expect(within(legend()).getAllByRole('link').map((l) => l.getAttribute('aria-label'))).toEqual(weights)
    expect(stub.calls.length).toBe(before)
  })

  it('TC-U-2252 a sold-out portfolio shows the panel with nothing held, and no empty card', async () => {
    renderApp('/portfolios/d', api(dime({ heldStocks: 0, transactions: 4, costBasis: { USD: null, THB: null } }), [], { transactions: [trade('NVDA', '2026-11-01')] }))
    expect(await screen.findByText('Nothing held in this portfolio')).toBeInTheDocument()
    expect(await screen.findByText('1 trade')).toBeInTheDocument()
    expect(screen.queryByText('Nothing held in Dime')).not.toBeInTheDocument()
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })

  it('TC-U-2253 an empty portfolio shows only the empty card', async () => {
    renderApp('/portfolios/d', api(dime({ heldStocks: 0, transactions: 0, costBasis: { USD: null, THB: null } }), [], { transactions: [] }))
    expect(await screen.findByText('Nothing held in Dime')).toBeInTheDocument()
    expect(headingNames()).not.toContain('Weights')
    expect(headingNames()).not.toContain('Trades')
  })

  it('TC-U-2240 the trades load after the page: the header and ring first, then the skeleton gives way to the rows', async () => {
    let resolve!: (body: unknown) => void
    const pending = new Promise((r) => (resolve = r))
    renderApp('/portfolios/d', api(dime(), FIVE, () => pending))
    await screen.findByRole('heading', { level: 1, name: 'Dime' })
    expect(screen.getByRole('heading', { name: 'Weights' })).toBeInTheDocument()
    expect(await screen.findByText('Loading trades')).toBeInTheDocument()
    await act(async () => resolve({ transactions: [trade('NVDA', '2026-11-01'), trade('AAPL', '2026-11-02'), trade('MSFT', '2026-11-03')] }))
    expect(await screen.findByText('3 trades')).toBeInTheDocument()
    const card = screen.getByRole('heading', { name: 'Trades' }).closest('[data-slot="card"]') as HTMLElement
    expect(within(card).getAllByRole('row')).toHaveLength(4)
  })

  it('TC-U-2241 a failed trades read stays in the card, the rest of the page works, and Retry reads again', async () => {
    let calls = 0
    renderApp('/portfolios/d', api(dime(), FIVE, () => {
      if (++calls === 1) throw new ApiError(500, 'internal', 'boom', [], null, null)
      return { transactions: [trade('NVDA', '2026-11-01')] }
    }))
    expect(await screen.findByText('The trades could not be loaded.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Dime' })).toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'Stocks held in Dime' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('1 trade')).toBeInTheDocument()
    expect(calls).toBe(2)
  })
})
