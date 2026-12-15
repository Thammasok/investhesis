import type { PortfolioSummary } from '@investhesis/domain'
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const STAMP = '2026-01-01T00:00:00.000Z'
const dime: PortfolioSummary = { id: 'd', name: 'Dime', description: null, currency: 'USD', createdAt: STAMP, updatedAt: STAMP, heldStocks: 200, transactions: 400, costBasis: { USD: '1000000.00', THB: null }, cash: { THB: '0.0000', USD: '0.0000' } }

describe('portfolio detail timing', () => {
  it('TC-C-1983 and TC-C-1939: /portfolios/:id draws 200 held stocks within 450 ms of its data', async () => {
    const stocks = Array.from({ length: 200 }, (_, i) =>
      makeStock({ id: `s${i}`, ticker: `T${String(i).padStart(3, '0')}`, name: `Company ${i}`, portfolios: [{ portfolioId: 'd', shares: String(i + 1), averageCost: '12.5000', costCurrency: 'USD' }] }),
    )
    let dataAt = 0
    const stub = new StubApi({
      'GET /portfolios': { items: [dime] },
      'GET /settings': { ...DEFAULT_SETTINGS, usdThbRate: '35' },
      'GET /lists': { items: [] },
      'GET /portfolios/d/transactions': { transactions: [] },
      'GET /stocks': () => {
        dataAt = performance.now()
        return { items: stocks }
      },
    })
    renderApp('/portfolios/d', stub)
    await waitFor(() => expect(within(screen.getByRole('table', { name: 'Stocks held in Dime' })).getAllByRole('row')).toHaveLength(51), { timeout: 5000 }) // header + the first page of 50 (data-tables v1.0)
    const took = performance.now() - dataAt
    console.log(`portfolio detail, 200 held stocks: ${took.toFixed(0)} ms after its data`)
    // 300 ms before the Weights and Trades cards; NFR-003 of portfolios v1.2 allows 150 ms more for them.
    expect(took).toBeLessThan(450)
  })
})
