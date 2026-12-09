import { positionOf, positionsOf, type Transaction } from '@investhesis/domain'
import { act, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { api, entry, stock } from './test-helpers'
import { renderApp } from '@/test/render-app'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// Its own file: the landing remembers the history entry it landed on in a module variable, and every memory router
// starts on the key `default`, so a case sharing a file with another landing case would find it already used.
const MAIN = '00000000-0000-7000-8000-0000000000e1'
const read = (log: Transaction[]) => ({
  position: positionOf(log),
  positions: [...positionsOf(log).byPortfolio].map(([portfolioId, p]) => ({ portfolioId, position: p })),
  heldUnknown: false,
  transactions: log,
})

describe('landing waits for the streamed section (portfolios v1.2 OQ-3, found by TC-E-2204)', () => {
  it('TC-U-2214 the heading takes focus when the log arrives after the page, not only when the section is already there', async () => {
    let resolve!: (body: unknown) => void
    const pending = new Promise((r) => (resolve = r))
    renderApp({ pathname: `/stocks/${stock.id}`, hash: '#transactions' }, api(() => pending, { 'GET /portfolios': { items: [{ id: MAIN, name: 'Main', description: null, currency: 'USD', transactions: 1 }] } }))
    await screen.findByRole('heading', { level: 1 })
    await act(async () => resolve(read([entry({ portfolioId: MAIN })])))
    const heading = await screen.findByRole('heading', { name: 'Transactions' })
    await waitFor(() => expect(heading).toHaveFocus())
  })
})
