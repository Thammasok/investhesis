import type { PortfolioSummary } from '@investhesis/domain'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { expectNoEnglish } from '@/i18n/cases-helpers'
import { i18n } from '@/i18n/i18n'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import { readPortfolioTab } from './portfolios-model'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// Portfolio detail tabs (portfolios v1.3 R-1..R-7, ids TC-U-2300..2306).
const STAMP = '2026-01-01T00:00:00.000Z'
const dime = (extra: Partial<PortfolioSummary> = {}): PortfolioSummary => ({
  id: 'd', name: 'Dime', description: null, currency: 'THB', createdAt: STAMP, updatedAt: STAMP, heldStocks: 3, transactions: 3, costBasis: { USD: null, THB: '1000.00' }, cash: { THB: '0.0000', USD: '0.0000' }, ...extra,
})
const held = (ticker: string, cost: string) =>
  makeStock({ id: ticker.toLowerCase(), ticker, name: `${ticker} Corporation`, market: 'TH', portfolios: [{ portfolioId: 'd', shares: '1.0000', averageCost: cost, costCurrency: 'THB' }] })
const THREE = [held('NVDA', '412.0000'), held('AAPL', '220.0000'), held('MSFT', '183.0000')]
const api = (stocks = THREE, summary = dime()) =>
  new StubApi({ 'GET /portfolios': { items: [summary] }, 'GET /settings': { ...DEFAULT_SETTINGS, usdThbRate: null }, 'GET /stocks': { items: stocks }, 'GET /lists': { items: [] } })
const search = (router: { state: { location: { search: string } } }) => router.state.location.search

describe('readPortfolioTab (TC-U-2300)', () => {
  const read = (q: string) => readPortfolioTab(new URLSearchParams(q))
  it('TC-U-2300 default, weights, bad values, case, repeats and unknown parameters', () => {
    expect(read('')).toEqual({ tab: 'stocks', bad: null })
    expect(read('tab=stocks')).toEqual({ tab: 'stocks', bad: null })
    expect(read('tab=weights')).toEqual({ tab: 'weights', bad: null })
    expect(read('tab=Weights')).toEqual({ tab: 'stocks', bad: 'Weights' })
    expect(read('tab=')).toEqual({ tab: 'stocks', bad: '' })
    expect(read('tab=trades')).toEqual({ tab: 'stocks', bad: 'trades' })
    expect(read('tab=weights&tab=stocks')).toEqual({ tab: 'weights', bad: null })
    expect(read('utm_source=x&sort=ticker')).toEqual({ tab: 'stocks', bad: null })
  })
})

describe('portfolio tabs on /portfolios/:id', () => {
  it('TC-U-2301 three tabs (Cash added by portfolio-cash); Stocks is selected by default', async () => {
    renderApp('/portfolios/d', api())
    await screen.findByRole('table', { name: 'Stocks held in Dime' })
    const tabs = within(screen.getByRole('tablist', { name: 'Portfolio views' })).getAllByRole('tab')
    expect(tabs.map((t) => t.textContent)).toEqual(['Stocks', 'Weights', 'Cash'])
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(tabs[1]).toHaveAttribute('aria-selected', 'false')
    expect(tabs[2]).toHaveAttribute('aria-selected', 'false')
  })

  it('TC-U-2301 the three tabs show for a portfolio with nothing held too (portfolio-cash ADR-010)', async () => {
    renderApp('/portfolios/d', api([], dime({ heldStocks: 0, costBasis: { USD: null, THB: null } })))
    await screen.findByText('Nothing held in Dime')
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Stocks', 'Weights', 'Cash'])
  })

  it('TC-U-2302 choosing Weights writes tab=weights with replace and keeps q, sort and page; choosing Stocks removes it; no request', async () => {
    const stub = api()
    const { router } = renderApp('/portfolios/d?q=a&sort=ticker&dir=asc', stub)
    await screen.findByRole('table', { name: 'Stocks held in Dime' })
    const before = stub.calls.length
    await userEvent.click(screen.getByRole('tab', { name: 'Weights' }))
    await waitFor(() => expect(search(router)).toBe('?sort=ticker&dir=asc&tab=weights&q=a'))
    expect(router.state.historyAction).toBe('REPLACE')
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Weights' })).toHaveAttribute('aria-selected', 'true'))
    await userEvent.click(screen.getByRole('tab', { name: 'Stocks' }))
    await waitFor(() => expect(search(router)).toBe('?sort=ticker&dir=asc&q=a'))
    expect(stub.calls.length).toBe(before)
  })

  it('TC-U-2303 the toolbar and table are gone on Weights and come back with their text and sort on Stocks', async () => {
    renderApp('/portfolios/d?q=nvda&sort=name&dir=desc', api())
    await screen.findByRole('table', { name: 'Stocks held in Dime' })
    expect(screen.getByRole('searchbox')).toHaveValue('nvda')
    await userEvent.click(screen.getByRole('tab', { name: 'Weights' }))
    await screen.findByRole('heading', { name: 'Weights' })
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Filters/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Stocks held in Dime' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Stocks' }))
    expect(await screen.findByRole('searchbox')).toHaveValue('nvda')
    expect(screen.getByRole('columnheader', { name: /Name/ })).toHaveAttribute('aria-sort', 'descending')
  })

  it('TC-U-2304 a bad tab shows Stocks and one note, and the address is not rewritten', async () => {
    const { router } = renderApp('/portfolios/d?tab=trades', api())
    await screen.findByRole('table', { name: 'Stocks held in Dime' })
    expect(screen.getByText('"trades" isn\'t a view of this page, so Stocks is shown.')).toBeInTheDocument()
    expect(search(router)).toBe('?tab=trades')
    expect(screen.getByRole('tab', { name: 'Stocks' })).toHaveAttribute('aria-selected', 'true')
  })

  it('TC-U-2306 Thai: the tab texts are Thai and the English and Thai catalogues hold the same keys', async () => {
    await i18n.changeLanguage('th')
    renderApp('/portfolios/d', api())
    await screen.findByRole('tablist', { name: 'มุมมองพอร์ต' })
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['หุ้น', 'สัดส่วน', 'เงินสด'])
    await expectNoEnglish('portfolio tabs', [/NVDA|AAPL|MSFT|Corporation|Dime/, 'Corporation'])
    const en = (await import('@/i18n/locales/en/portfolios')).default.detail
    const th = (await import('@/i18n/locales/th/portfolios')).default.detail
    expect(Object.keys(th.tabs).sort()).toEqual(Object.keys(en.tabs).sort())
    expect('badTab' in th).toBe(true)
  })
})
