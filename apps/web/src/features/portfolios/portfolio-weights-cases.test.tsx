import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PortfolioSummary } from '@investhesis/domain'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { expectNoEnglish } from '@/i18n/cases-helpers'
import { i18n } from '@/i18n/i18n'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import { PortfolioRingCard } from './components/portfolio-ring-card'
import type { PortfolioTrade } from './portfolios-data'
import { holdingRows } from './portfolios-model'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// Component cases of the weights ring and trade list (portfolios v1.2 test-cases.md: TC-C-2200..2208).
const STAMP = '2026-01-01T00:00:00.000Z'
const dime = (extra: Partial<PortfolioSummary> = {}): PortfolioSummary => ({
  id: 'd', name: 'Dime', description: null, currency: 'THB', createdAt: STAMP, updatedAt: STAMP, heldStocks: 3, transactions: 60, costBasis: { USD: null, THB: '1000.00' }, ...extra,
})
const held = (ticker: string, cost: string, currency: 'USD' | 'THB' = 'THB', shares = '1.0000') =>
  makeStock({ id: `id-${ticker}`, ticker, name: `${ticker} Corporation`, market: currency === 'USD' ? 'US' : 'TH', portfolios: [{ portfolioId: 'd', shares, averageCost: cost, costCurrency: currency }] })
const trade = (i: number, ticker = `T${String(i % 5)}`): PortfolioTrade => ({
  id: `t-${i}`, portfolioId: 'd', type: i % 3 === 0 ? 'sell' : 'buy', date: `2026-0${(i % 9) + 1}-${String((i % 27) + 1).padStart(2, '0')}`, time: null, shares: '1.0000', price: '10.0000', fee: null, currency: 'THB', note: null, openingBalance: false, seq: i, createdAt: '', updatedAt: '',
  stock: { id: `s-${ticker.toLowerCase()}`, ticker, name: `${ticker} Corporation`, market: 'TH' },
})
const sixty = Array.from({ length: 60 }, (_, i) => trade(i + 1))
const stubFor = (stocks: ReturnType<typeof held>[], trades: PortfolioTrade[] = sixty, summary = dime()) =>
  new StubApi({ 'GET /portfolios': { items: [summary] }, 'GET /settings': { ...DEFAULT_SETTINGS, usdThbRate: null }, 'GET /stocks': { items: stocks }, 'GET /lists': { items: [] }, 'GET /portfolios/:id/transactions': { transactions: trades } })
const rowsOf = (stocks: ReturnType<typeof held>[], rate: string | null = null) => holdingRows(stocks, 'd', rate)
const show = (rows: ReturnType<typeof rowsOf>) =>
  render(
    <MemoryRouter>
      <PortfolioRingCard rows={rows} />
    </MemoryRouter>,
  )
const legendLinks = () => within(screen.getByRole('figure').closest('[data-slot="card"]') as HTMLElement).queryAllByRole('link')
const tenths = (text: string | null) => Math.round(Number(/(\d+\.\d) %/.exec(text ?? '')?.[1]) * 10)

describe('ring size by number of weighted stocks (TC-C-2201)', () => {
  it.each([[1, 1, 0], [8, 8, 0], [9, 8, 1], [50, 8, 1]])('TC-C-2201 %i stocks give %i slices and %i Other', async (n, slices, other) => {
    show(rowsOf(Array.from({ length: n }, (_, i) => held(`S${String(i).padStart(2, '0')}`, '10.0000'))))
    await screen.findByRole('figure')
    expect(legendLinks()).toHaveLength(slices)
    expect(screen.queryAllByRole('button', { name: /^Other/ })).toHaveLength(other)
    if (other) expect(screen.getByRole('button', { name: /^Other/ })).toHaveTextContent(`Other (${n - 8} ${n - 8 === 1 ? 'stock' : 'stocks'})`)
  })

  it('TC-C-2201 zero weighted stocks draw no ring and no legend', () => {
    show(rowsOf([]))
    expect(screen.queryByRole('figure')).not.toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })
})

describe('legend sums (TC-C-2202)', () => {
  it('TC-C-2202 with Other the legend adds up to exactly 100.0', async () => {
    show(rowsOf(Array.from({ length: 11 }, (_, i) => held(`S${String(i).padStart(2, '0')}`, `${10 + i * 3}.0000`))))
    await screen.findByRole('figure')
    const card = screen.getByRole('figure').closest('[data-slot="card"]') as HTMLElement
    const shown = within(card).getAllByRole('link').map((l) => tenths(l.textContent))
    const other = tenths(within(card).getByRole('button', { name: /^Other/ }).textContent)
    expect(shown.reduce((a, b) => a + b, 0) + other).toBe(1000)
  })

  it('TC-C-2202 without Other the weights are shown as the table shows them', async () => {
    const stocks = [held('AAA', '10.0000'), held('BBB', '10.0000'), held('CCC', '10.0000')]
    show(rowsOf(stocks))
    await screen.findByRole('figure')
    expect(legendLinks().map((l) => tenths(l.textContent))).toEqual(rowsOf(stocks).map((r) => tenths(`${r.weight} %`)))
  })
})

describe('decision table (TC-C-2203)', () => {
  it('TC-C-2203 D1 THB only: every stock is a slice and there is no note', async () => {
    show(rowsOf([held('AAA', '10.0000'), held('BBB', '20.0000')], null))
    await screen.findByRole('figure')
    expect(legendLinks()).toHaveLength(2)
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })

  it('TC-C-2203 D2 THB and USD with a rate: USD is converted, no note', async () => {
    show(rowsOf([held('AAA', '10.0000'), held('USDX', '10.0000', 'USD')], '35.000000'))
    await screen.findByRole('figure')
    expect(legendLinks()).toHaveLength(2)
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })

  it('TC-C-2203 D3 USD without a rate: named in the left-out note, THB stays', async () => {
    show(rowsOf([held('AAA', '10.0000'), held('USDX', '10.0000', 'USD')], null))
    await screen.findByRole('figure')
    expect(legendLinks()).toHaveLength(1)
    expect(screen.getByRole('note')).toHaveTextContent('USDX')
  })

  it('TC-C-2203 D4/D5 only USD without a rate, and nothing held', () => {
    show(rowsOf([held('USDX', '10.0000', 'USD')], null))
    expect(screen.getByRole('note')).toHaveTextContent('USDX')
    expect(screen.queryByRole('figure')).not.toBeInTheDocument()
  })

  it('TC-C-2203 D6 no holdings and no trades keep the empty card', async () => {
    renderApp('/portfolios/d', stubFor([], [], dime({ heldStocks: 0, transactions: 0, costBasis: { USD: null, THB: null } })))
    expect(await screen.findByText('Nothing held in Dime')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Weights' })).not.toBeInTheDocument()
  })
})

describe('exact figures (TC-C-2204)', () => {
  it('TC-C-2204 a cost above 2^53 keeps every digit in the centre and the active readout', async () => {
    show(rowsOf([held('BIG', '9007199254740993.0000'), held('SML', '1.0000')]))
    await screen.findByRole('figure')
    const centre = screen.getByTestId('ring-centre')
    expect(centre).toHaveTextContent('฿9,007,199,254,740,994.00')
    await userEvent.tab()
    expect(screen.getByTestId('ring-centre')).toHaveTextContent('฿9,007,199,254,740,993.00')
    expect(centre.textContent).not.toMatch(/e\+|\.0{4}/)
  })
})

describe('trades in the address (TC-C-2205)', () => {
  it('TC-C-2205 sort and page write tsort and tpage next to the holdings parameters with replace, and no request is sent', async () => {
    const stub = stubFor([held('NVDA', '10.0000'), held('AAPL', '20.0000'), held('MSFT', '30.0000')])
    const { router } = renderApp('/portfolios/d?q=a', stub)
    await screen.findByText('60 trades')
    const card = () => screen.getByRole('heading', { name: 'Trades' }).closest('[data-slot="card"]') as HTMLElement
    const before = stub.calls.length
    await userEvent.click(within(card()).getByRole('button', { name: 'Sort by Stock' }))
    await waitFor(() => expect(router.state.location.search).toBe('?q=a&tsort=stock'))
    // The router's address changes before React renders it: wait for the rendered sort before the next write.
    await waitFor(() => expect(within(card()).getByRole('columnheader', { name: /Stock/ })).toHaveAttribute('aria-sort', 'ascending'))
    await userEvent.click(within(card()).getByRole('button', { name: 'Next page' }))
    await waitFor(() => expect(router.state.location.search).toBe('?q=a&tsort=stock&tpage=2'))
    // The writes replace the entry: the history did not grow.
    expect(router.state.historyAction).toBe('REPLACE')
    expect(stub.calls.length).toBe(before)
  })
})

describe('the stock link (TC-C-2206)', () => {
  it('TC-C-2206 carries the portfolio in router state and goes to #transactions', async () => {
    renderApp('/portfolios/d', stubFor([held('T0', '10.0000')]))
    await screen.findByText('60 trades')
    const card = screen.getByRole('heading', { name: 'Trades' }).closest('[data-slot="card"]') as HTMLElement
    const link = within(card).getAllByRole('link', { name: 'T0' })[0]!
    expect(link).toHaveAttribute('href', '/stocks/s-t0#transactions')
  })
})

describe('sources (TC-C-2207, TC-C-2208)', () => {
  const here = import.meta.dirname
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]))
  const files = walk(here).filter((f) => /(portfolio-ring|portfolio-trades|trade-)[^/]*\.tsx?$/.test(f) && !/\.test\./.test(f) && !/load-ring|chart\.tsx/.test(f))

  it('TC-C-2207 displayed figures never go through floats', () => {
    expect(files.length).toBeGreaterThan(3)
    for (const f of files) {
      const text = readFileSync(f, 'utf8')
      expect(text, f).not.toMatch(/toFixed|toLocaleString|Intl\.NumberFormat|parseFloat/)
      const numbers = text.match(/\bNumber\(/g) ?? []
      // The one allowed Number( is the slice angle handed to Recharts.
      expect(numbers.length, f).toBeLessThanOrEqual(f.endsWith('portfolio-ring.tsx') || f.endsWith('portfolio-ring-card.tsx') ? 1 : 0)
    }
  })

  it('TC-C-2208 English and Thai catalogues hold the same ring and trades keys', async () => {
    const en = (await import('@/i18n/locales/en/portfolios')).default as unknown as Record<string, Record<string, unknown>>
    const th = (await import('@/i18n/locales/th/portfolios')).default as unknown as Record<string, Record<string, unknown>>
    const keys = (o: Record<string, unknown>) => Object.keys(o).map((k) => k.replace(/_(one|other)$/, '')).sort()
    for (const group of ['ring', 'trades']) expect(new Set(keys(th[group]!)), group).toEqual(new Set(keys(en[group]!)))
  })
})

describe('Thai (TC-C-2200)', () => {
  it('TC-C-2200 the panel has no English text', async () => {
    await i18n.changeLanguage('th')
    renderApp('/portfolios/d', stubFor([held('NVDA', '412.0000'), held('AAPL', '220.0000'), held('MSFT', '368.0000')]))
    await screen.findByRole('figure')
    await waitFor(() => expect(screen.queryByText(/Loading/)).not.toBeInTheDocument())
    await expectNoEnglish('portfolio panel', [/NVDA|AAPL|MSFT|Corporation|Dime|T\d/, 'Corporation'])
  })
})
