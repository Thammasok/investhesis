import { screen, waitFor, within } from '@testing-library/react'
import { positionOf, positionsOf, type Transaction } from '@investhesis/domain'
import { describe, expect, it, vi } from 'vitest'
import { api, entry, section, stock } from './test-helpers'
import { renderApp } from '@/test/render-app'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const MAIN = '00000000-0000-7000-8000-0000000000e1'
const DIME = '00000000-0000-7000-8000-0000000000e2'
const NAMES = new Map([[MAIN, 'Main'], [DIME, 'Dime']])
const portfolios = (...ids: string[]) => ({ items: ids.map((id) => ({ id, name: NAMES.get(id), description: null, currency: 'USD', transactions: 1 })) })
const read = (log: Transaction[]) => ({
  position: positionOf(log),
  positions: [...positionsOf(log).byPortfolio].map(([portfolioId, p]) => ({ portfolioId, position: p })),
  heldUnknown: false,
  transactions: [...log].sort((a, b) => b.date.localeCompare(a.date) || b.seq - a.seq),
})
const both = [entry({ portfolioId: MAIN, date: '2026-01-01' }), entry({ portfolioId: MAIN, date: '2026-01-02' }), entry({ portfolioId: DIME, date: '2026-02-01' })]
const at = (state: unknown) => ({ pathname: `/stocks/${stock.id}`, hash: '#transactions', state })

describe('landing on #transactions (portfolios v1.2 OQ-3)', () => {
  it('TC-U-2214 focuses the heading once and starts in the portfolio the link names', async () => {
    renderApp(at({ portfolioId: DIME }), api(read(both), { 'GET /portfolios': portfolios(MAIN, DIME) }))
    const picker = await screen.findByRole('combobox', { name: 'Show trades from' })
    expect(picker).toHaveTextContent('Dime')
    expect(within(section()).getByText('1 of 3')).toBeInTheDocument()
    const heading = within(section()).getByRole('heading', { name: 'Transactions' })
    await waitFor(() => expect(heading).toHaveFocus())
    expect(document.getElementById('transactions')).toBe(section())
  })

  it('TC-U-2215 the state is ignored when it does not apply', async () => {
    renderApp(at({ portfolioId: MAIN }), api(read([entry({ portfolioId: MAIN }), entry({ portfolioId: MAIN })]), { 'GET /portfolios': portfolios(MAIN, DIME) }))
    await screen.findAllByText('Shares')
    expect(screen.queryByRole('combobox', { name: 'Show trades from' })).not.toBeInTheDocument()
  })

  it('TC-U-2215 an unknown portfolio id shows All portfolios', async () => {
    renderApp(at({ portfolioId: '00000000-0000-7000-8000-00000000ffff' }), api(read(both), { 'GET /portfolios': portfolios(MAIN, DIME) }))
    const picker = await screen.findByRole('combobox', { name: 'Show trades from' })
    expect(picker).toHaveTextContent('All portfolios')
  })
})
