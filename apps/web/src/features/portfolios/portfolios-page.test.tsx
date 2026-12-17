import type { PortfolioSummary } from '@investhesis/domain'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import { pickCurrency } from '@/test/currency'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
})

const STAMP = '2026-01-01T00:00:00.000Z'
const pf = (id: string, name: string, extra: Partial<PortfolioSummary> = {}): PortfolioSummary => ({
  id,
  name,
  description: null,
  currency: null,
  createdAt: STAMP,
  updatedAt: STAMP,
  heldStocks: 0,
  transactions: 0,
  costBasis: { USD: null, THB: null }, cash: { THB: '0.0000', USD: '0.0000' },
  ...extra,
})
const withRate = (rate: string | null) => ({ ...DEFAULT_SETTINGS, usdThbRate: rate })
const api = (store: PortfolioSummary[], rate: string | null = '34.5281') =>
  new StubApi({ 'GET /portfolios': () => ({ items: store }), 'GET /settings': withRate(rate), 'GET /stocks': { items: [] }, 'GET /lists': { items: [] } })

const dime = pf('d', 'Dime', { heldStocks: 7, transactions: 42, costBasis: { USD: '15230.55', THB: null }, description: 'US growth names' })
const sbito = pf('s', 'SBITO', { heldStocks: 5, transactions: 18, costBasis: { USD: null, THB: '1620000.00' } })

describe('portfolios page', () => {
  it('TC-U-1970: cards in name order with converted totals', async () => {
    renderApp('/portfolios', api([dime, sbito]))
    expect(await screen.findByRole('heading', { level: 1, name: 'Portfolios' })).toBeInTheDocument()
    const cards = within(screen.getByRole('list', { name: 'Portfolios' }))
    expect(cards.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Dime', 'SBITO'])
    expect(cards.getByText('≈ ฿525,881.95 at ฿34.5281/USD')).toBeInTheDocument()
    expect(cards.getByText('$15,230.55')).toBeInTheDocument()
    expect(cards.getByText('฿1,620,000.00')).toBeInTheDocument()
    // The header total line moved into the Overview (portfolio-overview T-002): the same figure, as the summary's Total.
    expect(screen.queryByText(/Total at cost/)).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Overview' })).getByText('Invested at cost ฿2,145,881.95 · Cash ฿0.00')).toBeInTheDocument()
    expect(screen.getByText('US growth names')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^View\s*Dime$/ })).toHaveAttribute('href', '/portfolios/d')
  })

  it('TC-U-1971: no rate leaves USD out with a note and a settings link', async () => {
    renderApp('/portfolios', api([dime, sbito], null))
    await screen.findByRole('heading', { level: 1, name: 'Portfolios' })
    expect(screen.queryByText(/≈/)).not.toBeInTheDocument()
    expect(screen.getAllByText(/USD not converted: no USD\/THB rate\./).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('link', { name: 'Set it in Concentration settings.' })[0]).toHaveAttribute('href', '/concentration')
    expect(within(screen.getByRole('region', { name: 'Overview' })).getByText('Invested at cost ฿1,620,000.00 · Cash ฿0.00')).toBeInTheDocument()
  })

  it('TC-U-1972: create with a taken name shows the field error and an Open link, and stays open', async () => {
    const stub = api([dime])
    stub.on('POST /portfolios', () => {
      throw new ApiError(409, { code: 'portfolio_exists', existingId: 'A', existingName: 'Dime' })
    })
    renderApp('/portfolios', stub)
    await userEvent.click((await screen.findAllByRole('button', { name: 'New portfolio' }))[0] as HTMLElement)
    const dialog = await screen.findByRole('dialog', { name: 'New portfolio' })
    await userEvent.type(within(dialog).getByLabelText('Name'), 'dime')
    await pickCurrency(within(dialog), 'USD')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
    expect(await within(dialog).findByText(/"Dime" already exists\./)).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'Open Dime' })).toHaveAttribute('href', '/portfolios/A')
    expect(screen.getByRole('dialog', { name: 'New portfolio' })).toBeInTheDocument()
    expect(stub.callsTo('POST /portfolios')).toHaveLength(1)
  })

  it('TC-U-3109: creating the first portfolio from the empty page closes the dialog (the dialogs keep their place when the page fills)', async () => {
    let store: PortfolioSummary[] = []
    const stub = api([])
    stub.on('GET /portfolios', () => ({ items: store }))
    stub.on('POST /portfolios', () => {
      store = [pf('n', 'Nova')]
      return store[0]
    })
    renderApp('/portfolios', stub)
    await userEvent.click((await screen.findAllByRole('button', { name: 'New portfolio' }))[0] as HTMLElement)
    const dialog = await screen.findByRole('dialog', { name: 'New portfolio' })
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Nova')
    await pickCurrency(within(dialog), 'USD')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Nova' })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('TC-U-1972: a created portfolio appears and its menu takes focus', async () => {
    let store = [dime]
    const stub = api([])
    stub.on('GET /portfolios', () => ({ items: store }))
    stub.on('POST /portfolios', () => {
      store = [dime, pf('n', 'Nova')]
      return pf('n', 'Nova')
    })
    renderApp('/portfolios', stub)
    await userEvent.click((await screen.findAllByRole('button', { name: 'New portfolio' }))[0] as HTMLElement)
    const dialog = await screen.findByRole('dialog', { name: 'New portfolio' })
    await userEvent.type(within(dialog).getByLabelText('Name'), '  Nova ')
    await pickCurrency(within(dialog), 'USD')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
    expect(stub.callsTo('POST /portfolios')[0]?.body).toEqual({ name: 'Nova', currency: 'USD' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actions for Nova' })).toHaveFocus())
  })

  it('TC-U-1973: Delete is aria-disabled with the reason as description', async () => {
    renderApp('/portfolios', api([dime, pf('x', 'Spare')]))
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Dime' }))
    const del = await screen.findByRole('menuitem', { name: /Delete…/ })
    expect(del).toHaveAttribute('aria-disabled', 'true')
    expect(del).toHaveAccessibleDescription('Move its trades out first (Move all transactions…).')
    await userEvent.keyboard('{Escape}')
  })

  it('TC-U-1973: the only portfolio cannot be deleted', async () => {
    renderApp('/portfolios', api([pf('o', 'Solo')]))
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Solo' }))
    expect(await screen.findByRole('menuitem', { name: /Delete…/ })).toHaveAccessibleDescription('You need at least one portfolio.')
    expect(screen.getByRole('menuitem', { name: /^Move all transactions…/ })).toHaveAccessibleDescription('Create another portfolio first.')
  })

  it('TC-U-1974: delete then Undo restores the portfolio and focuses its menu', async () => {
    let store = [pf('e', 'Empty'), dime]
    const stub = api([])
    stub.on('GET /portfolios', () => ({ items: store }))
    const snapshot = { id: 'e', name: 'Empty', description: null, createdAt: STAMP, updatedAt: STAMP }
    stub.on('DELETE /portfolios/:id', () => {
      store = store.filter((p) => p.id !== 'e')
      return { snapshot }
    })
    stub.on('POST /portfolios/restore', () => {
      store = [pf('e', 'Empty'), dime]
      return pf('e', 'Empty')
    })
    renderApp('/portfolios', stub)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Empty' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Delete…/ }))
    const confirm = await screen.findByRole('alertdialog')
    expect(within(confirm).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Empty' })).not.toBeInTheDocument())
    // The re-read can remove the card before the page raises the toast: wait for it.
    await waitFor(() => expect(vi.mocked(toast).mock.calls.at(-1)?.[0]).toBe('Deleted Empty'))
    const args = vi.mocked(toast).mock.calls.at(-1)
    const action = (args?.[1] as { duration: number; action: { label: string; onClick: () => void } }).action
    expect((args?.[1] as { duration: number }).duration).toBe(5000)
    action.onClick()
    expect(await screen.findByRole('heading', { level: 2, name: 'Empty' })).toBeInTheDocument()
    expect(stub.callsTo('DELETE /portfolios/e')).toHaveLength(1)
    expect(stub.callsTo('POST /portfolios/restore')[0]?.body).toEqual({ entry: snapshot })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actions for Empty' })).toHaveFocus())
  })

  it('TC-U-1975: move all transactions sends the target, toasts and focuses the source menu', async () => {
    const main = pf('m', 'Main', { heldStocks: 2, transactions: 3 })
    const stub = api([dime, main])
    stub.on('POST /portfolios/:id/move', () => ({ moved: 3, stocks: 2 }))
    renderApp('/portfolios', stub)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Main' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Move all transactions…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Move all transactions from Main' })
    await userEvent.click(within(dialog).getByRole('combobox'))
    await userEvent.click(await screen.findByRole('option', { name: 'Dime' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Move' }))
    await waitFor(() => expect(stub.callsTo('POST /portfolios/m/move')).toHaveLength(1))
    expect(stub.callsTo('POST /portfolios/m/move')[0]?.body).toEqual({ to: 'd' })
    expect(toast.success).toHaveBeenCalledWith('Moved 3 trades to Dime')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actions for Main' })).toHaveFocus())
  })
})

describe('portfolio detail', () => {
  const held = (ticker: string, name: string, shares: string, avg: string, currency: 'USD' | 'THB') =>
    makeStock({ id: ticker.toLowerCase(), ticker, name, market: currency === 'USD' ? 'US' : 'TH', portfolios: [{ portfolioId: 'd', shares, averageCost: avg, costCurrency: currency }] })
  const stocks = [held('NVDA', 'NVIDIA Corp.', '10.0000', '152.0000', 'USD'), held('PTT', 'PTT Public', '100.0000', '35.0000', 'THB'), held('MSFT', 'Microsoft Corp.', '10.0000', '310.0000', 'USD')]
  const detailApi = (rate: string | null, list = stocks) => {
    const stub = api([dime, pf('s', 'SBITO')], rate)
    stub.on('GET /stocks', { items: list })
    return stub
  }
  const table = () => screen.getByRole('table')

  it('TC-U-1976: weights are exact, half up; without a rate USD rows show a dash and a note', async () => {
    const two = [stocks[0] as (typeof stocks)[number], stocks[1] as (typeof stocks)[number]]
    const { unmount } = renderApp('/portfolios/d', detailApi('35', two))
    await screen.findByRole('heading', { level: 1, name: 'Dime' })
    const row = (ticker: string) => within(table()).getByRole('row', { name: new RegExp(ticker) })
    expect(within(row('NVDA')).getByText('93.8%')).toBeInTheDocument()
    expect(within(row('PTT')).getByText('6.2%')).toBeInTheDocument()
    unmount()

    renderApp('/portfolios/d', detailApi(null, two))
    await screen.findByRole('heading', { level: 1, name: 'Dime' })
    expect(within(within(table()).getByRole('row', { name: /NVDA/ })).getByText('no weight')).toBeInTheDocument()
    expect(within(within(table()).getByRole('row', { name: /PTT/ })).getByText('100.0%')).toBeInTheDocument()
    expect(screen.getByText('USD rows have no weight: no USD/THB rate.')).toBeInTheDocument()
  })

  it('TC-U-1977: sorting and search happen in the browser, in the address, with no request', async () => {
    const stub = detailApi('35')
    const { router } = renderApp('/portfolios/d', stub)
    await screen.findByRole('heading', { level: 1, name: 'Dime' })
    const before = stub.calls.length
    // A press works out the next sort from what the page last rendered, and the address can change a moment
    // before that render: wait for the header's aria-sort (the rendered state), not only for the address.
    const weightHead = () => within(table()).getByRole('columnheader', { name: /Weight/ })
    await userEvent.click(within(table()).getByRole('button', { name: 'Sort by Weight' }))
    await waitFor(() => expect(router.state.location.search).toBe('?sort=weight'))
    await waitFor(() => expect(weightHead()).toHaveAttribute('aria-sort', 'descending'))
    await userEvent.click(within(table()).getByRole('button', { name: 'Sort by Weight' }))
    await waitFor(() => expect(router.state.location.search).toBe('?sort=weight&dir=asc'))
    await waitFor(() => expect(weightHead()).toHaveAttribute('aria-sort', 'ascending'))
    await userEvent.click(within(table()).getByRole('button', { name: 'Sort by Weight' }))
    await waitFor(() => expect(weightHead()).toHaveAttribute('aria-sort', 'descending'))
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search stocks' }), 'nv')
    await waitFor(() => expect(router.state.location.search).toContain('q=nv'))
    expect(router.state.location.search).toContain('sort=weight')
    const tickers = () => within(table()).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0]?.textContent)
    await waitFor(() => expect(tickers()).toEqual(['NVDA']))
    expect(stub.calls.length).toBe(before)
  })

  it('TC-U-1977: an unknown id is the not-found page', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderApp('/portfolios/zzz', detailApi('35'))
    expect(await screen.findByRole('heading', { name: /not found/i })).toBeInTheDocument()
    spy.mockRestore()
  })
})

describe('sidebar', () => {
  it('TC-U-1978: Portfolios follows Favorites and is current on a portfolio page', async () => {
    renderApp('/portfolios/d', api([dime]))
    await screen.findByRole('heading', { level: 1, name: 'Dime' })
    const nav = within(screen.getByRole('navigation', { name: 'Main' }))
    const names = nav.getAllByRole('link').map((l) => l.textContent)
    expect(names.indexOf('Portfolios')).toBe(names.indexOf('Favorites') + 1)
    expect(nav.getByRole('link', { name: 'Portfolios' })).toHaveAttribute('aria-current', 'page')
  })
})
