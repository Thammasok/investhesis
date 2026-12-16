import type { PortfolioSummary } from '@investhesis/domain'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// Portfolios v1.0 T-010: TC-C-1900..1902, 1908..1910, 1912..1914, 1934, 1938 (dataset PF-A shape).
const STAMP = '2026-01-01T00:00:00.000Z'
const pf = (id: string, name: string, extra: Partial<PortfolioSummary> = {}): PortfolioSummary => ({
  id, name, description: null, currency: null, createdAt: STAMP, updatedAt: STAMP, heldStocks: 0, transactions: 0, costBasis: { USD: null, THB: null }, cash: { THB: '0.0000', USD: '0.0000' }, ...extra,
})
const dime = pf('dime', 'Dime', { heldStocks: 2, transactions: 5, costBasis: { USD: '1000.00', THB: '3500.00' } })
const sbito = pf('sbito', 'SBITO', { heldStocks: 1, transactions: 1 })
const empty = pf('empty', 'Empty')
const row = (portfolioId: string, shares: string, avg: string) => ({ portfolioId, shares, averageCost: avg, costCurrency: 'USD' as const })
const stocks = () => [
  makeStock({ id: 'nvda', ticker: 'NVDA', gicsSector: 'Information Technology', holding: { shares: '15.0000', averageCost: '101.3333', costCurrency: 'USD' }, portfolios: [row('dime', '10.0000', '100.0000'), row('sbito', '5.0000', '104.0000')] }),
  makeStock({ id: 'aapl', ticker: 'AAPL', gicsSector: 'Information Technology', holding: { shares: '3.0000', averageCost: '10.0000', costCurrency: 'USD' }, portfolios: [row('dime', '3.0000', '10.0000')] }),
  makeStock({ id: 'jnj', ticker: 'JNJ', gicsSector: 'Health Care' }),
]
const api = (portfolios: PortfolioSummary[] = [dime, sbito, empty], rate: string | null = '35') =>
  new StubApi({
    'GET /portfolios': { items: portfolios },
    'GET /settings': { ...DEFAULT_SETTINGS, usdThbRate: rate },
    'GET /stocks': { items: stocks() },
    'GET /lists': { items: [] },
    'GET /chains': { chains: [], items: [] },
    'GET /relations': { items: [] },
  })

describe('TC-C-1900..1902 the cards', () => {
  it('TC-C-1900 cards in name order with counts, both bases and a View link', async () => {
    renderApp('/portfolios', api([dime, empty, sbito]))
    await screen.findByRole('heading', { level: 1, name: 'Portfolios' })
    // The Overview section above the cards has its own h2 and figures: the cards are the list.
    const cards = within(screen.getByRole('list', { name: 'Portfolios' }))
    expect(cards.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Dime', 'Empty', 'SBITO'])
    expect(cards.getByText('$1,000.00')).toBeInTheDocument()
    expect(cards.getByText('฿3,500.00')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^View\s*Dime$/ })).toHaveAttribute('href', '/portfolios/dime')
  })

  it('TC-C-1901 without a rate the converted total leaves USD out and says so', async () => {
    renderApp('/portfolios', api([dime], null))
    await screen.findByRole('heading', { level: 1, name: 'Portfolios' })
    expect(screen.queryByText(/≈/)).not.toBeInTheDocument()
    expect(screen.getAllByText(/USD not converted/).length).toBeGreaterThan(0)
  })

  it('TC-C-1902 at 50 portfolios New portfolio is aria-disabled with the limit note', async () => {
    const many = Array.from({ length: 50 }, (_, i) => pf(`p${i}`, `P${String(i).padStart(2, '0')}`))
    renderApp('/portfolios', api(many))
    await screen.findByRole('heading', { level: 1, name: 'Portfolios' })
    const buttons = screen.getAllByRole('button', { name: 'New portfolio' })
    expect(buttons[0]).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getAllByText(/50/).length).toBeGreaterThan(0)
  })
})

describe('TC-C-1908..1910 scope', () => {
  const open = async (search = '') => {
    const stub = api()
    const view = renderApp(`/concentration${search}`, stub)
    await screen.findByRole('heading', { level: 1, name: 'Concentration' }, { timeout: 8000 })
    return { ...view, stub }
  }

  it('TC-C-1908 Scope has a Portfolios group with counts; picking writes the address and sends no request', async () => {
    const { router, stub } = await open()
    await userEvent.click(screen.getByRole('combobox', { name: 'Scope' }))
    const options = (await screen.findAllByRole('option')).map((o) => o.textContent)
    expect(options).toContain('Dime (2)')
    expect(options).toContain('SBITO (1)')
    const before = stub.calls.length
    await userEvent.click(screen.getByRole('option', { name: 'Dime (2)' }))
    await waitFor(() => expect(router.state.location.search).toContain('scope=portfolio%3Adime'))
    expect(stub.calls.length).toBe(before)
  })

  it('TC-C-1909 a portfolio scope counts the stock at that portfolio only', async () => {
    await open('?scope=portfolio:sbito&measure=value')
    expect(screen.getByRole('combobox', { name: 'Scope' })).toHaveTextContent('SBITO (1)')
    // NVDA is the only stock there: 5 shares x 104 = 520 USD at cost, not 15 x 101.3333 = 1520.
    await waitFor(() => expect(screen.getAllByText(/18,200/).length).toBeGreaterThan(0))
    expect(screen.queryByText(/53,200/)).not.toBeInTheDocument()
  })

  it('TC-C-1910 an unknown portfolio scope falls back to all stocks with one note and an untouched address', async () => {
    const { router } = await open('?scope=portfolio:gone')
    expect(screen.getByRole('combobox', { name: 'Scope' })).toHaveTextContent('All stocks (3)')
    expect(router.state.location.search).toBe('?scope=portfolio:gone')
    expect(screen.getAllByRole('status').length + screen.queryAllByText(/not (found|in)|no longer/i).length).toBeGreaterThan(0)
  })
})

describe('TC-C-1912..1914 the portfolio filter', () => {
  it('TC-C-1912 the Filters sheet has a Portfolio section with counts and "Not held" last', async () => {
    renderApp('/stocks', api())
    await screen.findByRole('heading', { level: 1, name: 'Stocks' })
    await userEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    const sheet = await screen.findByRole('dialog')
    await userEvent.click(within(sheet).getByRole('button', { name: /^Portfolio/ }))
    const group = await within(sheet).findByRole('group', { name: 'Portfolio' })
    const names = within(group).getAllByRole('checkbox').map((c) => c.getAttribute('aria-label'))
    expect(names[0]).toBe('Dime, 2 stocks')
    expect(names).toContain('SBITO, 1 stock')
    expect(names.at(-1)).toBe('Not held in any portfolio, 1 stock')
    expect(within(group).getByText('Not held in any portfolio')).toHaveClass('italic')
  })

  it('TC-C-1913 the address applies a known id and Not held, and drops an unknown one with one note', async () => {
    const { router } = renderApp('/stocks?portfolio=sbito&portfolio=&portfolio=gone', api())
    await screen.findByRole('heading', { level: 1, name: 'Stocks' })
    const table = await screen.findByRole('table')
    await waitFor(() => expect(within(table).getAllByRole('row').length).toBe(3))
    expect(within(table).getByText('NVDA')).toBeInTheDocument()
    expect(within(table).getByText('JNJ')).toBeInTheDocument()
    expect(within(table).queryByText('AAPL')).not.toBeInTheDocument()
    expect(router.state.location.search).toBe('?portfolio=sbito&portfolio=&portfolio=gone')
  })

  it('TC-U-1965 an unknown portfolio id is dropped with one note, the address is not rewritten and every stock shows', async () => {
    const { router } = renderApp('/stocks?portfolio=zzz', api())
    await screen.findByRole('heading', { level: 1, name: 'Stocks' })
    const table = await screen.findByRole('table')
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(4))
    expect(screen.getAllByText(/"zzz" isn't one of your portfolios/)).toHaveLength(1)
    expect(router.state.location.search).toBe('?portfolio=zzz')
  })

  it.each(['/lists/l1', '/concentration', '/chains', '/portfolios/dime'])('TC-C-1914 %s has the Portfolio section', async (path) => {
    const stub = api()
    stub.on('GET /stocks', { items: stocks().map((x) => ({ ...x, listIds: ['l1'] })) })
    stub.on('GET /lists/l1', { id: 'l1', name: 'L', stockCount: 3, createdAt: STAMP, updatedAt: STAMP })
    renderApp(path, stub)
    await screen.findByRole('button', { name: /^Filters/ }, { timeout: 8000 })
    await userEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    const sheet = await screen.findByRole('dialog')
    await userEvent.click(within(sheet).getByRole('button', { name: /^Portfolio/ }))
    expect(await within(sheet).findByRole('group', { name: 'Portfolio' })).toBeInTheDocument()
  })
})

describe('TC-C-1934 and TC-C-1938', () => {
  it('TC-C-1934 a name and description that look like markup are shown as text', async () => {
    const evil = pf('evil', '<img src=x onerror=alert(1)>', { description: '**bold** <b>x</b>' })
    const { container } = renderApp('/portfolios', api([evil, dime]))
    await screen.findByRole('heading', { level: 1, name: 'Portfolios' })
    expect(screen.getByRole('heading', { level: 2, name: '<img src=x onerror=alert(1)>' })).toBeInTheDocument()
    expect(screen.getByText('**bold** <b>x</b>')).toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('b')).toBeNull()
  })

  it('TC-C-1938 an unknown portfolio id is the not-found page', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderApp('/portfolios/unknown', api())
    expect(await screen.findByRole('heading', { name: /not found/i })).toBeInTheDocument()
    spy.mockRestore()
  })
})
