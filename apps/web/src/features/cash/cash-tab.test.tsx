import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { readPortfolioTab } from '@/features/portfolios/portfolios-model'
import { ApiError } from '@/lib/api-client'
import { deferred } from '@/test/stub-api'
import { ADBE, cashApi, emptyCash, openCash, PID, threeRows } from './cash-test-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const rowsOf = () => {
  const table = screen.getByRole('table', { name: 'Cash entries of Dime' })
  return within(table).getAllByRole('row').slice(1)
}

describe('portfolio cash tab', () => {
  it('TC-U-3240 the tab address: cash, weights, a bad value and none', () => {
    const read = (q: string) => readPortfolioTab(new URLSearchParams(q))
    expect(read('tab=cash')).toEqual({ tab: 'cash', bad: null })
    expect(read('tab=weights')).toEqual({ tab: 'weights', bad: null })
    expect(read('tab=bad')).toEqual({ tab: 'stocks', bad: 'bad' })
    expect(read('')).toEqual({ tab: 'stocks', bad: null })
  })

  it('TC-U-3241 balances in a dl and the rows newest first; a trade row links to the stock and has no menu; out amounts use U+2212', async () => {
    openCash(cashApi(threeRows()))
    await screen.findByRole('table', { name: 'Cash entries of Dime' })
    const balances = screen.getByText('฿12,500.00').closest('dl') as HTMLElement
    expect(within(balances).getByText('$310.91')).toBeInTheDocument()
    expect(within(balances).getByText('THB')).toBeInTheDocument()
    expect(within(balances).getByText('USD')).toBeInTheDocument()

    const rows = rowsOf()
    expect(rows).toHaveLength(3)
    expect(rows.map((r) => within(r).getAllByRole('cell')[1]?.textContent)).toEqual(['Buy', 'Convert', 'Deposit'])
    const buy = rows[0] as HTMLElement
    expect(within(buy).getByRole('link', { name: /ADBE/ })).toHaveAttribute('href', `/stocks/${ADBE.id}?tab=transactions#transactions`)
    expect(within(buy).queryByRole('button')).not.toBeInTheDocument()
    expect(buy.textContent).toContain('−2,530.00')
    expect(rows[1]?.textContent).toContain('−100,000.00')
    expect(rows[1]?.textContent).toContain('+2,840.91')
    expect(rows[2]?.textContent).toContain('+112,500.00')
    expect(within(rows[2] as HTMLElement).getByRole('button', { name: 'Actions for deposit 28 Nov 2026' })).toHaveAttribute('data-cash-menu')
  })

  it('TC-U-3242 an empty log says so and disables the three actions that need cash; a failed read is a local alert that revalidates', async () => {
    const api = cashApi(emptyCash())
    openCash(api)
    await screen.findByText('No cash yet. Deposit money to start buying in this portfolio.')
    expect(screen.getByRole('button', { name: 'Deposit' })).not.toHaveAttribute('aria-disabled', 'true')
    for (const name of ['Withdraw', 'Convert', 'Dividend']) {
      const button = screen.getByRole('button', { name })
      expect(button).toHaveAttribute('aria-disabled', 'true')
      expect(button).toHaveAccessibleDescription('No cash yet. Deposit money to start buying in this portfolio.')
    }
  })

  it('TC-U-3242 a rejected read shows an alert with Try again, never the route error', async () => {
    let fail = true
    const api = cashApi(() => {
      if (fail) throw new ApiError(500, { code: 'boom' })
      return threeRows()
    })
    openCash(api)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Cash couldn't be loaded.")
    expect(screen.queryByText(/something went wrong/i)).not.toBeInTheDocument()
    fail = false
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    await screen.findByRole('table', { name: 'Cash entries of Dime' })
    expect(api.callsTo(`GET /portfolios/${PID}/cash`).length).toBeGreaterThanOrEqual(2)
  })

  it('TC-U-3240 always shows three tabs, even with nothing held, and a tab switch or a page change sends no request', async () => {
    const api = cashApi(threeRows())
    const { router } = openCash(api)
    await screen.findByRole('table', { name: 'Cash entries of Dime' })
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Stocks', 'Weights', 'Cash'])
    const before = api.calls.length
    await userEvent.click(screen.getByRole('tab', { name: 'Weights' }))
    await screen.findByText('Nothing held in this portfolio')
    await userEvent.click(screen.getByRole('tab', { name: 'Cash' }))
    await screen.findByRole('table', { name: 'Cash entries of Dime' })
    await waitFor(() => expect(router.state.location.search).toBe('?tab=cash'))
    expect(router.state.historyAction).toBe('REPLACE')
    expect(api.calls.length).toBe(before)
  })

  it('TC-U-3242 shows a skeleton while the cash is read and keeps the page standing', async () => {
    const slow = deferred<ReturnType<typeof threeRows>>()
    openCash(cashApi(() => slow.promise))
    expect(await screen.findByText('Loading cash')).toBeInTheDocument()
    slow.resolve(threeRows())
    await screen.findByRole('table', { name: 'Cash entries of Dime' })
  })
})
