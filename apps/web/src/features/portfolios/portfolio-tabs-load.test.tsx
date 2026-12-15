import type { PortfolioSummary } from '@investhesis/domain'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'

// Its own file: the lazy component caches its first load for the whole file.
const load = vi.hoisted(() => ({ fn: vi.fn() }))
vi.mock('./components/ring/load-ring', () => ({ loadRing: () => load.fn() }))
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const STAMP = '2026-01-01T00:00:00.000Z'
const summary: PortfolioSummary = { id: 'd', name: 'Dime', description: null, currency: 'THB', createdAt: STAMP, updatedAt: STAMP, heldStocks: 1, transactions: 1, costBasis: { USD: null, THB: '10.00' }, cash: { THB: '0.0000', USD: '0.0000' } }
const stock = makeStock({ id: 'n', ticker: 'NVDA', name: 'NVDA Corporation', market: 'TH', portfolios: [{ portfolioId: 'd', shares: '1.0000', averageCost: '10.0000', costCurrency: 'THB' }] })

describe('ring chunk on the tabbed page (portfolios v1.3 R-7)', () => {
  it('TC-U-2305 the ring chunk is not requested until the Weights tab is first shown', async () => {
    load.fn.mockImplementation(() => import('./components/ring/portfolio-ring'))
    renderApp('/portfolios/d', new StubApi({ 'GET /portfolios': { items: [summary] }, 'GET /settings': { ...DEFAULT_SETTINGS, usdThbRate: null }, 'GET /stocks': { items: [stock] }, 'GET /lists': { items: [] } }))
    await screen.findByRole('table', { name: 'Stocks held in Dime' })
    expect(load.fn).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('tab', { name: 'Weights' }))
    await screen.findByRole('heading', { name: 'Weights' })
    await vi.waitFor(() => expect(load.fn).toHaveBeenCalledTimes(1))
  })
})
