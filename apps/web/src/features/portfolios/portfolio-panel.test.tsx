import type { PortfolioSummary } from '@investhesis/domain'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const STAMP = '2026-01-01T00:00:00.000Z'
const dime = (extra: Partial<PortfolioSummary> = {}): PortfolioSummary => ({
  id: 'd', name: 'Dime', description: null, currency: 'THB', createdAt: STAMP, updatedAt: STAMP, heldStocks: 5, transactions: 3, costBasis: { USD: null, THB: '1000.00' }, ...extra,
})
const held = (ticker: string, cost: string) =>
  makeStock({ id: ticker.toLowerCase(), ticker, name: `${ticker} Corporation`, market: 'TH', portfolios: [{ portfolioId: 'd', shares: '1.0000', averageCost: cost, costCurrency: 'THB' }] })
const FIVE = [held('NVDA', '412.0000'), held('AAPL', '220.0000'), held('MSFT', '183.0000'), held('AMD', '120.0000'), held('INTC', '65.0000')]
const api = (summary: PortfolioSummary, stocks: ReturnType<typeof held>[]) =>
  new StubApi({ 'GET /portfolios': { items: [summary] }, 'GET /settings': { ...DEFAULT_SETTINGS, usdThbRate: null }, 'GET /stocks': { items: stocks }, 'GET /lists': { items: [] } })
const headingNames = () => screen.getAllByRole('heading').map((h) => h.textContent)
const legend = () => within(screen.getByRole('figure', { name: 'Weights' }).closest('[data-slot="card"]') as HTMLElement).getByRole('list')

describe('portfolio panel on /portfolios/:id (portfolios v1.2 FR-001, FR-008)', () => {
  it('TC-U-2250 the panel sits between the header and the toolbar', async () => {
    renderApp('/portfolios/d', api(dime(), FIVE))
    await screen.findByRole('heading', { name: 'Weights' })
    const order = [screen.getByRole('heading', { level: 1, name: 'Dime' }), screen.getByRole('heading', { name: 'Weights' }), screen.getByRole('searchbox'), screen.getByRole('table', { name: 'Stocks held in Dime' })]
    for (let i = 1; i < order.length; i++) expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING, `element ${i}`).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Trades' })).not.toBeInTheDocument()
  })

  it('TC-U-2251 a search narrows the holdings table, not the ring, and sends no request', async () => {
    const stub = api(dime(), FIVE)
    renderApp('/portfolios/d', stub)
    await screen.findByRole('heading', { name: 'Weights' })
    expect(within(legend()).getAllByRole('link')).toHaveLength(5)
    const weights = within(legend()).getAllByRole('link').map((l) => l.textContent)
    const before = stub.calls.length
    await userEvent.type(screen.getByRole('searchbox'), 'aapl')
    await waitFor(() => expect(within(screen.getByRole('table', { name: 'Stocks held in Dime' })).getAllByRole('row')).toHaveLength(2))
    expect(within(legend()).getAllByRole('link').map((l) => l.textContent)).toEqual(weights)
    expect(stub.calls.length).toBe(before)
  })

  it('TC-U-2252 a sold-out portfolio shows the empty card, with no ring and no trades', async () => {
    renderApp('/portfolios/d', api(dime({ heldStocks: 0, transactions: 4, costBasis: { USD: null, THB: null } }), []))
    expect(await screen.findByText('Nothing held in Dime')).toBeInTheDocument()
    expect(headingNames()).not.toContain('Weights')
    expect(headingNames()).not.toContain('Trades')
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })

  it('TC-U-2253 an empty portfolio shows only the empty card', async () => {
    renderApp('/portfolios/d', api(dime({ heldStocks: 0, transactions: 0, costBasis: { USD: null, THB: null } }), []))
    expect(await screen.findByText('Nothing held in Dime')).toBeInTheDocument()
    expect(headingNames()).not.toContain('Weights')
    expect(headingNames()).not.toContain('Trades')
  })

  it('TC-U-2254 the page reads no trade list', async () => {
    const stub = api(dime(), FIVE)
    renderApp('/portfolios/d', stub)
    await screen.findByRole('heading', { name: 'Weights' })
    expect(stub.calls.some((c) => c.path.includes('transactions'))).toBe(false)
  })
})
