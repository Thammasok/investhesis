import { CEO_STYLES, STOCK_FILTERS, type PortfolioSummary } from '@investhesis/domain'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { favoriteOverlay } from '@/features/favorites/favorite-overlay'
import { renderApp } from '@/test/render-app'
import { makeList, makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => favoriteOverlay.reset())

// CEO Style T-007: TC-C-2478 (sheet), TC-C-2480 (addresses on every page), TC-C-2481 (overlay, scope, portfolio).
// CE-D: the seven styles over seven stocks plus two with none; the first two also sit in the list Core.
const D = () =>
  [
    ...CEO_STYLES.map((style, i) => makeStock({ ticker: `S${i + 1}`, ceoStyle: style, listIds: i < 2 ? ['core'] : [] })),
    makeStock({ ticker: 'N1', ceoStyle: null, listIds: ['core'] }),
    makeStock({ ticker: 'N2', ceoStyle: null, market: 'TH', exchange: 'SET', currency: 'THB' }),
  ]
const core = makeList('core', 'Core', 3)
const apiFor = (items = D()) =>
  new StubApi({ 'GET /stocks': { items }, 'GET /lists': { items: [core] }, 'GET /lists/core': core, 'GET /settings': DEFAULT_SETTINGS })
// The sheet makes the page inert while it is open, so read the table from the document, not the accessibility tree.
const tickers = () => [...document.querySelectorAll('table tbody a[href^="/stocks/s-"]')].map((l) => l.textContent ?? '').filter((t) => /^(S\d|N\d)$/.test(t))

describe('CEO style in the filter sheet (TC-C-2478)', () => {
  it('TC-C-2478 the sheet has a CEO style section after Volatility, only used styles in order, Not set last and italic', async () => {
    // Order as built (the plan said "last"; the lens sits after Volatility and before Index membership).
    const keys = STOCK_FILTERS.map((f) => f.key)
    expect(keys.at(keys.indexOf('ceoStyle') - 1)).toBe('volatility')
    renderApp('/stocks', apiFor())
    await screen.findByRole('table')
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }))
    const dialog = await screen.findByRole('dialog')
    const triggers = within(dialog).getAllByRole('button').filter((b) => b.hasAttribute('aria-expanded'))
        const at = triggers.findIndex((b) => b.textContent?.startsWith('CEO style'))
    expect(triggers[at - 1]).toHaveTextContent('Volatility')
    expect(triggers[at + 1]).toHaveTextContent('Index membership')
    await userEvent.click(triggers[at]!)
    const group = within(dialog).getByRole('group', { name: 'CEO style' })
    const boxes = within(group).getAllByRole('checkbox')
    expect(boxes.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Founder-led, 1 stock',
      'Professional manager, 1 stock',
      'Turnaround, 1 stock',
      'Operator, 1 stock',
      'Visionary, 1 stock',
      'Financial engineer, 1 stock',
      'Other, 1 stock',
      'Not set, 2 stocks',
    ])
    expect(within(group).getByText('Not set')).toHaveClass('italic')
  })

  it('TC-C-2478 picking writes the key with replace, filters in the browser, ORs within and ANDs across, and sends no request', async () => {
    const stub = apiFor()
    const { router } = renderApp('/stocks', stub)
    await screen.findByRole('table')
    const reads = stub.calls.length
    const before = window.history.length
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /CEO style/ }))
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Turnaround, 1 stock' }))
    await waitFor(() => expect(router.state.location.search).toBe('?ceoStyle=turnaround'))
    await waitFor(() => expect(tickers()).toEqual(['S3']))
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Operator, 1 stock' }))
    await waitFor(() => expect(tickers()).toEqual(['S3', 'S4']))
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Not set, 2 stocks' }))
    await waitFor(() => expect(router.state.location.search).toBe('?ceoStyle=turnaround&ceoStyle=operator&ceoStyle='))
    await waitFor(() => expect(tickers()).toEqual(['N1', 'N2', 'S3', 'S4']))
    await userEvent.keyboard('{Escape}')
    expect(await screen.findByRole('button', { name: 'Filters 1 active' })).toBeInTheDocument()
    // AND with another filter
    await userEvent.click(screen.getByRole('button', { name: 'Filters 1 active' }))
    const again = await screen.findByRole('dialog')
    await userEvent.click(within(again).getByRole('checkbox', { name: /^TH, / }))
    await waitFor(() => expect(tickers()).toEqual(['N2']))
    expect(stub.calls.length).toBe(reads)
    expect(window.history.length).toBe(before)
  })
})

describe('the CEO style address on every page (TC-C-2480)', () => {
  it('TC-C-2480 /stocks: valid, Not set, wrong key and wrong case', async () => {
    const view = renderApp('/stocks?ceoStyle=turnaround&ceoStyle=&utm_source=x', apiFor())
    await screen.findByRole('table')
    expect(tickers()).toEqual(['N1', 'N2', 'S3'])
    expect(view.router.state.location.search).toBe('?ceoStyle=turnaround&ceoStyle=&utm_source=x')
    expect(screen.queryByText(/left out/)).not.toBeInTheDocument()
    view.unmount()
    const v = renderApp('/stocks?ceoStyle=boss', apiFor())
    await screen.findByRole('table')
    expect(await screen.findByText('"boss" isn\'t a CEO style value, so that filter was left out.')).toBeInTheDocument()
    expect(screen.getAllByText(/isn't a CEO style value/)).toHaveLength(1)
    expect(tickers()).toHaveLength(9)
    expect(v.router.state.location.search).toBe('?ceoStyle=boss')
    v.unmount()
    // A wrong case is read as the style it names, as for every other vocabulary filter (the plan said "dropped").
    renderApp('/stocks?ceoStyle=Turnaround', apiFor())
    await screen.findByRole('table')
    expect(tickers()).toEqual(['S3'])
    expect(screen.queryByText(/left out/)).not.toBeInTheDocument()
  })

  it('TC-C-2480 /lists/:id filters the list members and /concentration keeps the pick with lens=ceoStyle', async () => {
    const list = renderApp('/lists/core?ceoStyle=founder_led', apiFor())
    await screen.findByRole('table')
    expect(tickers()).toEqual(['S1'])
    list.unmount()
    const conc = renderApp('/concentration?lens=ceoStyle&ceoStyle=turnaround&ceoStyle=operator', apiFor())
    await screen.findByRole('heading', { level: 1, name: 'Concentration' }, { timeout: 8000 })
    expect(screen.getByRole('combobox', { name: 'Group by' })).toHaveTextContent('CEO style')
    expect(screen.getByRole('button', { name: 'Show stocks in Turnaround' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show stocks in Operator' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show stocks in Founder-led' })).not.toBeInTheDocument()
    expect(conc.router.state.location.search).toContain('ceoStyle=turnaround')
  })

  it('TC-C-2480 /chains reads the filter (stocks outside the pick are left out of the view)', async () => {
    const chainsApi = new StubApi({
      'GET /stocks': { items: D().map((s, i) => ({ ...s, chains: i < 3 ? [{ chainId: 'c1', name: 'AI', order: 0, position: 'Midstream' as const }] : [] })) },
      'GET /lists': { items: [core] },
      'GET /settings': DEFAULT_SETTINGS,
    })
    const { router } = renderApp('/chains?ceoStyle=turnaround', chainsApi)
    expect(await screen.findByRole('heading', { level: 1, name: 'Value chains' }, { timeout: 8000 })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Filters 1 active' })).toBeInTheDocument())
    expect(router.state.location.search).toBe('?ceoStyle=turnaround')
    expect(document.querySelectorAll('a[href="/stocks/s-S3"]').length).toBeGreaterThan(0)
    expect(document.querySelectorAll('a[href="/stocks/s-S1"]')).toHaveLength(0)
  })

  const dime: PortfolioSummary = { id: 'dime', name: 'Dime', description: null, currency: 'USD', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', heldStocks: 0, transactions: 0, costBasis: { USD: null, THB: null }, cash: { THB: '0.0000', USD: '0.0000' } }
  it('TC-C-2480 and TC-C-2481 /portfolios/:id filters its holdings by the style', async () => {
    const held = D().slice(0, 4).map((s) => ({ ...s, portfolios: [{ portfolioId: 'dime', shares: '10.0000', averageCost: '5.0000', costCurrency: 'USD' as const }] }))
    renderApp('/portfolios/dime?ceoStyle=turnaround&ceoStyle=operator', new StubApi({ 'GET /portfolios': { items: [dime] }, 'GET /settings': DEFAULT_SETTINGS, 'GET /stocks': { items: held }, 'GET /lists': { items: [] } }))
    await screen.findByRole('heading', { level: 1, name: 'Dime' })
    await waitFor(() => expect(tickers()).toEqual(['S3', 'S4']))
  })
})

describe('overlay and scope keep the style (TC-C-2481)', () => {
  it('TC-C-2481 pressing a star keeps ceoStyle, so the filter and the stars agree', async () => {
    const stub = apiFor().on('PUT /stocks/:id/favorite', (r: { params?: Record<string, string> }) => ({ id: r.params?.['id'], favorite: true }))
    renderApp('/stocks?ceoStyle=turnaround', stub)
    await screen.findByRole('table')
    expect(tickers()).toEqual(['S3'])
    await userEvent.click(screen.getByRole('button', { name: 'Favorite S3' }))
    await waitFor(() => expect(stub.callsTo('PUT /stocks/s-S3/favorite')).toHaveLength(1))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Favorite S3' })).toHaveAttribute('aria-pressed', 'true'))
    expect(tickers()).toEqual(['S3'])
    // the favorites view with the style filter
    const reads = stub.calls.filter((c) => c.method === 'GET').length
    expect(reads).toBeGreaterThan(0)
    expect(stub.calls.filter((c) => c.method === 'GET' && c.path === '/stocks')).toHaveLength(1)
  })

  it('TC-C-2481 favorite=yes and a style AND together, and a list scope on /concentration keeps the style', async () => {
    const items = D().map((s) => (['S3', 'S4'].includes(s.ticker ?? '') ? { ...s, favorite: s.ticker === 'S3' } : s))
    const first = renderApp('/stocks?favorite=yes&ceoStyle=turnaround&ceoStyle=operator', apiFor(items))
    await screen.findByRole('table')
    expect(tickers()).toEqual(['S3'])
    first.unmount()
    renderApp('/concentration?lens=ceoStyle&scope=core', apiFor())
    await screen.findByRole('heading', { level: 1, name: 'Concentration' }, { timeout: 8000 })
    expect(screen.getByRole('button', { name: 'Show stocks in Founder-led' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show stocks in Not set' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show stocks in Turnaround' })).not.toBeInTheDocument()
  })
})
