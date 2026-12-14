import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { adbeFinancials } from '@/test/financials-fixtures'
import { makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const stock = makeStock({ ticker: 'ADBE', name: 'Adobe Inc.' })
const FIN = `GET /stocks/${stock.id}/financials`
const api = (financials: unknown = adbeFinancials()) =>
  new StubApi({
    [`GET /stocks/${stock.id}`]: stock,
    [`GET /stocks/${stock.id}/theses`]: { items: [] },
    [FIN]: financials,
    'GET /lists': { items: [] },
    'GET /stocks': { items: [stock] },
  })

const tab = (name: string) => screen.getByRole('tab', { name })
const panel = () => document.getElementById(tab('Financials').getAttribute('aria-controls') as string) as HTMLElement
let router: ReturnType<typeof renderApp>['router']
const open = async (query = '?tab=financials', stub = api(), waitForTable = true) => {
  ;({ router } = renderApp(`/stocks/${stock.id}${query}`, stub))
  await screen.findByRole('heading', { level: 1, name: /ADBE/ })
  if (waitForTable) await within(panel()).findByRole('region')
  else await within(panel()).findByRole('heading', { level: 2, name: 'Financials' })
  return stub
}
const headers = () => within(panel()).getAllByRole('columnheader').map((h) => h.textContent)
const rowOf = (label: string) => within(panel()).getByRole('button', { name: label }).closest('tr') as HTMLElement

describe('Financials tab', () => {
  it('TC-U-2634: income annual, collapsed, TTM first, margins and the source line', async () => {
    await open()
    expect(headers()).toEqual(['Breakdown', 'TTM', '2025-11-30', '2024-11-30', '2023-11-30', '2022-11-30'])
    const table = within(panel()).getByRole('table')
    expect(within(table).getByRole('button', { name: 'Total Revenue' })).toHaveAttribute('aria-expanded', 'false')
    expect(within(table).queryByText('Business Revenue')).not.toBeInTheDocument()
    expect(within(rowOf('Total Revenue')).getAllByRole('cell')[1]).toHaveTextContent('25,970,000')
    const gross = within(table).getByText('Gross margin').closest('tr') as HTMLElement
    expect(within(gross).getAllByRole('cell')[1]).toHaveTextContent('89.3 %')
    const net = within(table).getByText('Net margin').closest('tr') as HTMLElement
    expect(within(net).getAllByRole('cell')[3]).toHaveTextContent('25.9 %')
    expect(within(panel()).getByText(/^USD · in thousands, except per-share and ratio figures · Yahoo Finance, 1[01] Dec 2026$/)).toBeInTheDocument()
    expect(tab('Financials')).toHaveAttribute('aria-selected', 'true')
  })

  it('TC-U-2633: switches and Expand all send no request and the tab keeps its view', async () => {
    const user = userEvent.setup()
    const stub = await open('')
    const before = stub.calls.length
    await user.click(tab('Financials'))
    await waitFor(() => expect(tab('Financials')).toHaveAttribute('aria-selected', 'true'))
    // The tab shows at once but its address write can wait for a navigation; switch only once the address has it.
    await waitFor(() => expect(router.state.location.search).toContain('tab=financials'))
    await user.click(within(panel()).getByRole('button', { name: 'Balance sheet' }))
    await user.click(within(panel()).getByRole('button', { name: 'Quarterly' }))
    await user.click(within(panel()).getByRole('button', { name: 'Expand all' }))
    // The switches redraw the table; a loaded machine reads it before the redraw, so wait for it.
    await waitFor(() => expect(headers()[1]).toBe('2026-08-31'))
    const cash = within(panel()).getAllByText('Cash')[0]!.closest('tr') as HTMLElement
    await waitFor(() => expect(cash).toHaveAttribute('data-depth', '4'))
    expect(within(panel()).getByRole('button', { name: 'Collapse all' })).toBeInTheDocument()
    await user.click(tab('Overview'))
    await waitFor(() => expect(panel()).toHaveAttribute('data-state', 'inactive'))
    await user.click(tab('Financials'))
    await waitFor(() => expect(panel()).toHaveAttribute('data-state', 'active'))
    expect(within(panel()).getByRole('button', { name: 'Balance sheet' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(panel()).getByRole('button', { name: 'Quarterly' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(panel()).getAllByText('Cash')[0]).toBeInTheDocument()
    expect(stub.calls.length).toBe(before)
  })

  it('expanding a row shows its children indented and survives a frequency switch', async () => {
    const user = userEvent.setup()
    await open()
    await user.click(within(panel()).getByRole('button', { name: 'Total Revenue' }))
    const child = within(panel()).getByText('Business Revenue').closest('tr') as HTMLElement
    expect(child).toHaveAttribute('data-depth', '1')
    expect(child).toHaveAttribute('aria-level', '2')
    await user.click(within(panel()).getByRole('button', { name: 'Quarterly' }))
    expect(within(panel()).getByRole('button', { name: 'Total Revenue' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('a bad fin or freq shows the default and one note inside the Financials panel only', async () => {
    await open('?tab=financials&fin=x&freq=y')
    expect(within(panel()).getByRole('button', { name: 'Income statement' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(panel()).getByRole('status').querySelectorAll('p')).toHaveLength(2)
    expect(screen.getAllByText(/isn't a (statement|frequency)/).every((n) => panel().contains(n))).toBe(true)
  })

  it('an empty statement shows the empty card', async () => {
    const user = userEvent.setup()
    await open('?tab=financials&fin=cashflow', api({ ...adbeFinancials(), statements: { ...adbeFinancials().statements, cashflow: { items: [], annual: { periods: [], values: {}, provider: {} }, quarterly: { periods: [], values: {}, provider: {} } } } }), false)
    expect(within(panel()).getByText('No annual cash flow statement yet')).toBeInTheDocument()
    expect(within(panel()).queryByRole('button', { name: 'Expand all' })).not.toBeInTheDocument()
    await user.click(within(panel()).getByRole('button', { name: 'Income statement' }))
    expect(await within(panel()).findByRole('region')).toBeInTheDocument()
  })

  it('TC-U-2635: a failed read is contained in the Financials panel', async () => {
    const user = userEvent.setup()
    const stub = api()
    stub.on(FIN, () => {
      throw new ApiError(500, { code: 'internal', detail: 'boom' })
    })
    renderApp(`/stocks/${stock.id}?tab=financials`, stub)
    await screen.findByRole('heading', { level: 1, name: /ADBE/ })
    expect(await within(panel()).findByText("Couldn't load the financials.")).toBeInTheDocument()
    expect(within(panel()).getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    await user.click(tab('Overview'))
    expect(await screen.findByRole('heading', { name: 'Thesis' })).toBeVisible()
  })
})
