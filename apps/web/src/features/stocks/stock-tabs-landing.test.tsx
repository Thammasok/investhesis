import { positionsOf } from '@investhesis/domain'
import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { api as txApi, answer, entry, stock as txStock } from '@/features/transactions/test-helpers'
import { renderApp } from '@/test/render-app'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const tab = (name: string) => screen.getByRole('tab', { name })

// Its own file: the landing remembers its history entry key at module level, and a memory router starts every test on the key `default`.
describe('TC-C-2741 landing with router state', () => {
  it('TC-C-2741: #transactions with router state { portfolioId } lands on the Transactions heading', async () => {
    const MAIN = '00000000-0000-7000-8000-0000000000e1'
    const DIME = '00000000-0000-7000-8000-0000000000e2'
    const log = [entry({ portfolioId: MAIN, date: '2026-01-01' }), entry({ portfolioId: DIME, date: '2026-02-01' })]
    const names = new Map([[MAIN, 'Main'], [DIME, 'Dime']])
    const portfolios = { items: [MAIN, DIME].map((id) => ({ id, name: names.get(id), description: null, currency: 'USD', transactions: 1 })) }
    const readLog = { ...answer(log), positions: [...positionsOf(log).byPortfolio].map(([portfolioId, position]) => ({ portfolioId, position })) }
    renderApp({ pathname: `/stocks/${txStock.id}`, hash: '#transactions', state: { portfolioId: DIME } }, txApi(readLog, { 'GET /portfolios': portfolios }))
    expect(await screen.findByRole('combobox', { name: 'Show trades from' })).toHaveTextContent('Dime')
    expect(tab('Transactions')).toHaveAttribute('aria-selected', 'true')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Transactions', level: 2 })).toHaveFocus())
  })
})
