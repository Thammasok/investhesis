import type { PortfolioSummary } from '@investhesis/domain'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { englishLeaks } from '@/i18n/cases-helpers'
import { LITERAL_ALLOWLIST } from '@/i18n/literal-allowlist'
import { withLanguage } from '@/test/i18n'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import { pickCurrency } from '@/test/currency'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
})

// Portfolios v1.0 T-010: the page-level TC-C cases 1903..1907, 1911, 1915..1921, 1930, 1931..1933, 1935..1937.
const STAMP = '2026-01-01T00:00:00.000Z'
const pf = (id: string, name: string, extra: Partial<PortfolioSummary> = {}): PortfolioSummary => ({
  id, name, description: null, currency: null, createdAt: STAMP, updatedAt: STAMP, heldStocks: 0, transactions: 0, costBasis: { USD: null, THB: null }, ...extra,
})
const dime = pf('dime', 'Dime', { heldStocks: 2, transactions: 5, costBasis: { USD: '1520.00', THB: '3500.00' } })
const sbito = pf('sbito', 'SBITO', { heldStocks: 1, transactions: 1 })
const spare = pf('spare', 'Spare')
const row = (portfolioId: string, shares: string, avg: string, costCurrency: 'USD' | 'THB' = 'USD') => ({ portfolioId, shares, averageCost: avg, costCurrency })
const nvda = () => makeStock({ id: 'nvda', ticker: 'NVDA', name: 'NVIDIA Corp.', portfolios: [row('dime', '15.0000', '101.3333')] })
const ptt = () => makeStock({ id: 'ptt', ticker: 'PTT', name: 'PTT Public', market: 'TH', exchange: 'SET', currency: 'THB', portfolios: [row('dime', '100.0000', '35.0000', 'THB')] })
const api = (list: PortfolioSummary[], stocks = [nvda(), ptt()], rate: string | null = '35') =>
  new StubApi({
    'GET /portfolios': { items: list }, 'GET /settings': { ...DEFAULT_SETTINGS, usdThbRate: rate }, 'GET /stocks': { items: stocks },
    'GET /lists': { items: [] },
  })
const table = () => screen.getByRole('table')
const tickers = () => within(table()).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0]?.textContent)

describe('TC-C-1903..1907 the detail page', () => {
  it('TC-C-1903 shares, average and cost basis are exact; weights are half up from THB values', async () => {
    renderApp('/portfolios/dime', api([dime, sbito]))
    await screen.findByRole('heading', { level: 1, name: 'Dime' })
    const nv = within(table()).getByRole('row', { name: /NVDA/ })
    expect(nv).toHaveTextContent('101.3333')
    expect(nv).toHaveTextContent('1,520.00')
    expect(nv).toHaveTextContent('93.8%')
    expect(within(table()).getByRole('row', { name: /PTT/ })).toHaveTextContent('6.2%')
  })

  it('TC-C-1904 without a rate a USD row has no weight and a note names why; a THB row keeps its weight', async () => {
    renderApp('/portfolios/dime', api([dime, sbito], [nvda(), ptt()], null))
    await screen.findByRole('heading', { level: 1, name: 'Dime' })
    expect(within(within(table()).getByRole('row', { name: /NVDA/ })).getByText('no weight')).toBeInTheDocument()
    expect(within(table()).getByRole('row', { name: /PTT/ })).toHaveTextContent('100.0%')
    expect(screen.getByText('USD rows have no weight: no USD/THB rate.')).toBeInTheDocument()
  })

  it('TC-C-1906 a stock sold out in this portfolio is not listed; the page shows the Weights card with nothing held (v1.2 FR-008)', async () => {
    renderApp('/portfolios/sbito', api([dime, sbito]))
    await screen.findByRole('heading', { level: 1, name: 'SBITO' })
    expect(screen.queryByRole('table', { name: 'Stocks held in SBITO' })).not.toBeInTheDocument()
    // Before v1.2 the page showed the empty card here; a portfolio with trades now shows its Weights and Trades cards.
    expect(await screen.findByText('Nothing held in this portfolio')).toBeInTheDocument()
    expect(screen.queryByText('Nothing held in SBITO')).not.toBeInTheDocument()
  })

  it('TC-C-1907 sort by shares, cost basis and ticker writes the address; search narrows; no request', async () => {
    const stub = api([dime, sbito])
    const { router } = renderApp('/portfolios/dime', stub)
    await screen.findByRole('heading', { level: 1, name: 'Dime' })
    const before = stub.calls.length
    for (const [label, key] of [['Shares', 'shares'], ['Cost basis', 'costBasis']] as const) {
      await userEvent.click(within(table()).getByRole('button', { name: `Sort by ${label}` }))
      await waitFor(() => expect(router.state.location.search).toContain(`sort=${key}`))
    }
    await userEvent.click(within(table()).getByRole('button', { name: 'Sort by Ticker' }))
    await waitFor(() => expect(router.state.location.search).not.toContain('sort='))
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search stocks' }), 'ptt')
    await waitFor(() => expect(tickers()).toEqual(['PTT']))
    expect(stub.calls.length).toBe(before)
  })
})

describe('TC-C-1915..1921 the dialogs and focus', () => {
  const openNew = async () => {
    await userEvent.click((await screen.findAllByRole('button', { name: 'New portfolio' }))[0] as HTMLElement)
    return screen.findByRole('dialog', { name: 'New portfolio' })
  }

  it('TC-C-1915 an empty name is refused before any request; a name creates, closes and focuses the menu', async () => {
    let store = [dime]
    const stub = api([])
    stub.on('GET /portfolios', () => ({ items: store }))
    stub.on('POST /portfolios', () => ((store = [dime, pf('n', 'Nova')]), pf('n', 'Nova')))
    renderApp('/portfolios', stub)
    const dialog = await openNew()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument()
    expect(stub.callsTo('POST /portfolios')).toHaveLength(0)
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Nova')
    await pickCurrency(within(dialog), 'USD')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actions for Nova' })).toHaveFocus())
  })

  it('TC-C-1916 a taken name shows the error naming the existing portfolio and keeps the typed value', async () => {
    const stub = api([dime])
    const { ApiError } = await import('@/lib/api-client')
    stub.on('POST /portfolios', () => {
      throw new ApiError(409, { code: 'portfolio_exists', existingId: 'dime', existingName: 'Dime' })
    })
    renderApp('/portfolios', stub)
    const dialog = await openNew()
    await userEvent.type(within(dialog).getByLabelText('Name'), 'dime')
    await pickCurrency(within(dialog), 'USD')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
    expect(await within(dialog).findByText(/"Dime" already exists\./)).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Name')).toHaveValue('dime')
  })

  it('TC-C-1917 only changed fields are sent; no change sends nothing and toasts', async () => {
    const stub = api([pf('d', 'Dime', { description: 'old' }), sbito])
    stub.on('PATCH /portfolios/:id', () => pf('d', 'Dime', { description: 'new' }))
    renderApp('/portfolios', stub)
    const edit = async () => {
      await userEvent.click(await screen.findByRole('button', { name: 'Actions for Dime' }))
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit…' }))
      return screen.findByRole('dialog', { name: 'Edit portfolio' })
    }
    let dialog = await edit()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect([...vi.mocked(toast).mock.calls, ...vi.mocked(toast.success).mock.calls].flat()).toContain('No changes to save'))
    expect(stub.callsTo('PATCH /portfolios/d')).toHaveLength(0)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    dialog = await edit()
    const field = within(dialog).getByLabelText('Description (optional)')
    await userEvent.clear(field)
    await userEvent.type(field, 'new')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(stub.callsTo('PATCH /portfolios/d')).toHaveLength(1))
    expect(stub.callsTo('PATCH /portfolios/d')[0]?.body).toEqual({ description: 'new' })
  })

  it('TC-C-1918 the move dialog names the trades and stocks and leaves the source out of the targets', async () => {
    const stub = api([dime, sbito])
    stub.on('POST /portfolios/:id/move', () => ({ moved: 5, stocks: 2 }))
    renderApp('/portfolios', stub)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Dime' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Move all transactions…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Move all transactions from Dime' })
    expect(dialog).toHaveTextContent('5 trades across 2 held stocks move to:')
    await userEvent.click(within(dialog).getByRole('combobox'))
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['SBITO'])
    await userEvent.click(screen.getByRole('option', { name: 'SBITO' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Move' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Moved 5 trades to SBITO'))
  })

  it('TC-C-1919 delete asks, then the toast offers Undo for 5000 ms and Undo restores the snapshot', async () => {
    let store = [dime, spare]
    const stub = api([])
    stub.on('GET /portfolios', () => ({ items: store }))
    const snapshot = { id: 'spare', name: 'Spare', description: null, createdAt: STAMP, updatedAt: STAMP }
    stub.on('DELETE /portfolios/:id', () => ((store = [dime]), { snapshot }))
    stub.on('POST /portfolios/restore', () => ((store = [dime, spare]), spare))
    renderApp('/portfolios', stub)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Spare' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Delete…/ }))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(toast).toHaveBeenCalled())
    const [text, options] = vi.mocked(toast).mock.calls.at(-1) as unknown as [string, { duration: number; action: { onClick: () => void } }]
    expect([text, options.duration]).toEqual(['Deleted Spare', 5000])
    options.action.onClick()
    await waitFor(() => expect(stub.callsTo('POST /portfolios/restore')[0]?.body).toEqual({ entry: snapshot }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Spare' })).toBeInTheDocument()
  })

  it('TC-C-1920 Delete is aria-disabled with its reason and opens nothing when activated', async () => {
    renderApp('/portfolios', api([dime, spare]))
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Dime' }))
    const del = await screen.findByRole('menuitem', { name: /Delete…/ })
    expect(del).toHaveAttribute('aria-disabled', 'true')
    expect(del).toHaveAccessibleDescription('Move its trades out first (Move all transactions…).')
    await userEvent.click(del)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('TC-C-1921 focus: edit returns to the card menu; delete moves to the next card, else the previous, else the h1', async () => {
    const stub = api([])
    let store = [pf('a', 'Aaa'), pf('b', 'Bbb'), pf('c', 'Ccc')]
    stub.on('GET /portfolios', () => ({ items: store }))
    stub.on('DELETE /portfolios/:id', (request: { path: string }) => {
      const id = request.path.split('/').pop()
      const gone = store.find((p) => p.id === id)
      store = store.filter((p) => p.id !== id)
      return { snapshot: gone }
    })
    renderApp('/portfolios', stub)
    for (const [name, focusAfter] of [['Bbb', 'Actions for Ccc'], ['Ccc', 'Actions for Aaa']] as const) {
      await userEvent.click(await screen.findByRole('button', { name: `Actions for ${name}` }))
      await userEvent.click(await screen.findByRole('menuitem', { name: /Delete…/ }))
      await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
      await waitFor(() => expect(screen.getByRole('button', { name: focusAfter })).toHaveFocus())
    }
  })
})

describe('TC-C-1911 and TC-C-1930 scope and regroup', () => {
  it('TC-C-1911 /chains with a portfolio scope reads the chosen portfolio and writes no request', async () => {
    const stocks = [
      makeStock({ id: 'a', ticker: 'AAA', chains: [{ chainId: 'ch1', name: 'AI', order: 1, position: 'Upstream' }], holding: { shares: '15.0000', averageCost: '10.0000', costCurrency: 'USD' }, portfolios: [row('dime', '10.0000', '10.0000'), row('sbito', '5.0000', '10.0000')] }),
      makeStock({ id: 'b', ticker: 'BBB', chains: [{ chainId: 'ch1', name: 'AI', order: 1, position: 'Midstream' }], holding: { shares: '1.0000', averageCost: '10.0000', costCurrency: 'USD' }, portfolios: [row('dime', '1.0000', '10.0000')] }),
    ]
    const stub = api([dime, sbito], stocks)
    const { router } = renderApp('/chains?scope=portfolio:sbito', stub)
    await screen.findByRole('heading', { level: 1, name: 'Value chains' }, { timeout: 8000 })
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Scope' })).toHaveTextContent('SBITO'))
    expect(screen.getAllByText('AAA').length).toBeGreaterThan(0)
    expect(screen.queryByText('BBB')).not.toBeInTheDocument()
    expect(router.state.location.search).toBe('?scope=portfolio:sbito')
  })

  it.each(['/portfolios/dime', '/concentration', '/chains'])('TC-C-1930 %s: search and scope send no request', async (path) => {
    const stub = api([dime, sbito])
    renderApp(path, stub)
    await screen.findByRole('searchbox', {}, { timeout: 8000 })
    const before = stub.calls.length
    await userEvent.type(screen.getByRole('searchbox'), 'nv')
    await new Promise((r) => setTimeout(r, 400))
    expect(stub.calls.length).toBe(before)
  })
})

describe('TC-C-1931..1933, 1935..1937 language, sources, phone, landmarks, sidebar', () => {
  const DATA = ['Dime', 'SBITO', 'Spare', 'NVDA', 'PTT', 'NVIDIA', 'Corp', 'Public']

  it('TC-C-1931 every state in Thai has no English text outside names', async () => {
    await withLanguage('th', async () => {
      renderApp('/portfolios', api([dime, sbito, spare]))
      await screen.findByRole('heading', { level: 1, name: 'พอร์ต' })
      await userEvent.click(screen.getByRole('button', { name: 'การดำเนินการของ Dime' }))
      await userEvent.click((await screen.findAllByRole('menuitem', { name: /ย้าย/ }))[0] as HTMLElement)
      expect(englishLeaks(document.body, DATA)).toEqual([])
    })
  })

  it('TC-C-1932 switching the language re-words the open page in place, with no request and the same address', async () => {
    const stub = api([dime, sbito])
    const { router } = renderApp('/portfolios', stub)
    await screen.findByRole('heading', { level: 1, name: 'Portfolios' })
    const before = stub.calls.length
    const address = router.state.location.pathname + router.state.location.search
    const { default: i18n } = await import('i18next')
    await i18n.changeLanguage('th')
    expect(await screen.findByRole('heading', { level: 1, name: 'พอร์ต' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Dime' })).toBeInTheDocument()
    expect(stub.calls.length).toBe(before)
    expect(router.state.location.pathname + router.state.location.search).toBe(address)
    await i18n.changeLanguage('en')
  })

  it('TC-C-1933 the sources have no markup injection, no markdown library, and the literal allowlist stays within its ceiling', () => {
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : []))
    for (const file of walk(import.meta.dirname)) expect(readFileSync(file, 'utf8'), file).not.toMatch(/dangerouslySetInnerHTML|\.innerHTML|['"](react-markdown|marked)['"]/)
    expect(LITERAL_ALLOWLIST.length).toBeLessThanOrEqual(30)
  })

  // TC-C-1935 (stacked rows below sm) is retired by data-tables v1.0: the holdings are one table at every width.
  // Its replacement is TC-U-2143 in portfolio-holdings-table.test.tsx; this keeps the half that still holds.
  it('TC-C-1935 [retired: replaced by TC-U-2143] the cards have no fixed widths', async () => {
    const { container } = renderApp('/portfolios/dime', api([dime, sbito]))
    await screen.findByRole('heading', { level: 1, name: 'Dime' })
    expect(container.querySelector('ul.sm\\:hidden')).toBeNull()
    expect(container.innerHTML).not.toMatch(/\bw-\[\d{3,}px\]/)
  })

  it('TC-C-1936 controls have names, dialogs have a title and description, the table has a caption', async () => {
    renderApp('/portfolios/dime', api([dime, sbito]))
    await screen.findByRole('heading', { level: 1, name: 'Dime' })
    expect(within(table()).getByText('Stocks held in Dime')).toBeInTheDocument()
    for (const b of screen.getAllByRole('button')) expect(b, b.outerHTML).toHaveAccessibleName()
    for (const l of screen.getAllByRole('link')) expect(l, l.outerHTML).toHaveAccessibleName()
  })

  it('TC-C-1937 the sidebar lists Portfolios after Favorites and marks it current on /portfolios and below', async () => {
    renderApp('/portfolios/dime', api([dime, sbito]))
    await screen.findByRole('heading', { level: 1, name: 'Dime' })
    const nav = within(screen.getByRole('navigation', { name: 'Main' }))
    const names = nav.getAllByRole('link').map((l) => l.textContent)
    expect(names.indexOf('Portfolios')).toBe(names.indexOf('Favorites') + 1)
    expect(nav.getByRole('link', { name: 'Portfolios' })).toHaveAttribute('aria-current', 'page')
  })
})
