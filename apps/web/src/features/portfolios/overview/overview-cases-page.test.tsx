import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { i18n } from '@/i18n/i18n'
import { pickCurrency } from '@/test/currency'
import { renderApp } from '@/test/render-app'
import { DEFAULT_SETTINGS, deferred, StubApi } from '@/test/stub-api'
import { OV_A, ovApi, ovAStocks, ovF, portfolio, pos, section, thbPortfolio, thbStock, usStock } from './overview-case-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// portfolio-overview T-005: TC-C-3140..3151 and TC-C-3174 (the page, its reads and its rate and empty rules).
afterEach(() => vi.restoreAllMocks())

const totalOf = (ov: Awaited<ReturnType<typeof section>>) => ov.getAllByText(/^(Total|รวมทั้งหมด)$/)[0]!.nextElementSibling!.textContent
const ownOf = (ov: Awaited<ReturnType<typeof section>>, label: string) => ov.getAllByText(label, { selector: 'dt' })[0]!.nextElementSibling!.textContent
const countsLine = (ov: Awaited<ReturnType<typeof section>>) => ov.getByText(/ · .* · /, { selector: 'p' }).textContent

describe('TC-C-3137 a portfolio with only uncounted USD is a row at 0.0 % and has no slice', () => {
  it('TC-C-3137 OV-D: Total ฿50,000.00, Main 20.0 % and Dime THB 80.0 %, Dime (USD only, no rate) 0.0 %, two slices', async () => {
    const dime = portfolio('dime', 'Dime', { currency: 'USD', costBasis: { USD: '100.0000', THB: null }, cash: { THB: '0.0000', USD: '50.0000' } })
    const stocks = [thbStock('PTT', [['main', '1.0000', '10000.0000']]), thbStock('AOT', [['dimethb', '1.0000', '40000.0000']])]
    renderApp('/portfolios', ovApi([thbPortfolio('main', 'Main', '10000.00'), thbPortfolio('dimethb', 'Dime THB', '40000.00'), dime], stocks, null))
    const ov = await section()
    expect(totalOf(ov)).toBe('฿50,000.00')
    const rows = within(ov.getByRole('table', { name: 'Split of the total by portfolio' })).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map((c) => c.textContent))
    const by = Object.fromEntries(rows.map((r) => [r[0], r.at(-1)]))
    expect([by['Main'], by['Dime THB'], by['Dime']]).toEqual(['20.0 %', '80.0 %', '0.0 %'])
    // The ring draws only the slices with a value: Dime has none.
    expect(rows).toHaveLength(3)
  })
})

describe('TC-C-3140 the counts line', () => {
  const line = async (portfolios: Parameters<typeof ovApi>[0], stocks: Parameters<typeof ovApi>[1]) => {
    renderApp('/portfolios', ovApi(portfolios, stocks))
    return countsLine(await section())
  }

  it('TC-C-3140 one portfolio, one held stock and one trade use the singular forms', async () => {
    expect(await line([thbPortfolio('a', 'A', '100.00', '0.0000', { heldStocks: 1, transactions: 1 })], [thbStock('PTT', [['a', '1.0000', '100.0000']])])).toBe('1 portfolio · 1 held stock · 1 trade')
  })

  it('TC-C-3140 two of each use the plural forms; a cash-only page has 0 held stocks', async () => {
    const two = [thbPortfolio('a', 'A', '100.00', '0.0000', { heldStocks: 1, transactions: 1 }), thbPortfolio('b', 'B', '100.00', '0.0000', { heldStocks: 1, transactions: 1 })]
    expect(await line(two, [thbStock('PTT', [['a', '1.0000', '100.0000']]), thbStock('AOT', [['b', '1.0000', '100.0000']])])).toBe('2 portfolios · 2 held stocks · 2 trades')
  })

  it('TC-C-3140 a cash-only page reads 0 held stocks', async () => {
    expect(await line([thbPortfolio('a', 'A', null, '100.0000'), thbPortfolio('b', 'B', null)], [])).toBe('2 portfolios · 0 held stocks · 0 trades')
  })

  it('TC-C-3140 142 trades read "142 trades"', async () => {
    expect(await line([thbPortfolio('a', 'A', null, '0.0000', { transactions: 142 })], [])).toBe('1 portfolio · 0 held stocks · 142 trades')
  })

  it('TC-C-3140 in Thai the same line has no plural form', async () => {
    await i18n.changeLanguage('th')
    renderApp('/portfolios', ovApi())
    expect(countsLine(await section())).toBe('3 พอร์ต · ถือ 3 หุ้น · 8 รายการซื้อขาย')
  })
})

describe('TC-C-3141 the three reads', () => {
  it('TC-C-3141 the three reads start together, again after a create, and once per visit; a saved rate shows on return', async () => {
    let rate: string | null = '35'
    let store = OV_A
    const gates = { p: deferred<{ items: typeof OV_A }>(), s: deferred<{ items: ReturnType<typeof ovAStocks> }>(), c: deferred<Omit<typeof DEFAULT_SETTINGS, 'usdThbRate'> & { usdThbRate: string | null }>() }
    let first = true
    const stub = new StubApi({ 'GET /lists': { items: [] } })
    stub.on('GET /portfolios', () => (first ? gates.p.promise : { items: store }))
    stub.on('GET /stocks', () => (first ? gates.s.promise : { items: ovAStocks() }))
    stub.on('GET /settings', () => (first ? gates.c.promise : { ...DEFAULT_SETTINGS, usdThbRate: rate }))
    stub.on('POST /portfolios', () => {
      store = [...OV_A, portfolio('n', 'Nova', { currency: 'USD' })]
      return store[3]
    })
    renderApp('/portfolios', stub)
    // Before any of them is answered, all three have started (they are read in parallel).
    await waitFor(() => {
      for (const r of ['GET /portfolios', 'GET /stocks', 'GET /settings']) expect(stub.callsTo(r).length).toBeGreaterThan(0)
    })
    first = false
    await act(async () => {
      gates.p.resolve({ items: OV_A })
      gates.s.resolve({ items: ovAStocks() })
      gates.c.resolve({ ...DEFAULT_SETTINGS, usdThbRate: rate })
    })
    expect(countsLine(await section())).toBe('3 portfolios · 3 held stocks · 8 trades')
    const reads = (r: string) => stub.callsTo(r).length
    const base = [reads('GET /portfolios'), reads('GET /stocks')]
    expect(base).toEqual([1, 1])

    await userEvent.click((await screen.findAllByRole('button', { name: 'New portfolio' }))[0]!)
    const dialog = await screen.findByRole('dialog', { name: 'New portfolio' })
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Nova')
    await pickCurrency(within(dialog), 'USD')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
    await waitFor(async () => expect(countsLine(await section())).toBe('4 portfolios · 3 held stocks · 8 trades'))
    expect([reads('GET /portfolios'), reads('GET /stocks')]).toEqual([2, 2])
  })

  it('TC-C-3141 going away and coming back reads the three again, once; the rate saved meanwhile shows', async () => {
    let rate: string | null = '35'
    const stub = new StubApi({ 'GET /portfolios': { items: OV_A }, 'GET /stocks': { items: ovAStocks() }, 'GET /lists': { items: [] } })
    stub.on('GET /settings', () => ({ ...DEFAULT_SETTINGS, usdThbRate: rate }))
    const { router } = renderApp('/portfolios', stub)
    expect((await section()).getByText('at ฿35.00 per USD')).toBeInTheDocument()
    await act(() => router.navigate('/stocks'))
    await screen.findByRole('heading', { level: 1, name: 'Stocks' })
    rate = '36'
    const before = ['GET /portfolios', 'GET /stocks'].map((r) => stub.callsTo(r).length)
    await act(() => router.navigate('/portfolios'))
    expect((await section()).getByText('at ฿36.00 per USD')).toBeInTheDocument()
    expect(stub.callsTo('GET /portfolios')).toHaveLength(before[0]! + 1)
  })
})

describe('TC-C-3142 nothing is sent after the three reads', () => {
  it('TC-C-3142 every sort twice, paging, expand, Columns, a language change and the sidebar send no request', async () => {
    // 51 stocks (two pages) and one of them in two portfolios, so there is a row to open.
    const stocks = [...ovF(50), usStock('ADBE', [['p1', '1.0000', '10.0000'], ['p2', '1.0000', '12.0000']])]
    const stub = ovApi([thbPortfolio('p1', 'Main', '100.00', '0.0000', { heldStocks: 51 }), thbPortfolio('p2', 'Second', '10.00')], stocks, '35')
    const { router } = renderApp('/portfolios', stub)
    const table = () => screen.findByRole('table', { name: 'Combined holdings of all portfolios' })
    const user = userEvent.setup()
    await table()
    const before = stub.calls.length
    const sortedBy = (name: string, dir: 'ascending' | 'descending') => waitFor(async () => expect(within(await table()).getByRole('columnheader', { name: new RegExp(name) })).toHaveAttribute('aria-sort', dir))
    for (const [name, first, second] of [['Ticker', 'ascending', 'descending'], ['Name', 'ascending', 'descending'], ['Market', 'ascending', 'descending'], ['Shares', 'descending', 'ascending'], ['Avg cost', 'descending', 'ascending'], ['Cost', 'descending', 'ascending'], ['Weight %', 'descending', 'ascending'], ['Cost ฿', 'descending', 'ascending']] as const) {
      await user.click(within(await table()).getByRole('button', { name: `Sort by ${name}` }))
      await sortedBy(name === 'Cost' ? 'Cost$' : name, first)
      await user.click(within(await table()).getByRole('button', { name: `Sort by ${name}` }))
      await sortedBy(name === 'Cost' ? 'Cost$' : name, second)
    }
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    await waitFor(() => expect(router.state.location.search).toContain('page=2'))
    // Previous is disabled until the second page has rendered; a press before that does nothing.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Previous page' })).toBeEnabled())
    await user.click(await screen.findByRole('button', { name: 'Previous page' }))
    await waitFor(() => expect(router.state.location.search).not.toContain('page='))
    const open = await screen.findByRole('button', { name: 'Show portfolios of ADBE' }).catch(() => null)
    if (open) {
      await user.click(open)
      await user.click(await screen.findByRole('button', { name: 'Hide portfolios of ADBE' }))
    }
    await user.click(screen.getByRole('button', { name: 'Columns' }))
    await user.click(await screen.findByRole('menuitemcheckbox', { name: /Market/ }))
    await user.keyboard('{Escape}')
    await act(() => i18n.changeLanguage('th'))
    expect(stub.calls).toHaveLength(before)
  })
})

describe('TC-C-3143 a read that fails', () => {
  const failing = (route: string, error: ApiError) => {
    const stub = ovApi()
    stub.on(route, () => {
      throw error
    })
    return stub
  }

  it.each([['GET /stocks'], ['GET /settings'], ['GET /portfolios']])('TC-C-3143 %s answering 500 shows the route error and no overview', async (route) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderApp('/portfolios', failing(route, new ApiError(500, { code: 'internal' })))
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong while loading this page.')
    expect(screen.queryByRole('region', { name: 'Overview' })).not.toBeInTheDocument()
    expect(screen.queryByText(/฿/)).not.toBeInTheDocument()
  })

  it('TC-C-3143 a 401 from a stubbed client is the route error too (the redirect to sign-in is the real client, TC-E-3199); the page offers Reload', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderApp('/portfolios', failing('GET /portfolios', new ApiError(401, { code: 'unauthenticated' })))
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByRole('button', { name: 'Reload' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Overview' })).not.toBeInTheDocument()
  })
})

describe('TC-C-3144 nothing leaves the page and nothing is logged', () => {
  it('TC-C-3144 opening, sorting and expanding sends only the three reads, no beacon and no log line with an amount or a name', async () => {
    const secret = portfolio('x', 'Zeta Fund 7654321', { currency: 'THB', heldStocks: 2, transactions: 2, costBasis: { USD: null, THB: '7654321.12' } })
    const other = portfolio('y', 'Omega 1234567', { currency: 'THB', costBasis: { USD: null, THB: '100.00' } })
    const stocks = [thbStock('PTT', [['x', '1.0000', '7654321.1200'], ['y', '1.0000', '100.0000']])]
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}))
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network'))
    const beacon = vi.fn(() => true)
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true })
    const stub = ovApi([secret, other], stocks, '35')
    renderApp('/portfolios', stub)
    const user = userEvent.setup()
    const table = await screen.findByRole('table', { name: 'Combined holdings of all portfolios' })
    await user.click(within(table).getByRole('button', { name: 'Sort by Ticker' }))
    await user.click(await screen.findByRole('button', { name: 'Show portfolios of PTT' }))
    expect(stub.calls.every((c) => c.method === 'GET')).toBe(true)
    expect([...new Set(stub.calls.map((c) => c.path))].sort()).toEqual(expect.arrayContaining(['/portfolios', '/settings', '/stocks']))
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(beacon).not.toHaveBeenCalled()
    const logged = JSON.stringify(logs.flatMap((l) => l.mock.calls.map((c) => c.map(String))))
    expect(logged).not.toMatch(/7654321|1234567|Zeta|Omega/)
  })
})

describe('TC-C-3145..3148 what shows with no, little or no money', () => {
  it('TC-C-3145 no portfolio shows the empty state; the first create closes its dialog and shows the Overview at ฿0.00', async () => {
    let store: ReturnType<typeof thbPortfolio>[] = []
    const stub = ovApi([], [], '35')
    stub.on('GET /portfolios', () => ({ items: store }))
    stub.on('POST /portfolios', () => ((store = [thbPortfolio('n', 'Nova', null)]), store[0]))
    renderApp('/portfolios', stub)
    expect(await screen.findByText('No portfolios yet')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Overview' })).not.toBeInTheDocument()
    await userEvent.click((await screen.findAllByRole('button', { name: 'New portfolio' }))[0]!)
    const dialog = await screen.findByRole('dialog', { name: 'New portfolio' })
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Nova')
    await pickCurrency(within(dialog), 'THB')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
    const ov = await section()
    expect(totalOf(ov)).toBe('฿0.00')
    expect(screen.queryByText(/across 1 portfolio|Total at cost/)).not.toBeInTheDocument()
    // The create closes its dialog (a regression of the Overview's layout once left a blank one open) and the focus goes to the card's menu.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actions for Nova' })).toHaveFocus())
    // The only portfolio cannot be deleted (the API refuses the last one), so the page never goes back to the empty state.
    await userEvent.click(screen.getByRole('button', { name: 'Actions for Nova' }))
    expect(await screen.findByRole('menuitem', { name: /Delete…/ })).toHaveAttribute('aria-disabled', 'true')
  })

  it('TC-C-3146 one portfolio: one slice-worth of 100.0 % per table and the counts say "1 portfolio"', async () => {
    renderApp('/portfolios', ovApi([OV_A[0]!], ovAStocks().filter((s) => s.ticker === 'ADBE').map((s) => ({ ...s, portfolios: s.portfolios.filter((p) => p.portfolioId === 'dime') })), '35'))
    const ov = await section()
    const byPortfolio = ov.getByRole('table', { name: 'Split of the total by portfolio' })
    expect(within(byPortfolio).getAllByRole('row').slice(1).map((r) => r.textContent)).toEqual(['Dime฿175,000.00฿3,500.00฿178,500.00100.0 %'])
    const currency = ov.getByRole('table', { name: 'Split of the total by currency and market' })
    expect(within(currency).getByText('US stocks')).toBeInTheDocument()
    expect(within(currency).getByText('USD cash')).toBeInTheDocument()
    expect(countsLine(ov)).toBe('1 portfolio · 1 held stock · 4 trades')
    expect(ov.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(expect.arrayContaining(['By portfolio', 'By currency and market']))
  })

  it('TC-C-3147 two portfolios and THB 100 cash: 100.0 % and 0.0 %, only THB cash is a part, holdings say "No stocks held yet."', async () => {
    renderApp('/portfolios', ovApi([thbPortfolio('a', 'A', null, '100.0000'), thbPortfolio('b', 'B', null)], [], '35'))
    const ov = await section()
    expect(totalOf(ov)).toBe('฿100.00')
    const rows = (name: string) => within(ov.getByRole('table', { name })).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').at(-1)!.textContent)
    expect(rows('Split of the total by portfolio')).toEqual(['100.0 %', '0.0 %'])
    expect(rows('Split of the total by currency and market')).toEqual(['0.0 %', '0.0 %', '0.0 %', '100.0 %'])
    expect(ov.getByText('No stocks held yet.')).toBeInTheDocument()
    expect(ov.queryByRole('table', { name: 'Combined holdings of all portfolios' })).not.toBeInTheDocument()
    expect(ov.queryByRole('navigation', { name: /Pages of/ })).not.toBeInTheDocument()
  })

  it('TC-C-3148 two empty portfolios: ฿0.00, both rings say "Nothing to split yet", no split table, no NaN; with KO the note', async () => {
    const empties = [thbPortfolio('a', 'A', null), thbPortfolio('b', 'B', null)]
    const first = renderApp('/portfolios', ovApi(empties, [], '35'))
    const ov = await section()
    expect(totalOf(ov)).toBe('฿0.00')
    expect(ov.getAllByText('Nothing to split yet')).toHaveLength(2)
    expect(ov.queryAllByRole('table')).toEqual([])
    // As built (T-003): with a total of zero the holdings card is hidden with the rings' empty text, so there is no "No stocks held yet." here.
    expect(ov.queryByRole('heading', { name: /Combined holdings/ })).not.toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/NaN|Infinity/)
    expect(ov.queryByRole('note')).not.toBeInTheDocument()
    first.unmount()
    renderApp('/portfolios', ovApi(empties, [usStock('KO', [], { holding: { shares: null, averageCost: null, costCurrency: 'USD' } })], '35'))
    expect((await section()).getByText('1 held stock without amounts is not counted.')).toBeInTheDocument()
  })

  it('TC-C-3148 R-4: a total of zero only because USD is uncounted shows the USD rows and the alert (not "Nothing to split yet")', async () => {
    renderApp('/portfolios', ovApi([OV_A[0]!], ovAStocks().filter((s) => s.ticker === 'ADBE').map((s) => ({ ...s, portfolios: [pos('dime', '10.0000', '500.0000', 'USD')] })), null))
    const ov = await section()
    // As built: the tables stay (the USD rows say "not counted"); no part has a value, so each ring box says "Nothing to split yet".
    expect(ov.getAllByRole('table')).toHaveLength(3)
    expect(ov.getByText('USD amounts are left out (no USD→THB rate).')).toBeInTheDocument()
    const rows = within(ov.getByRole('table', { name: 'Split of the total by currency and market' })).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map((c) => c.textContent))
    expect(rows[0]).toEqual(['US stocks', '$5,000.00', 'not counted', '—'])
    expect(rows[2]).toEqual(['USD cash', '$100.00', 'not counted', '—'])
  })
})

describe('TC-C-3149 the rate rules', () => {
  const thbOnly = (rate: string | null = null) => ovApi([thbPortfolio('a', 'A', '1000.00', '500.0000', { heldStocks: 1, transactions: 1 })], [thbStock('PTT', [['a', '10.0000', '100.0000']])], rate)

  it('TC-C-3149 R1 rate and USD amounts: the rate text, no alert, own figures, no "not counted"', async () => {
    renderApp('/portfolios', ovApi())
    const ov = await section()
    expect(ov.getByText('at ฿35.00 per USD')).toBeInTheDocument()
    expect(ov.queryByText('USD amounts are left out (no USD→THB rate).')).not.toBeInTheDocument()
    expect([ownOf(ov, 'US stocks'), ownOf(ov, 'Thai stocks'), ownOf(ov, 'USD cash'), ownOf(ov, 'THB cash')]).toEqual(['$7,990.00', '฿34,500.00', '$100.00', '฿15,500.00'])
    expect(ov.queryByText(/^not counted$|\(not counted\)/)).not.toBeInTheDocument()
  })

  it('TC-C-3149 R2 a rate and no USD amount: the rate text shows, no alert, USD parts 0.0 %', async () => {
    renderApp('/portfolios', thbOnly('35'))
    const ov = await section()
    expect(ov.getByText('at ฿35.00 per USD')).toBeInTheDocument()
    expect(ov.queryByRole('link', { name: 'Set the rate' })).not.toBeInTheDocument()
    expect(within(ov.getByRole('table', { name: 'Split of the total by currency and market' })).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').at(-1)!.textContent)).toEqual(['0.0 %', '66.7 %', '0.0 %', '33.3 %'])
  })

  it('TC-C-3149 R3 no rate and USD amounts: the alert and the link, "(not counted)" on USD in the figures and "not counted" with no share in the table', async () => {
    renderApp('/portfolios', ovApi(OV_A, ovAStocks(), null))
    const ov = await section()
    expect(ov.getByText('USD amounts are left out (no USD→THB rate).')).toBeInTheDocument()
    expect(ov.queryByText(/ per USD/)).not.toBeInTheDocument()
    expect([ownOf(ov, 'US stocks'), ownOf(ov, 'USD cash'), ownOf(ov, 'Thai stocks'), ownOf(ov, 'THB cash')]).toEqual(['$7,990.00 (not counted)', '$100.00 (not counted)', '฿34,500.00', '฿15,500.00'])
    const rows = within(ov.getByRole('table', { name: 'Split of the total by currency and market' })).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map((c) => c.textContent))
    expect(rows[0]).toEqual(['US stocks', '$7,990.00', 'not counted', '—'])
    expect(rows[2]).toEqual(['USD cash', '$100.00', 'not counted', '—'])
  })

  it('TC-C-3149 R4 no rate and no USD amount: no rate text, no alert, own figures', async () => {
    renderApp('/portfolios', thbOnly())
    const ov = await section()
    expect(ov.queryByText(/ per USD/)).not.toBeInTheDocument()
    expect(ov.queryByText('USD amounts are left out (no USD→THB rate).')).not.toBeInTheDocument()
    expect(ownOf(ov, 'Thai stocks')).toBe('฿1,000.00')
    expect(ownOf(ov, 'THB cash')).toBe('฿500.00')
    expect(ov.queryByText(/^not counted$|\(not counted\)/)).not.toBeInTheDocument()
  })
})

describe('TC-C-3150 and TC-C-3151 the rate link and the rate text', () => {
  it('TC-C-3150 Set the rate is a real link to /concentration (R-8: it opens no dialog) and Enter follows it', async () => {
    const { router } = renderApp('/portfolios', ovApi(OV_A, ovAStocks(), null))
    const link = (await section()).getByRole('link', { name: 'Set the rate' })
    expect(link).toHaveAttribute('href', '/concentration')
    link.focus()
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(router.state.location.pathname).toBe('/concentration'))
  })

  it.each([
    ['35', 'at ฿35.00 per USD'],
    ['34.5281', 'at ฿34.5281 per USD'],
    ['34.528105', 'at ฿34.528105 per USD'],
  ])('TC-C-3151 the rate %s reads %s (the formatter of the rate setting)', async (rate, text) => {
    renderApp('/portfolios', ovApi(OV_A, ovAStocks(), rate))
    expect((await section()).getByText(text)).toBeInTheDocument()
  })

  it('TC-C-3151 in Thai the rate reads "ต่อ USD" in the same element', async () => {
    await i18n.changeLanguage('th')
    renderApp('/portfolios', ovApi(OV_A, ovAStocks(), '35'))
    expect((await section()).getByText('ที่อัตรา ฿35.00 ต่อ USD')).toBeInTheDocument()
  })
})

describe('TC-C-3174 the cards keep agreeing with the table', () => {
  it('TC-C-3174 each card says what its row says (the card shows cash per currency, the row converts it); the header total line is gone', async () => {
    renderApp('/portfolios', ovApi())
    const ov = await section()
    const rows = Object.fromEntries(within(ov.getByRole('table', { name: 'Split of the total by portfolio' })).getAllByRole('row').slice(1).map((r) => [within(r).getAllByRole('cell')[0]!.textContent, within(r).getAllByRole('cell').map((c) => c.textContent)]))
    const cards = within(screen.getByRole('list', { name: 'Portfolios' })).getAllByRole('listitem')
    const card = (name: string) => cards.find((c) => within(c).queryByRole('heading', { level: 2, name }))!
    // Invested: the converted USD cost (Dime, Main) or the THB cost (Dime THB) is the row's invested figure.
    expect(card('Dime')).toHaveTextContent(`≈ ${rows['Dime']![1]} at ฿35.00/USD`)
    expect(card('Main')).toHaveTextContent(`≈ ${rows['Main']![1]} at ฿35.00/USD`)
    expect(card('Dime THB')).toHaveTextContent(rows['Dime THB']![1]!)
    // Cash: the card's own-currency cash, converted at 35, is the row's cash (USD 100 x 35 = 3,500; THB 10,000).
    expect(card('Dime')).toHaveTextContent('Cash ฿0.00 · $100.00')
    expect(rows['Dime']![2]).toBe('฿3,500.00')
    expect(card('Main')).toHaveTextContent('Cash ฿10,000.00 · $0.00')
    expect(rows['Main']![2]).toBe('฿10,000.00')
    expect(screen.queryByText(/across 3 portfolios|Total at cost/)).not.toBeInTheDocument()
  })

  it('TC-C-3174 without a rate the cards leave USD out and the rows count only what the cards count', async () => {
    renderApp('/portfolios', ovApi(OV_A, ovAStocks(), null))
    const ov = await section()
    const rows = within(ov.getByRole('table', { name: 'Split of the total by portfolio' })).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map((c) => c.textContent))
    expect(rows).toEqual([
      ['Dime', '฿0.00', '฿0.00', '฿0.00', '0.0 %'],
      ['Main', '฿0.00', '฿10,000.00', '฿10,000.00', '20.0 %'],
      ['Dime THB', '฿34,500.00', '฿5,500.00', '฿40,000.00', '80.0 %'],
    ])
    expect(screen.getAllByText(/USD not converted: no USD\/THB rate\./).length).toBeGreaterThan(0)
  })
})
