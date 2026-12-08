import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { positionOf, positionsOf, type Transaction } from '@investhesis/domain'
import { describe, expect, it, vi } from 'vitest'
import { englishLeaks } from '@/i18n/cases-helpers'
import { withLanguage } from '@/test/i18n'
import { localToday } from './transaction-form-model'
import { api, entry, open, position, section, stock } from './test-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const D = '00000000-0000-7000-8000-0000000000d1'
const S = '00000000-0000-7000-8000-0000000000d2'
const M = '00000000-0000-7000-8000-0000000000d3'
const NAMES = new Map([[D, 'Dime'], [S, 'SBITO'], [M, 'Main']])
const portfolios = (...ids: string[]) => ({ items: ids.map((id) => ({ id, name: NAMES.get(id), description: null, currency: 'USD', transactions: 1 })) })
/** The API's answer: positions per portfolio in name order, newest trade first. */
const read = (log: Transaction[]) => ({
  position: positionOf(log),
  positions: [...positionsOf(log).byPortfolio].map(([portfolioId, p]) => ({ portfolioId, position: p })).sort((a, b) => NAMES.get(a.portfolioId)!.localeCompare(NAMES.get(b.portfolioId)!)),
  heldUnknown: false,
  transactions: [...log].sort((a, b) => b.date.localeCompare(a.date) || b.seq - a.seq),
})
const base = `/stocks/${stock.id}/transactions`
const t = (portfolioId: string, over: Partial<Transaction> = {}) => entry({ portfolioId, ...over })

async function openAdd() {
  const add = await waitFor(() => {
    const button = within(section()).getAllByRole('button', { name: /Add (trade|buy)/ })[0]!
    expect(button).not.toHaveAttribute('aria-disabled', 'true')
    return button
  })
  await userEvent.click(add)
  return within(await screen.findByRole('dialog'))
}

describe('stock page with portfolios', () => {
  it('TC-U-1980 the breakdown appears only with trades in 2+ portfolios, sold-out rows kept', async () => {
    const s1 = [t(D, { shares: '15.0000' }), t(S, { shares: '10.0000', price: '111.0000' }), t(M, { shares: '3.0000', date: '2026-01-01' }), t(M, { type: 'sell', shares: '3.0000', date: '2026-02-01' })]
    const stubs = api(read(s1), { 'GET /portfolios': portfolios(D, S, M) })
    open(stubs)
    const card = await waitFor(() => {
      const el = position()
      expect(within(el).getByRole('heading', { name: 'By portfolio' })).toBeInTheDocument()
      return el
    })
    expect(within(card).getByRole('link', { name: 'Dime' })).toHaveAttribute('href', `/portfolios/${D}`)
    expect(within(card).getByRole('link', { name: 'SBITO' })).toBeInTheDocument()
    expect(within(card).getByText('Sold out')).toBeInTheDocument()
  })

  it('TC-U-1980 a stock in one portfolio has no breakdown and no picker', async () => {
    const stubs = api(read([t(D, { shares: '5.0000' })]), { 'GET /portfolios': portfolios(D, S) })
    open(stubs)
    await screen.findAllByText('Shares')
    expect(screen.queryByRole('heading', { name: 'By portfolio' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Show trades from' })).not.toBeInTheDocument()
  })

  it('TC-U-1981 the picker narrows the list without a request', async () => {
    const log = [t(D, { date: '2026-01-01' }), t(D, { date: '2026-01-02' }), t(D, { date: '2026-01-03' }), t(D, { date: '2026-01-04' }), t(S, { date: '2026-02-01' }), t(S, { date: '2026-02-02' })]
    const stubs = api(read(log), { 'GET /portfolios': portfolios(D, S) })
    open(stubs)
    const picker = await screen.findByRole('combobox', { name: 'Show trades from' })
    expect(within(section()).getByText('6 trades')).toBeInTheDocument()
    const before = stubs.calls.length
    await userEvent.click(picker)
    await userEvent.click(await screen.findByRole('option', { name: /^SBITO/ }))
    await waitFor(() => expect(within(section()).getByText('2 of 6')).toBeInTheDocument())
    expect(within(section()).getAllByRole('row')).toHaveLength(3)
    expect(stubs.calls.length).toBe(before)
  })
})

describe('trade dialog with portfolios', () => {
  it('TC-U-1982 the default is the newest trade’s portfolio, else the first', async () => {
    const stubs = api(read([t(D, { date: '2026-01-01' }), t(S, { date: '2026-03-01' })]), { 'GET /portfolios': portfolios(D, S) })
    open(stubs)
    let d = await openAdd()
    expect(d.getByRole('combobox', { name: 'Portfolio' })).toHaveTextContent('SBITO')
  })

  it('TC-U-1982 with no trades the first portfolio is preselected', async () => {
    const stubs = api(read([]), { 'GET /portfolios': portfolios(D, S) })
    open(stubs)
    const d = await openAdd()
    expect(d.getByRole('combobox', { name: 'Portfolio' })).toHaveTextContent('Dime')
  })

  it('TC-U-1983 with no portfolio the select offers Main (new) and the body has no portfolioId', async () => {
    const stubs = api(read([]), { 'GET /portfolios': { items: [] } })
    const saved = t(M, { date: localToday() })
    stubs.on(`POST ${base}`, () => ({ transaction: saved, position: positionOf([saved]), positions: [] }))
    open(stubs)
    const d = await openAdd()
    expect(d.getByRole('combobox', { name: 'Portfolio' })).toHaveTextContent('Main (new)')
    expect(d.getByText(/first portfolio is created with this trade/)).toBeInTheDocument()
    await userEvent.type(d.getByLabelText('Shares'), '3')
    await userEvent.type(d.getByLabelText('Price per share'), '10')
    await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
    await waitFor(() => expect(stubs.callsTo(`POST ${base}`)).toHaveLength(1))
    expect(stubs.callsTo(`POST ${base}`)[0]!.body).not.toHaveProperty('portfolioId')
  })

  it('TC-U-1984 a sell is checked against the chosen portfolio before any request', async () => {
    const stubs = api(read([t(D, { shares: '10.0000', date: '2026-01-01' })]), { 'GET /portfolios': portfolios(D, S) })
    open(stubs)
    const d = await openAdd()
    await userEvent.click(d.getByRole('radio', { name: 'Sell' }))
    await userEvent.click(d.getByRole('combobox', { name: 'Portfolio' }))
    await userEvent.click(await screen.findByRole('option', { name: /^SBITO/ }))
    await userEvent.type(d.getByLabelText('Shares'), '5')
    await userEvent.type(d.getByLabelText('Price per share'), '10')
    await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
    expect(await d.findByText(/^Not enough shares in SBITO on /)).toBeInTheDocument()
    expect(stubs.callsTo(`POST ${base}`)).toHaveLength(0)
  })

  it('TC-U-1985 the preview names the portfolio', async () => {
    const log = [t(D, { shares: '10.0000', price: '100.0000', date: '2026-01-01' }), t(D, { shares: '5.0000', price: '104.0000', date: '2026-01-02' })]
    const stubs = api(read(log), { 'GET /portfolios': portfolios(D, S) })
    open(stubs)
    const d = await openAdd()
    await userEvent.click(d.getByRole('radio', { name: 'Sell' }))
    await userEvent.type(d.getByLabelText('Shares'), '5')
    await userEvent.type(d.getByLabelText('Price per share'), '110')
    expect(await d.findByText('After this sell in Dime: 10 shares · avg $101.3333')).toBeInTheDocument()
  })

  it('TC-U-1982 the tab order is Type, Portfolio, Date, Time, Shares, Price, Fee, Note, Cancel, Save', async () => {
    const stubs = api(read([]), { 'GET /portfolios': portfolios(D, S) })
    open(stubs)
    const d = await openAdd()
    const order = ['Buy', 'Portfolio', /^Date/, 'Time (optional)', 'Shares', 'Price per share', 'Fee (optional)', 'Note (optional)', 'Cancel', 'Add trade']
    const nodes = order.map((name) => (typeof name === 'string' && ['Buy'].includes(name) ? d.getByRole('radio', { name }) : name === 'Cancel' || name === 'Add trade' ? d.getByRole('button', { name }) : name === 'Portfolio' ? d.getByRole('combobox', { name }) : (d.queryByLabelText(name) ?? d.getByRole('button', { name }))))
    const positions = nodes.map((n) => n.compareDocumentPosition(document.body))
    expect(positions.length).toBe(order.length)
    for (let i = 1; i < nodes.length; i++) expect(nodes[i - 1]!.compareDocumentPosition(nodes[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('portfolios on the stock page in Thai', () => {
  it('TC-C-1987 the breakdown, picker and dialog have no English text', async () => {
    await withLanguage('th', async () => {
      const log = [t(D, { shares: '15.0000' }), t(S, { shares: '10.0000' }), t(M, { shares: '3.0000', date: '2026-01-01' }), t(M, { type: 'sell', shares: '3.0000', date: '2026-02-01' })]
      const stubs = api(read(log), { 'GET /portfolios': portfolios(D, S, M) })
      open(stubs)
      await screen.findByRole('combobox', { name: 'แสดงรายการของ' })
      const allowed = ['NVDA', 'NVIDIA', 'Corporation', 'Dime', 'SBITO', 'Main']
      expect(englishLeaks(document.body, allowed)).toEqual([])
      const card = screen.getByRole('heading', { name: 'รายการซื้อขาย' }).closest('[data-slot="card"]') as HTMLElement
      const add = within(card).getAllByRole('button', { name: /เพิ่มรายการ/ })[0]!
      await userEvent.click(add)
      await screen.findByRole('dialog')
      expect(englishLeaks(document.body, allowed)).toEqual([])
    })
  })
})
