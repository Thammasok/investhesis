import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import { PID, portfolio } from './cash-test-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const adbe = makeStock({ ticker: 'ADBE', name: 'Adobe Inc.' })
const dime = { id: PID, name: 'Dime', description: null, currency: 'USD', transactions: 3 }

describe('delete stock and delete portfolio refused for cash', () => {
  it('TC-U-3255 a refused stock delete names the ticker, portfolio, currency, amount and date, and links to the Cash tab', async () => {
    const api = new StubApi({
      [`GET /stocks/${adbe.id}`]: adbe,
      'GET /stocks': { items: [adbe] },
      'GET /lists': { items: [] },
      'GET /portfolios': { items: [dime] },
      [`DELETE /stocks/${adbe.id}`]: () => {
        throw new ApiError(409, { code: 'insufficient_cash', portfolioId: PID, currency: 'USD', date: '2026-12-05', missing: '1000.0000' })
      },
    })
    const { router } = renderApp(`/stocks/${adbe.id}`, api)
    await userEvent.click(await screen.findByRole('button', { name: 'More actions' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Delete/ }))
    const dialog = within(await screen.findByRole('alertdialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    const alert = await dialog.findByRole('alert')
    expect(alert).toHaveTextContent('Deleting ADBE removes its sells, which leaves USD cash in Dime short by 1,000.00 on 5 Dec 2026. Add cash to Dime first.')
    await waitFor(() => expect(alert).toHaveFocus())
    expect(dialog.getByRole('link', { name: 'Open Dime cash' })).toHaveAttribute('href', `/portfolios/${PID}?tab=cash`)
    expect(dialog.getByRole('button', { name: 'Close' })).toBeInTheDocument()
    expect(dialog.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe(`/stocks/${adbe.id}`)
    await userEvent.click(dialog.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(router.state.location.pathname).toBe(`/stocks/${adbe.id}`)
  })

  it.each([
    [{ transactions: 42, cashEntries: 6 }, 'This portfolio still has 42 trades and 6 cash entries. Move or delete them first.'],
    [{ transactions: 0, cashEntries: 1 }, 'This portfolio still has 1 cash entry. Move or delete them first.'],
    [{ transactions: 1, cashEntries: 0 }, 'This portfolio still has 1 trade. Move or delete them first.'],
  ])('TC-U-3255 a portfolio that is not empty counts its trades and cash entries: %j', async (counts, text) => {
    const api = new StubApi({
      'GET /portfolios': { items: [portfolio(), portfolio({ id: 'other', name: 'Other' })] },
      'GET /settings': DEFAULT_SETTINGS,
      'GET /stocks': { items: [] },
      'GET /lists': { items: [] },
      'DELETE /portfolios/:id': () => {
        throw new ApiError(409, { code: 'portfolio_not_empty', ...counts })
      },
    })
    renderApp('/portfolios', api)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Dime' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Delete…/ }))
    const confirm = within(await screen.findByRole('alertdialog'))
    await userEvent.click(confirm.getByRole('button', { name: 'Delete' }))
    expect(await confirm.findByText(text)).toBeInTheDocument()
  })
})
