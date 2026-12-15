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
type Row = { ticker: string; name: string; market?: 'US' | 'TH'; cost: string | null }
const stocks = (rows: Row[]) =>
  rows.map((r) =>
    makeStock({ ticker: r.ticker, name: r.name, ...(r.market === 'TH' ? { market: 'TH', exchange: 'SET', currency: 'THB' } : {}), portfolios: [{ portfolioId: 'dime', shares: '10.0000', averageCost: r.cost as string, costCurrency: 'THB' }] }),
  )
const open = async (path: string, rows: Row[]) => {
  const view = renderApp(path, new StubApi({ 'GET /portfolios': { items: [dime] }, 'GET /settings': DEFAULT_SETTINGS, 'GET /stocks': { items: stocks(rows) }, 'GET /lists': { items: [] } }))
  await screen.findByRole('heading', { level: 1, name: 'Dime' })
  return view
}
const body = () => within(screen.getAllByRole('table')[0] as HTMLElement).getAllByRole('row').slice(1)
const order = () => body().map((r) => within(r).getAllByRole('cell')[0]?.textContent)
const head = (name: string) => screen.getByRole('columnheader', { name: new RegExp(name) })

const SET: Row[] = [
  { ticker: 'AAA', name: 'beta corp', cost: '2.5000' },
  { ticker: 'BBB', name: 'Alpha corp', market: 'TH', cost: null },
  { ticker: 'CCC', name: 'Gamma corp', cost: '0.0001' },
  { ticker: 'DDD', name: 'alpha corp', market: 'TH', cost: '100000.0000' },
  { ticker: 'EEE', name: 'Delta', cost: '99999.9999' },
]

describe('holdings table cases (data-tables FR-020, FR-021)', () => {
  it('TC-C-2133 Name sorts case-insensitively with ties by ticker, both directions', async () => {
    await open('/portfolios/dime?sort=name', SET)
    await waitFor(() => expect(order()).toEqual(['BBB', 'DDD', 'AAA', 'EEE', 'CCC']))
  })
  it('TC-C-2133 Market sorts case-insensitively with ties by ticker', async () => {
    await open('/portfolios/dime?sort=market', SET)
    await waitFor(() => expect(order()).toEqual(['BBB', 'DDD', 'AAA', 'CCC', 'EEE']))
  })
  it('TC-C-2133 Average cost compares exactly, an unknown cost is last in both directions, and the first press is descending', async () => {
    const { router } = await open('/portfolios/dime', SET)
    await userEvent.click(screen.getByRole('button', { name: 'Sort by Avg cost' }))
    await waitFor(() => expect(router.state.location.search).toBe('?sort=averageCost'))
    await waitFor(() => expect(order()).toEqual(['DDD', 'EEE', 'AAA', 'CCC', 'BBB']))
    await userEvent.click(screen.getByRole('button', { name: 'Sort by Avg cost' }))
    await waitFor(() => expect(router.state.location.search).toBe('?sort=averageCost&dir=asc'))
    await waitFor(() => expect(order()).toEqual(['CCC', 'AAA', 'EEE', 'DDD', 'BBB']))
  })
  it('TC-C-2133 the first press of Name is ascending', async () => {
    const { router } = await open('/portfolios/dime', SET)
    await userEvent.click(screen.getByRole('button', { name: 'Sort by Name' }))
    await waitFor(() => expect(router.state.location.search).toBe('?sort=name'))
    await waitFor(() => expect(head('Name')).toHaveAttribute('aria-sort', 'ascending'))
  })

  it.each([[360, ['Ticker'], ['Name']], [640, ['Ticker', 'Name'], ['Market']]])('TC-C-2134 at %i px a table with %j pinned and %j not', async (width, pinned, free) => {
    vi.stubGlobal('matchMedia', mediaAt(width))
    await open('/portfolios/dime', SET)
    expect(screen.getAllByRole('table')).toHaveLength(1)
    for (const n of pinned) expect(head(n).style.position, n).toBe('sticky')
    for (const n of free) expect(head(n).style.position, n).toBe('')
  })

  it('TC-C-2135 with Name hidden at 1024 px Ticker alone is pinned and the choice is stored under holdings', async () => {
    await open('/portfolios/dime', SET)
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Name' }))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('columnheader', { name: /^Name/, hidden: true })).toBeNull())
    expect(head('Ticker').style.position).toBe('sticky')
    expect(head('Market').style.position).toBe('')
    expect(JSON.parse(localStorage.getItem(DATA_TABLE_STORAGE_KEY) as string).hidden).toEqual({ holdings: ['name'] })
  })

  it('TC-C-2110 the holdings Columns menu lists the hideable columns then Reset columns', async () => {
    await open('/portfolios/dime', SET)
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitemcheckbox').map((i) => i.textContent)).toEqual(['Name', 'Market', 'Shares', 'Avg cost', 'Cost basis', 'Weight'])
    expect(within(menu).getByRole('menuitem', { name: 'Reset columns' })).toBeInTheDocument()
  })
})
