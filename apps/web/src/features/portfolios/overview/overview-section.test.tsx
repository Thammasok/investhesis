import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { expectNoEnglish } from '@/i18n/cases-helpers'
import { i18n } from '@/i18n/i18n'
import { renderApp } from '@/test/render-app'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import { makeStock } from '@/test/stock-fixtures'
import { OV_A, ovAStocks } from './overview-fixtures'

const api = (rate: string | null = '35', portfolios = OV_A, stocks = ovAStocks()) =>
  new StubApi({ 'GET /portfolios': { items: portfolios }, 'GET /stocks': { items: stocks }, 'GET /settings': { ...DEFAULT_SETTINGS, usdThbRate: rate }, 'GET /lists': { items: [] } })

const section = async () => within(await screen.findByRole('region', { name: 'Overview' }))
const rowsOf = (table: HTMLElement) => within(table).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map((c) => c.textContent))

describe('overview section', () => {
  it('TC-U-3110 the overview replaces the header total', async () => {
    renderApp('/portfolios', api())
    const ov = await section()
    expect(ov.getByRole('heading', { level: 2, name: 'Overview' })).toBeInTheDocument()
    expect(ov.getAllByText('฿333,150.00').length).toBeGreaterThan(0)
    expect(ov.getAllByText('Total')[0]!.nextElementSibling).toHaveTextContent('฿333,150.00')
    expect(ov.getByText('at ฿35.00 per USD')).toBeInTheDocument()
    expect(ov.getByText('Invested at cost ฿314,150.00 · Cash ฿19,000.00')).toBeInTheDocument()
    expect(ov.getAllByText('US stocks')[0]!.nextSibling).toHaveTextContent('$7,990.00')
    expect(ov.getByText('3 portfolios · 3 held stocks · 8 trades')).toBeInTheDocument()
    expect(screen.queryByText(/across 3 portfolios|Total at cost/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^View\s*Dime$/ })).toBeInTheDocument()
  })

  it('TC-U-3111 the loader reads three routes once and a query-only change reads nothing', async () => {
    const stub = api()
    const { router } = renderApp('/portfolios', stub)
    await section()
    const reads = (route: string) => stub.callsTo(route).length
    // `GET /settings` is also read once by the account-preference sync after sign-in, outside the loader.
    expect([reads('GET /portfolios'), reads('GET /stocks')]).toEqual([1, 1])
    expect(reads('GET /settings')).toBeGreaterThanOrEqual(1)
    const before = stub.calls.length
    await act(() => router.navigate('/portfolios?sort=ticker&page=2', { replace: true }))
    await waitFor(() => expect(router.state.location.search).toBe('?sort=ticker&page=2'))
    expect(stub.calls).toHaveLength(before)
  })

  it('TC-U-3112 no saved rate leaves USD out with an alert and a link', async () => {
    renderApp('/portfolios', api(null))
    const ov = await section()
    expect(ov.getByText('USD amounts are left out (no USD→THB rate).')).toBeInTheDocument()
    expect(ov.getByRole('link', { name: 'Set the rate' })).toHaveAttribute('href', '/concentration')
    expect(ov.getAllByText('Total')[0]!.nextElementSibling).toHaveTextContent('฿50,000.00')
    expect(ov.queryByText(/ per USD/)).not.toBeInTheDocument()
    expect(ov.getAllByText('US stocks')[0]!.nextSibling).toHaveTextContent('$7,990.00 (not counted)')
    const currency = ov.getByRole('table', { name: 'Split of the total by currency and market' })
    expect(rowsOf(currency)).toEqual([
      ['US stocks', '$7,990.00', 'not counted', '—'],
      ['Thai stocks', '฿34,500.00', '฿34,500.00', '69.0 %'],
      ['USD cash', '$100.00', 'not counted', '—'],
      ['THB cash', '฿15,500.00', '฿15,500.00', '31.0 %'],
    ])
  })

  it('TC-U-3113 the split tables', async () => {
    renderApp('/portfolios', api())
    const ov = await section()
    const byPortfolio = ov.getByRole('table', { name: 'Split of the total by portfolio' })
    expect(rowsOf(byPortfolio)).toEqual([
      ['Dime', '฿175,000.00', '฿3,500.00', '฿178,500.00', '53.6 %'],
      ['Main', '฿104,650.00', '฿10,000.00', '฿114,650.00', '34.4 %'],
      ['Dime THB', '฿34,500.00', '฿5,500.00', '฿40,000.00', '12.0 %'],
    ])
    expect(within(byPortfolio).getByRole('link', { name: 'Dime THB' })).toHaveAttribute('href', '/portfolios/dthb')
    const currency = ov.getByRole('table', { name: 'Split of the total by currency and market' })
    expect(rowsOf(currency).map((r) => r[3])).toEqual(['83.9 %', '10.4 %', '1.1 %', '4.7 %'])
    expect(within(currency).queryAllByRole('link')).toEqual([])
  })

  it('TC-U-3115 the empty page has no overview; a held stock without amounts is noted', async () => {
    const first = renderApp('/portfolios', api('35', []))
    expect(await screen.findByText('No portfolios yet')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Overview' })).not.toBeInTheDocument()
    first.unmount()
    renderApp('/portfolios', api())
    expect((await section()).getByText('1 held stock without amounts is not counted.')).toBeInTheDocument()
  })

  it('TC-U-3115 total zero shows the empty text in both rings and no table', async () => {
    renderApp('/portfolios', api('35', [OV_A[0]!].map((p) => ({ ...p, costBasis: { USD: null, THB: null }, cash: { THB: '0.0000', USD: '0.0000' } })), [makeStock({ ticker: 'KO', holding: { shares: null, averageCost: null, costCurrency: 'USD' } })]))
    const ov = await section()
    expect(ov.getAllByText('Nothing to split yet')).toHaveLength(2)
    expect(ov.queryAllByRole('table')).toEqual([])
    expect(ov.getAllByText('Total')[0]!.nextElementSibling).toHaveTextContent('฿0.00')
    expect(ov.getByText('1 held stock without amounts is not counted.')).toBeInTheDocument()
  })

  it('TC-U-3116 Thai', async () => {
    await i18n.changeLanguage('th')
    renderApp('/portfolios', api(null))
    await screen.findByRole('region', { name: 'ภาพรวม' })
    await expectNoEnglish('overview', ['USD', 'THB', 'US', /Dime|Main/, /(PTT|AAPL|ADBE)( Inc\.)?/])
  })
})
