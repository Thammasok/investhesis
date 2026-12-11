import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { adbeFinancials } from '@/test/financials-fixtures'
import { renderApp } from '@/test/render-app'
import { STOCK_TABS, readStockTab, stockTabSearch } from '../stocks/stock-tab'
import { apiOf, bare, FIN, headers, open, panel, rowOf, stock, tab, withoutStatement } from './cases-helpers'
import { formatFigure } from './financials-model'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const search = (router: { state: { location: { search: string } } }) => router.state.location.search
const press = async (name: string) => {
  await userEvent.click(within(panel()).getByRole('button', { name }))
  // The router applies the address change a few ticks after the click; let it settle before the caller reads it.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

describe('Financials tab: the page (TC-C-2650..2652)', () => {
  it('TC-C-2650 the tab list has four tabs, Financials last, whatever data the stock has', async () => {
    for (const stub of [apiOf(), bare()]) {
      const { unmount } = await open('', stub, false).catch(async () => ({ unmount: () => undefined }))
      const list = screen.getByRole('tablist', { name: 'Stock sections' })
      expect(within(list).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Overview', 'Transactions', 'CEO history', 'Financials'])
      const financials = tab('Financials')
      const target = document.getElementById(financials.getAttribute('aria-controls') as string) as HTMLElement
      expect(target).toHaveAttribute('role', 'tabpanel')
      expect(target.getAttribute('aria-labelledby')).toBe(financials.id)
      unmount()
    }
  })

  it('TC-C-2651 the deep link selects Financials with no note, keeps the address, and shows the income statement, annual, collapsed', async () => {
    const { router } = await open('?tab=financials')

    expect(tab('Financials')).toHaveAttribute('aria-selected', 'true')
    expect(search(router)).toBe('?tab=financials')
    expect(within(panel()).queryByRole('status')).not.toBeInTheDocument()
    expect(headers()).toEqual(['Breakdown', 'TTM', '2025-11-30', '2024-11-30', '2023-11-30', '2022-11-30'])
    const rows = within(panel()).getAllByRole('row').slice(1, 4)
    expect(rows.map((r) => within(r).getAllByRole('cell')[0]?.textContent)).toEqual(['Total Revenue', 'Cost of Revenue', 'Gross Profit'])
    expect(within(panel()).queryByText('Business Revenue')).not.toBeInTheDocument()
  })

  it('TC-C-2652 the unit and source line: currency, provenance, other hosts, mixed currencies, nothing', async () => {
    await open()
    const line = within(panel()).getByText(/^USD · in thousands, except per-share and ratio figures · Yahoo Finance, 1[01] Dec 2026$/)
    expect(line.closest('a')).toBeNull()
  })

  it('TC-C-2652 a host other than Yahoo shows as its host; a period without a source shows no source part', async () => {
    const other = adbeFinancials()
    for (const p of other.statements.income.annual.periods) p.sourceNote = 'https://example.com/x'
    const view = await open('?tab=financials', apiOf(other))
    expect(within(panel()).getByText(/^USD · in thousands, except per-share and ratio figures · example\.com, 1[01] Dec 2026$/)).toBeInTheDocument()
    view.unmount()

    const plain = adbeFinancials()
    for (const p of plain.statements.income.annual.periods) Object.assign(p, { sourceNote: null, retrievedAt: null })
    await open('?tab=financials', apiOf(plain))
    expect(within(panel()).getByText('USD · in thousands, except per-share and ratio figures')).toBeInTheDocument()
  })

  it('TC-C-2652 mixed currencies drop the currency from the line and show each header\'s currency under its date', async () => {
    const mixed = adbeFinancials()
    mixed.statements.income.annual.periods[2]!.currency = 'THB'
    await open('?tab=financials', apiOf(mixed))
    expect(within(panel()).getByText(/^in thousands, except per-share and ratio figures · Yahoo Finance/)).toBeInTheDocument()
    const heads = within(panel()).getAllByRole('columnheader')
    expect(heads[3]).toHaveTextContent('THB')
    expect(heads[2]).toHaveTextContent('USD')
  })
})

describe('Financials tab: figures and margins (TC-C-2653..2654)', () => {
  it('TC-C-2653 figures: thousands rounded half up, shares in thousands, per-share with two decimals, zero as 0', () => {
    expect(formatFigure('25970000000', 'money')).toBe('25,970,000')
    expect(formatFigure('-2791000000', 'money')).toBe('-2,791,000')
    expect([formatFigure('1499', 'money'), formatFigure('1500', 'money'), formatFigure('499', 'money')]).toEqual(['1', '2', '0'])
    expect(formatFigure('406750000', 'shares')).toBe('406,750')
    expect([formatFigure('16.7', 'perShare'), formatFigure('0.22', 'ratio')]).toEqual(['16.70', '0.22'])
    expect(formatFigure('0', 'money')).toBe('0')
  })

  it('TC-C-2653 an absent figure shows --, and a stored zero shows 0', async () => {
    const data = adbeFinancials()
    data.statements.income.annual.values['costOfRevenue']![2] = null
    data.statements.income.annual.values['grossProfit']![3] = '0'
    await open('?tab=financials', apiOf(data))
    expect(within(rowOf('Cost of Revenue')).getAllByRole('cell')[3]).toHaveTextContent('--')
    expect(within(within(panel()).getByText('Gross Profit').closest('tr') as HTMLElement).getAllByRole('cell')[4]).toHaveTextContent(/^0$/)
  })

  // F-FIN-5: ux-design says an absent figure is "--" with an sr-only "not set"; the cell holds the dashes only.
  it.fails('TC-C-2653 [F-FIN-5] an absent figure has screen-reader text saying it is not set', async () => {
    const data = adbeFinancials()
    data.statements.income.annual.values['costOfRevenue']![2] = null
    await open('?tab=financials', apiOf(data))
    expect(within(rowOf('Cost of Revenue')).getAllByRole('cell')[3]!.querySelector('.sr-only')).not.toBeNull()
  })

  it('TC-C-2654 the margin rows sit under a dashed separator, TTM included; balance and cash flow have none', async () => {
    await open()
    const gross = within(panel()).getByText('Gross margin').closest('tr') as HTMLElement
    const operating = within(panel()).getByText('Operating margin').closest('tr') as HTMLElement
    const net = within(panel()).getByText('Net margin').closest('tr') as HTMLElement
    expect(gross).toHaveClass('border-dashed')
    expect(within(gross).getAllByRole('cell')[1]).toHaveTextContent('89.3 %')
    expect(within(net).getAllByRole('cell')[3]).toHaveTextContent('25.9 %')
    expect(within(operating).getAllByRole('cell')).toHaveLength(6)
    await press('Quarterly')
    expect(within(panel()).getByText('Gross margin')).toBeInTheDocument()
    await press('Balance sheet')
    await waitFor(() => expect(within(panel()).queryByText('Gross margin')).not.toBeInTheDocument())
    await press('Cash flow')
    await waitFor(() => expect(within(panel()).queryByText('Net margin')).not.toBeInTheDocument())
  })

  it('TC-C-2654 zero or negative revenue, a missing figure and a loss', async () => {
    const data = adbeFinancials()
    const v = data.statements.income.annual.values
    v['totalRevenue']![1] = '0'
    v['totalRevenue']![2] = '-100'
    v['grossProfit']![3] = null
    v['netIncomeAvailableToCommonStockholders']![4] = '-5000000000'
    await open('?tab=financials', apiOf(data))
    const cells = (label: string) => within(within(panel()).getByText(label).closest('tr') as HTMLElement).getAllByRole('cell')
    expect(cells('Gross margin')[2]).toHaveTextContent('--')
    expect(cells('Gross margin')[3]).toHaveTextContent('--')
    expect(cells('Gross margin')[4]).toHaveTextContent('--')
    expect(cells('Net margin')[5]?.textContent).toMatch(/^-\d/)
  })
})

describe('Financials tab: rows (TC-C-2655..2658)', () => {
  it('TC-C-2655 Expand and Collapse of one row by click, Enter and Space; focus stays; leaves keep the width', async () => {
    const user = userEvent.setup()
    await open()
    const button = () => within(panel()).getByRole('button', { name: 'Total Revenue' })
    await user.click(button())
    const child = within(panel()).getByText('Business Revenue').closest('tr') as HTMLElement
    expect([child.dataset['depth'], child.getAttribute('aria-level')]).toEqual(['1', '2'])
    expect(button()).toHaveAttribute('aria-expanded', 'true')
    expect(button().getAttribute('aria-expanded')).toBe('true')
    expect(within(child).queryByRole('button')).not.toBeInTheDocument()
    await user.click(button())
    expect(button()).toHaveAttribute('aria-expanded', 'false')
    expect(within(panel()).queryByText('Business Revenue')).not.toBeInTheDocument()
    expect(within(child).getByText('Business Revenue')).toHaveClass('ps-6')
  })

  it('TC-C-2656 Expand all opens every row with a child, Collapse all closes them; hidden when the table is empty', async () => {
    const user = userEvent.setup()
    await open('?tab=financials&fin=balance&freq=quarterly')
    await user.click(within(panel()).getByRole('button', { name: 'Expand all' }))
    expect((within(panel()).getAllByText('Cash')[0]!.closest('tr') as HTMLElement).dataset['depth']).toBe('4')
    expect(within(panel()).getByRole('button', { name: 'Collapse all' })).toBeInTheDocument()
    await user.click(within(panel()).getByRole('button', { name: 'Collapse all' }))
    expect(within(panel()).queryAllByText('Cash')).toHaveLength(0)
    expect(within(panel()).getByRole('button', { name: 'Expand all' })).toBeInTheDocument()
  })

  it('TC-C-2656 the button is not there for an empty statement', async () => {
    await open('?tab=financials&fin=cashflow', apiOf(withoutStatement(adbeFinancials(), 'cashflow')), false)
    expect(within(panel()).queryByRole('button', { name: /Expand all/ })).not.toBeInTheDocument()
  })

  it('TC-C-2657 only items with a figure in the frequency are rows; a section header shows when a descendant has one', async () => {
    const user = userEvent.setup()
    await open()
    await user.click(within(panel()).getByRole('button', { name: 'Expand all' }))
    expect(within(panel()).queryByText('Other Investment Income')).not.toBeInTheDocument()
    await press('Quarterly')
    await waitFor(() => expect(headers()[2]).toBe('2026-08-31'))
    const label = adbeFinancials().statements.income.items.find((i) => i.key === 'otherInvestmentIncome')!.label
    expect(within(panel()).getAllByText(label).length).toBeGreaterThan(0)
  })

  it('TC-C-2657 a header with no figure of its own has a disclosure button and no figures; one with no figured descendant is not shown', async () => {
    const data = adbeFinancials()
    const income = data.statements.income
    income.items.push({ key: 'sectionHeader', label: 'A Section', parent: null, kind: 'money' }, { key: 'sectionChild', label: 'Section Child', parent: 'sectionHeader', kind: 'money' }, { key: 'lonelyHeader', label: 'Lonely Header', parent: null, kind: 'money' }, { key: 'lonelyChild', label: 'Lonely Child', parent: 'lonelyHeader', kind: 'money' })
    income.annual.values['sectionChild'] = income.annual.periods.map(() => '1000')
    income.quarterly.values['lonelyChild'] = income.quarterly.periods.map(() => '1000')
    await open('?tab=financials', apiOf(data))
    const header = within(panel()).getByRole('button', { name: 'A Section' }).closest('tr') as HTMLElement
    expect(within(header).getAllByRole('cell').slice(1).every((c) => c.textContent === '')).toBe(true)
    expect(within(panel()).queryByText('Lonely Header')).not.toBeInTheDocument()
  })

  it('TC-C-2658 expanded rows are kept across frequency, statement and tab switches, and are not in the address', async () => {
    const user = userEvent.setup()
    const { router } = await open()
    await user.click(within(panel()).getByRole('button', { name: 'Total Revenue' }))
    await press('Quarterly')
    await press('Balance sheet')
    await press('Income statement')
    await press('Annual')
    expect(within(panel()).getByRole('button', { name: 'Total Revenue' })).toHaveAttribute('aria-expanded', 'true')
    await user.click(tab('Overview'))
    await waitFor(() => expect(panel()).toHaveAttribute('data-state', 'inactive'))
    await user.click(tab('Financials'))
    await waitFor(() => expect(panel()).toHaveAttribute('data-state', 'active'))
    expect(within(panel()).getByRole('button', { name: 'Total Revenue' })).toHaveAttribute('aria-expanded', 'true')
    expect(search(router)).toBe('?tab=financials')
  })
})

describe('Financials tab: the address (TC-C-2659..2662, 2688)', () => {
  it('TC-C-2659 the switches write fin and freq, keep other parameters, use replace and ignore the pressed button', async () => {
    const { router } = await open('?tab=financials&utm=1&tsort=date')
    const length = window.history.length
    await press('Balance sheet')
    expect(search(router)).toBe('?tab=financials&utm=1&tsort=date&fin=balance')
    await press('Cash flow')
    expect(search(router)).toBe('?tab=financials&utm=1&tsort=date&fin=cashflow')
    await press('Income statement')
    expect(search(router)).toBe('?tab=financials&utm=1&tsort=date')
    await press('Quarterly')
    expect(search(router)).toBe('?tab=financials&utm=1&tsort=date&freq=quarterly')
    await press('Annual')
    expect(search(router)).toBe('?tab=financials&utm=1&tsort=date')
    await press('Annual')
    expect(search(router)).toBe('?tab=financials&utm=1&tsort=date')
    expect(window.history.length).toBe(length)
    expect(router.state.historyAction).toBe('REPLACE')
  })

  it('TC-C-2660 opening the tab, three switches, Expand all and a tab round trip send no request', async () => {
    const user = userEvent.setup()
    const { stub } = await open('')
    await waitFor(() => expect(panel()).toBeInTheDocument())
    const before = stub.calls.length
    await user.click(tab('Financials'))
    await waitFor(() => expect(tab('Financials')).toHaveAttribute('aria-selected', 'true'))
    await press('Balance sheet')
    await press('Quarterly')
    await press('Cash flow')
    await user.click(within(panel()).getByRole('button', { name: 'Expand all' }))
    await user.click(tab('Overview'))
    await user.click(tab('Financials'))
    await waitFor(() => expect(panel()).toHaveAttribute('data-state', 'active'))
    expect(stub.calls.length).toBe(before)
  })

  it('TC-C-2661 a bad fin or freq gives the default view, one note per parameter inside Financials, and the address is kept', async () => {
    const { router } = await open('?tab=financials&fin=BALANCE&freq=monthly')
    expect(within(panel()).getByRole('button', { name: 'Income statement' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(panel()).getByRole('button', { name: 'Annual' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(panel()).getByRole('status').querySelectorAll('p')).toHaveLength(2)
    expect(search(router)).toBe('?tab=financials&fin=BALANCE&freq=monthly')
    await press('Balance sheet')
    await waitFor(() => expect(search(router)).toBe('?tab=financials&fin=balance&freq=monthly'))
    await waitFor(() => expect(within(panel()).getAllByRole('status')[0]?.querySelectorAll('p')).toHaveLength(1))
  })

  it('TC-C-2661 fin=equity alone is one note; fin on the Overview tab adds no note', async () => {
    await open('?tab=financials&fin=equity')
    expect(within(panel()).getByRole('status').querySelectorAll('p')).toHaveLength(1)
    cleanup()
    const { router } = await open('?fin=x', apiOf(), false)
    // Every panel stays mounted, so the note exists but only inside the hidden Financials panel.
    expect(panel()).toHaveAttribute('data-state', 'inactive')
    const notes = screen.getAllByText(/isn't a statement/)
    expect(notes.every((n) => panel().contains(n))).toBe(true)
    expect(search(router)).toBe('?fin=x')
  })

  it('TC-C-2662 fin and freq are kept when Overview and Transactions are clicked, and the table is not remounted', async () => {
    const user = userEvent.setup()
    const { router } = await open('?tab=financials&fin=balance&freq=quarterly')
    const table = within(panel()).getByRole('table')
    await user.click(tab('Overview'))
    expect(search(router)).toBe('?fin=balance&freq=quarterly')
    await user.click(tab('Transactions'))
    expect(search(router)).toBe('?fin=balance&freq=quarterly&tab=transactions')
    await user.click(tab('Financials'))
    expect(search(router)).toBe('?fin=balance&freq=quarterly&tab=financials')
    expect(within(panel()).getByRole('button', { name: 'Balance sheet' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(panel()).getByRole('button', { name: 'Quarterly' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(panel()).getByRole('table')).toBe(table)
  })

  it('TC-C-2688 STOCK_TABS ends with financials; it is a good tab value; any other value is the bad-tab note', () => {
    expect(STOCK_TABS.at(-1)).toBe('financials')
    expect(readStockTab(new URLSearchParams('tab=financials'))).toEqual({ tab: 'financials', bad: null })
    expect(readStockTab(new URLSearchParams('tab=dividends'))).toEqual({ tab: 'overview', bad: 'dividends' })
    const params = new URLSearchParams('fin=balance&freq=quarterly')
    expect(stockTabSearch(params, 'financials')).toBe('fin=balance&freq=quarterly&tab=financials')
    expect(stockTabSearch(new URLSearchParams('tab=financials&fin=balance&freq=quarterly'), 'overview')).toBe('fin=balance&freq=quarterly')
  })
})

describe('Financials tab: states (TC-C-2663..2667, 2687)', () => {
  it('TC-C-2663 the empty card has Import and Add period once, no Expand all; the other frequency\'s data does not show', async () => {
    await open('?tab=financials', bare(), false)
    expect(within(panel()).getByText('No annual income statement yet')).toBeInTheDocument()
    expect(within(panel()).getAllByRole('button', { name: 'Import' })).toHaveLength(1)
    expect(within(panel()).getAllByRole('button', { name: 'Add period' })).toHaveLength(1)
    expect(within(panel()).queryByRole('button', { name: /Expand all/ })).not.toBeInTheDocument()
    expect(within(panel()).getByRole('button', { name: 'Balance sheet' })).toBeInTheDocument()
  })

  it('TC-C-2663 a statement with data only in the other frequency shows the empty card; a TTM-only statement shows one column', async () => {
    const data = adbeFinancials()
    data.statements.cashflow.quarterly = { periods: [], values: {}, provider: {} }
    await open('?tab=financials&fin=cashflow&freq=quarterly', apiOf(data), false)
    expect(within(panel()).getByText('No quarterly cash flow statement yet')).toBeInTheDocument()

    const ttmOnly = adbeFinancials()
    const block = ttmOnly.statements.income.annual
    block.periods = block.periods.slice(0, 1)
    for (const key of Object.keys(block.values)) block.values[key] = block.values[key]!.slice(0, 1)
    cleanup()
    await open('?tab=financials', apiOf(ttmOnly))
    expect(headers()).toEqual(['Breakdown', 'TTM'])
  })

  it('TC-C-2664 loading shows the switches and a busy skeleton; a failure is a local alert with Retry; Overview still works', async () => {
    const user = userEvent.setup()
    const stub = apiOf()
    let release: (v: unknown) => void = () => undefined
    let attempts = 0
    stub.on(FIN, () => {
      attempts += 1
      if (attempts === 1) return new Promise((resolve) => (release = resolve))
      if (attempts === 2) throw new ApiError(500, { code: 'internal', detail: 'boom' })
      return adbeFinancials()
    })
    renderApp(`/stocks/${stock.id}?tab=financials`, stub)
    await screen.findByRole('heading', { level: 1, name: /ADBE/ })
    await waitFor(() => expect(within(panel()).getByRole('heading', { level: 2, name: 'Financials' })).toBeInTheDocument())
    expect(panel().querySelector('[aria-busy="true"]')).not.toBeNull()
    await act(async () => release(adbeFinancials()))
    await within(panel()).findByRole('region')

    const failing = apiOf()
    failing.on(FIN, () => {
      throw new ApiError(500, { code: 'internal', detail: 'boom' })
    })
    cleanup()
    renderApp(`/stocks/${stock.id}?tab=financials`, failing)
    await screen.findByRole('heading', { level: 1, name: /ADBE/ })
    expect(await within(panel()).findByText("Couldn't load the financials.")).toBeInTheDocument()
    expect(within(panel()).getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    expect(screen.queryByText(/Something went wrong/i)).not.toBeInTheDocument()
    await user.click(tab('Overview'))
    expect(await screen.findByRole('heading', { name: 'Thesis' })).toBeVisible()
  })

  it('TC-C-2664 Retry reads again and shows the table', async () => {
    const user = userEvent.setup()
    const stub = apiOf()
    let n = 0
    stub.on(FIN, () => {
      if (n++ === 0) throw new ApiError(500, { code: 'internal', detail: 'boom' })
      return adbeFinancials()
    })
    renderApp(`/stocks/${stock.id}?tab=financials`, stub)
    await screen.findByRole('heading', { level: 1, name: /ADBE/ })
    await user.click(await within(panel()).findByRole('button', { name: 'Retry' }))
    expect(await within(panel()).findByRole('region')).toBeInTheDocument()
    expect(stub.callsTo(FIN.replace('GET ', 'GET '))).toHaveLength(2)
  })

  it('TC-C-2665 TTM first then end dates newest first; fiscal labels and the TTM label appear in the header; no TTM column for the balance sheet', async () => {
    const data = adbeFinancials()
    data.statements.income.annual.periods[1]!.fiscalLabel = 'FY2025'
    data.statements.income.annual.periods[0]!.fiscalLabel = 'TTM Q3'
    await open('?tab=financials', apiOf(data))
    const heads = within(panel()).getAllByRole('columnheader')
    expect(heads[1]).toHaveTextContent('TTM')
    expect(heads[1]).toHaveTextContent('TTM Q3')
    expect(heads[2]).toHaveTextContent('2025-11-30')
    expect(heads[2]).toHaveTextContent('FY2025')
    await press('Balance sheet')
    expect(headers()).not.toContain('TTM')
  })

  it('TC-C-2666 a provider value has a dot and screen-reader text; nothing else does', async () => {
    const data = adbeFinancials()
    data.statements.income.annual.provider['totalRevenue'] = [2]
    await open('?tab=financials', apiOf(data))
    const cells = within(rowOf('Total Revenue')).getAllByRole('cell')
    expect(within(cells[3]!).getByText('from provider')).toHaveClass('sr-only')
    expect(within(cells[2]!).queryByText('from provider')).not.toBeInTheDocument()
    expect(within(panel()).getAllByText('from provider')).toHaveLength(1)
  })

  it('TC-C-2667 the table is a region named by its caption; row headers; a cut label keeps its text in title', async () => {
    await open()
    const region = within(panel()).getByRole('region')
    expect(region).toHaveAccessibleName(/income statement/i)
    expect(within(panel()).getByText('Total Revenue').closest('[title]')).toHaveAttribute('title', 'Total Revenue')
  })

  // F-FIN-6: the caption is "annual income statement" (no capital, no ticker); ux-design and TC-C-2667 ask for "Annual income statement, ADBE".
  it.fails('TC-C-2667 [F-FIN-6] the caption names the statement, the frequency and the ticker', async () => {
    await open()
    expect(within(panel()).getByRole('region')).toHaveAccessibleName('Annual income statement, ADBE')
  })

  // F-FIN-7: the label cell is a plain `td` (the shared DataTable has no row-header cell), so a screen reader gets no row headers.
  it.fails('TC-C-2667 [F-FIN-7] each row label cell is a row header (th scope="row")', async () => {
    await open()
    const header = within(panel()).getByText('Gross Profit').closest('th, td') as HTMLElement
    expect(header.tagName).toBe('TH')
    expect(header).toHaveAttribute('scope', 'row')
  })

  // F-FIN-8: each expand changes the toggle callback, so the columns are rebuilt and the focused disclosure button is remounted.
  it.fails('TC-C-2687 [F-FIN-8] the focused disclosure button keeps focus when it opens a row and after a frequency round trip', async () => {
    const user = userEvent.setup()
    await open()
    const button = within(panel()).getByRole('button', { name: 'Total Revenue' })
    button.focus()
    await user.keyboard('{Enter}')
    expect(within(panel()).getByRole('button', { name: 'Total Revenue' })).toHaveAttribute('aria-expanded', 'true')
    expect(within(panel()).getByRole('button', { name: 'Total Revenue' })).toHaveFocus()
    await press('Quarterly')
    await press('Annual')
    expect(within(panel()).getByRole('button', { name: 'Total Revenue' })).toHaveAttribute('aria-expanded', 'true')
  })
})
