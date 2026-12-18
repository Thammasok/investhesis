import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'
import { ovApi, ovAStocks, OV_A } from './overview/overview-case-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const tabs = () => screen.findByRole('tablist', { name: 'Portfolio sections' })
const panelOf = (name: string) => screen.getByRole('tabpanel', { name, hidden: true })

// Overview and Portfolios tabs on /portfolios (one-off UI change).
describe('TC-C-3312 the two tabs of /portfolios', () => {
  it('TC-C-3312 opens on Overview: the Overview panel is active, the cards panel is hidden but mounted', async () => {
    renderApp('/portfolios', ovApi(OV_A, ovAStocks()))
    const list = within(await tabs())
    expect(list.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Overview', 'Portfolios'])
    expect(list.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true')
    expect(panelOf('Overview')).toHaveAttribute('data-state', 'active')
    expect(panelOf('Portfolios')).toHaveAttribute('data-state', 'inactive')
  })

  it('TC-C-3313 the Overview section is only in the Overview panel and the cards only in the Portfolios panel', async () => {
    renderApp('/portfolios', ovApi(OV_A, ovAStocks()))
    await tabs()
    expect(within(panelOf('Overview')).getByRole('region', { name: 'Overview' })).toBeInTheDocument()
    expect(within(panelOf('Overview')).queryByRole('list', { name: 'Portfolios' })).toBeNull()
    expect(within(panelOf('Portfolios')).getByRole('list', { name: 'Portfolios' })).toBeInTheDocument()
    expect(within(panelOf('Portfolios')).queryByRole('region', { name: 'Overview' })).toBeNull()
  })

  it('TC-C-3314 tab=portfolios opens the cards, and picking Overview drops tab from the address and keeps the other parameters', async () => {
    const { router } = renderApp('/portfolios?tab=portfolios&page=2', ovApi(OV_A, ovAStocks())) as unknown as { router: { state: { location: { search: string } } } }
    const list = within(await tabs())
    expect(list.getByRole('tab', { name: 'Portfolios' })).toHaveAttribute('aria-selected', 'true')
    await userEvent.setup().click(list.getByRole('tab', { name: 'Overview' }))
    await waitFor(() => expect(list.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true'))
    await waitFor(() => expect(router.state.location.search).toBe('?page=2'))
  })

  it('TC-C-3315 a switch sends no request', async () => {
    const api = ovApi(OV_A, ovAStocks())
    renderApp('/portfolios', api)
    const list = within(await tabs())
    const before = api.calls.length
    await userEvent.setup().click(list.getByRole('tab', { name: 'Portfolios' }))
    await waitFor(() => expect(list.getByRole('tab', { name: 'Portfolios' })).toHaveAttribute('aria-selected', 'true'))
    expect(api.calls.length).toBe(before)
  })

  it('TC-C-3316 with no portfolios there are no tabs, only the empty state', async () => {
    renderApp('/portfolios', ovApi([], []))
    expect(await screen.findByText('No portfolios yet')).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).toBeNull()
  })
})
