import type { PortfolioSummary } from '@investhesis/domain'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DATA_TABLE_STORAGE_KEY } from '@/components/data-table/data-table-store'
import { mediaAt } from '@/test/media'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'

const STAMP = '2026-01-01T00:00:00.000Z'
const dime: PortfolioSummary = { id: 'dime', name: 'Dime', description: null, currency: 'THB', createdAt: STAMP, updatedAt: STAMP, heldStocks: 0, transactions: 0, costBasis: { USD: null, THB: null }, cash: { THB: '0.0000', USD: '0.0000' } }
const held = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    makeStock({ ticker: `T${String(i + 1).padStart(3, '0')}`, name: `Company ${i + 1}`, portfolios: [{ portfolioId: 'dime', shares: '10.0000', averageCost: `${i + 1}.0000`, costCurrency: 'THB' }] }),
  )
const api = (stocks: ReturnType<typeof held>) =>
  new StubApi({ 'GET /portfolios': { items: [dime] }, 'GET /settings': DEFAULT_SETTINGS, 'GET /stocks': { items: stocks }, 'GET /lists': { items: [] } })
const open = async (path: string, stocks: ReturnType<typeof held>) => {
  const view = renderApp(path, api(stocks))
  await screen.findByRole('heading', { level: 1, name: 'Dime' })
  return view
}
const bodyRows = () => within(screen.getAllByRole('table')[0] as HTMLElement).getAllByRole('row').slice(1)
const head = (name: string) => screen.getByRole('columnheader', { name: new RegExp(name) })

describe('portfolio holdings on the data table (data-tables FR-020)', () => {
  it('TC-U-2143 a table, not stacked rows, at 360 px, with the ticker pinned and the name not', async () => {
    vi.stubGlobal('matchMedia', mediaAt(360))
    const { container } = await open('/portfolios/dime', held(3))
    expect(screen.getAllByRole('table')).toHaveLength(1)
    expect(bodyRows()).toHaveLength(3)
    expect(container.querySelectorAll('ul.sm\\:hidden li')).toHaveLength(0)
    expect(head('Ticker').style.position).toBe('sticky')
    expect(head('Name').style.position).toBe('')
  })

  it('TC-U-2712 the holdings ticker link opens the Transactions tab on the Position card', async () => {
    const stocks = held(2)
    await open('/portfolios/dime', stocks)
    const link = within(screen.getAllByRole('table')[0] as HTMLElement).getByRole('link', { name: 'T001' })
    expect(link).toHaveAttribute('href', `/stocks/${stocks[0]!.id}?tab=transactions#position`)
    // The ring legend (portfolio-ring-card.test.tsx) and the Edit stock form (first-buy-form.test.tsx) assert the same href shape.
  })

  it('TC-U-2144 120 holdings page 50 a time; Last page writes page=3', async () => {
    const { router } = await open('/portfolios/dime', held(120))
    expect(bodyRows()).toHaveLength(50)
    expect(screen.getByText('1–50 of 120')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Last page' }))
    await waitFor(() => expect(router.state.location.search).toBe('?page=3'))
    await waitFor(() => expect(bodyRows()).toHaveLength(20))
    expect(screen.getByText('101–120 of 120')).toBeInTheDocument()
  })

  it('TC-U-2144 a sort, a search or a filter goes back to page 1, and a page past the end shows the last with a note', async () => {
    const { router } = await open('/portfolios/dime?page=2', held(120))
    await userEvent.click(screen.getByRole('button', { name: 'Sort by Name' }))
    await waitFor(() => expect(router.state.location.search).toBe('?sort=name'))
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search stocks' }), 'Company 1')
    await waitFor(() => expect(router.state.location.search).toBe('?sort=name&q=Company+1'))
    const late = await open('/portfolios/dime?page=9', held(120))
    expect(late).toBeTruthy()
    expect(await screen.findByText('Page 9 does not exist. Showing page 3, the last.')).toBeInTheDocument()
  })

  it('TC-U-2145 hiding Weight removes the column, remembers it, and leaves the address alone', async () => {
    const { router } = await open('/portfolios/dime?sort=weight', held(3))
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitemcheckbox').map((i) => i.textContent)).toEqual(['Name', 'Market', 'Shares', 'Avg cost', 'Cost basis', 'Weight'])
    await userEvent.click(within(menu).getByRole('menuitemcheckbox', { name: 'Weight' }))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('columnheader', { name: /Weight/, hidden: true })).toBeNull())
    expect(router.state.location.search).toBe('?sort=weight')
    expect(JSON.parse(localStorage.getItem(DATA_TABLE_STORAGE_KEY) as string).hidden).toEqual({ holdings: ['weight'] })
  })

  it('TC-U-2141 the new sort headers write their address and order the rows', async () => {
    const { router } = await open('/portfolios/dime', held(3))
    await userEvent.click(screen.getByRole('button', { name: 'Sort by Avg cost' }))
    await waitFor(() => expect(router.state.location.search).toBe('?sort=averageCost'))
    await waitFor(() => expect(head('Avg cost')).toHaveAttribute('aria-sort', 'descending'))
    await waitFor(() => expect(within(bodyRows()[0] as HTMLElement).getAllByRole('cell')[0]?.textContent).toBe('T003'))
    for (const c of ['Name', 'Market']) expect(screen.getByRole('button', { name: `Sort by ${c}` })).toBeInTheDocument()
  })
})
