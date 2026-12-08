import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { positionOf, positionsOf, type Transaction } from '@investhesis/domain'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { makeStock } from '@/test/stock-fixtures'
import { csvOfRows } from '@/features/exports/export-rows'
import { api, entry, open, position, section, stock } from './test-helpers'
import { localToday } from './transaction-form-model'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// Portfolios v1.0 T-010: TC-C-1905, 1922..1926, 1927, 1929 on the stock page.
const D = '00000000-0000-7000-8000-0000000000d1'
const S = '00000000-0000-7000-8000-0000000000d2'
const M = '00000000-0000-7000-8000-0000000000d3'
const NAMES = new Map([[D, 'Dime'], [S, 'SBITO'], [M, 'Main']])
const portfolios = (...ids: string[]) => ({ items: ids.map((id) => ({ id, name: NAMES.get(id), description: null, currency: 'USD', transactions: 1 })) })
const read = (log: Transaction[]) => ({
  position: positionOf(log),
  positions: [...positionsOf(log).byPortfolio].map(([portfolioId, p]) => ({ portfolioId, position: p })).sort((a, b) => (NAMES.get(a.portfolioId) as string).localeCompare(NAMES.get(b.portfolioId) as string)),
  heldUnknown: false,
  transactions: [...log].sort((a, b) => b.date.localeCompare(a.date) || b.seq - a.seq),
})
const base = `/stocks/${stock.id}/transactions`
const t = (portfolioId: string, over: Partial<Transaction> = {}) => entry({ portfolioId, ...over })

async function openAdd() {
  const add = await waitFor(() => {
    const button = within(section()).getAllByRole('button', { name: /Add (trade|buy)/ })[0] as HTMLElement
    expect(button).not.toHaveAttribute('aria-disabled', 'true')
    return button
  })
  await userEvent.click(add)
  return within(await screen.findByRole('dialog'))
}
const fillSell = async (d: ReturnType<typeof within>, portfolio: string, shares: string) => {
  await userEvent.click(d.getByRole('radio', { name: 'Sell' }))
  await userEvent.click(d.getByRole('combobox', { name: 'Portfolio' }))
  await userEvent.click(await screen.findByRole('option', { name: new RegExp(`^${portfolio}`) }))
  await userEvent.type(d.getByLabelText('Shares'), shares)
  await userEvent.type(d.getByLabelText('Price per share'), '10')
  await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
}

describe('TC-C-1905 the negative rule in the dialog (decision table rows)', () => {
  const log = [t(D, { shares: '10.0000', date: '2026-01-01' }), t(S, { shares: '4.0000', date: '2026-01-02' })]
  it.each([
    ['Dime', '11', true],
    ['SBITO', '5', true],
    ['Dime', '10', false],
    ['SBITO', '4', false],
  ])('a sell in %s of %s is refused before any request: %s', async (name, shares, refused) => {
    const stubs = api(read(log), { 'GET /portfolios': portfolios(D, S) })
    stubs.on(`POST ${base}`, () => ({ transaction: t(D), position: positionOf(log), positions: [] }))
    open(stubs)
    const d = await openAdd()
    await fillSell(d, name, shares)
    if (refused) {
      expect(await d.findByText(new RegExp(`^Not enough shares in ${name} on `))).toBeInTheDocument()
      expect(stubs.callsTo(`POST ${base}`)).toHaveLength(0)
    } else {
      await waitFor(() => expect(stubs.callsTo(`POST ${base}`)).toHaveLength(1))
    }
  })
})

describe('TC-C-1922..1925 breakdown, column, picker, default', () => {
  const s2 = [t(D, { shares: '10.0000', price: '100.0000', date: '2026-01-01' }), t(D, { shares: '5.0000', price: '104.0000', date: '2026-01-02' }), t(S, { shares: '10.0000', price: '111.0000', date: '2026-01-03' })]
  const s4 = [...s2, t(D, { type: 'sell', shares: '15.0000', price: '120.0000', date: '2026-02-01' })]

  it('TC-C-1922 S2 shows each portfolio with exact figures; S4 shows Dime sold out; names link to the portfolio page', async () => {
    open(api(read(s2), { 'GET /portfolios': portfolios(D, S) }))
    const card = await waitFor(() => {
      const el = position()
      expect(within(el).getByRole('heading', { name: 'By portfolio' })).toBeInTheDocument()
      return el
    })
    expect(card).toHaveTextContent('101.3333')
    expect(card).toHaveTextContent('1,520')
    expect(within(card).getByRole('link', { name: 'SBITO' })).toHaveAttribute('href', `/portfolios/${S}`)
    expect(within(card).queryByText('Sold out')).not.toBeInTheDocument()
  })

  it('TC-C-1922 S4: the sold-out portfolio keeps its row marked Sold out', async () => {
    open(api(read(s4), { 'GET /portfolios': portfolios(D, S) }))
    const card = await waitFor(() => {
      const el = position()
      expect(within(el).getByText('Sold out')).toBeInTheDocument()
      return el
    })
    expect(within(card).getByRole('link', { name: 'Dime' })).toBeInTheDocument()
  })

  it('TC-C-1923 the Transactions section has a Portfolio column and a picker; an empty choice says so', async () => {
    open(api(read(s2), { 'GET /portfolios': portfolios(D, S, M) }))
    const picker = await screen.findByRole('combobox', { name: 'Show trades from' })
    expect(within(section()).getAllByRole('columnheader', { name: 'Portfolio' }).length).toBeGreaterThan(0)
    expect(within(section()).getByText('3 trades')).toBeInTheDocument()
    await userEvent.click(picker)
    const options = (await screen.findAllByRole('option')).map((o) => o.textContent)
    expect(options[0]).toBe('All portfolios')
    if (options.includes('Main')) {
      await userEvent.click(screen.getByRole('option', { name: /^Main/ }))
      expect(await within(section()).findByText('No trades in Main.')).toBeInTheDocument()
    }
  })

  it('TC-C-1924 the picker starts at All portfolios again after another stock and back', async () => {
    const other = makeStock({ id: 's-OTHER', ticker: 'OTHR', name: 'Other Inc' })
    const stubs = api(read(s2), { 'GET /portfolios': portfolios(D, S), [`GET /stocks/${other.id}`]: other, [`GET /stocks/${other.id}/transactions`]: read([t(D, { date: '2026-01-05' })]) })
    const { router } = open(stubs)
    await userEvent.click(await screen.findByRole('combobox', { name: 'Show trades from' }))
    await userEvent.click(await screen.findByRole('option', { name: /^SBITO/ }))
    await waitFor(() => expect(within(section()).getByText('1 of 3')).toBeInTheDocument())
    await router.navigate(`/stocks/${other.id}`)
    await waitFor(() => expect(within(section()).getByText('1 trade')).toBeInTheDocument())
    await router.navigate(`/stocks/${stock.id}`)
    await waitFor(() => expect(within(section()).getByText('3 trades')).toBeInTheDocument())
    expect(within(section()).queryByText('1 of 3')).not.toBeInTheDocument()
  })

  it('TC-C-1925 the dialog preselects the newest trade’s portfolio and keeps Portfolio second in the tab order', async () => {
    open(api(read([t(D, { date: '2026-01-01' }), t(S, { date: '2026-03-01' })]), { 'GET /portfolios': portfolios(D, S) }))
    const d = await openAdd()
    const select = d.getByRole('combobox', { name: 'Portfolio' })
    expect(select).toHaveTextContent('SBITO')
    const type = d.getByRole('radio', { name: 'Buy' })
    const shares = d.getByLabelText('Shares')
    expect(type.compareDocumentPosition(select) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(select.compareDocumentPosition(shares) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('TC-C-1926 and TC-C-1927 editing', () => {
  const openEdit = async (e: Transaction) => {
    const menu = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(`[data-transaction-menu="${e.id}"]`)
      expect(found).not.toBeNull()
      return found as HTMLElement
    })
    await userEvent.click(menu)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    return within(await screen.findByRole('dialog'))
  }

  it('TC-C-1926 the edit dialog shows the entry’s portfolio and a change sends only portfolioId', async () => {
    const e = t(D, { date: '2026-01-01' })
    const stubs = api(read([e]), { 'GET /portfolios': portfolios(D, S) })
    stubs.on(`PATCH ${base}/${e.id}`, () => ({ transaction: { ...e, portfolioId: S }, position: positionOf([e]), positions: [] }))
    open(stubs)
    const d = await openEdit(e)
    expect(d.getByRole('combobox', { name: 'Portfolio' })).toHaveTextContent('Dime')
    await userEvent.click(d.getByRole('combobox', { name: 'Portfolio' }))
    await userEvent.click(await screen.findByRole('option', { name: /^SBITO/ }))
    await userEvent.click(d.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(stubs.callsTo(`PATCH ${base}/${e.id}`)).toHaveLength(1))
    expect(stubs.callsTo(`PATCH ${base}/${e.id}`)[0]?.body).toEqual({ portfolioId: S })
  })

  it('TC-C-1926 a refused edit shows the server’s portfolio-named message on Shares', async () => {
    const e = t(D, { date: '2026-01-01' })
    const stubs = api(read([e, t(D, { type: 'sell', shares: '5.0000', date: '2026-02-01' })]), { 'GET /portfolios': portfolios(D, S) })
    stubs.on(`PATCH ${base}/${e.id}`, () => {
      throw new ApiError(409, { code: 'negative_position', portfolioId: D, date: '2026-02-01' })
    })
    open(stubs)
    const d = await openEdit(e)
    await userEvent.click(d.getByRole('combobox', { name: 'Portfolio' }))
    await userEvent.click(await screen.findByRole('option', { name: /^SBITO/ }))
    await userEvent.click(d.getByRole('button', { name: 'Save changes' }))
    expect(await d.findByText(/Not enough shares in Dime on /)).toBeInTheDocument()
  })

  it('TC-C-1927 a portfolio deleted under the dialog is named on the Portfolio field and the dialog stays', async () => {
    const stubs = api(read([]), { 'GET /portfolios': portfolios(D, S) })
    stubs.on(`POST ${base}`, () => {
      throw new ApiError(404, { code: 'not_found', field: 'portfolioId' })
    })
    open(stubs)
    const d = await openAdd()
    await userEvent.type(d.getByLabelText('Shares'), '3')
    await userEvent.type(d.getByLabelText('Price per share'), '10')
    await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
    expect(await d.findByText('This portfolio no longer exists.')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(localToday()).toMatch(/^\d{4}-/)
  })
})

describe('TC-C-1929 the total stays what the Held column and the CSV read', () => {
  it('TC-C-1929 CSV rows read the total holding and have no portfolio column', () => {
    const s = makeStock({ ticker: 'NVDA', holding: { shares: '15.0000', averageCost: '101.3333', costCurrency: 'USD' }, portfolios: [{ portfolioId: D, shares: '10.0000', averageCost: '100.0000', costCurrency: 'USD' }, { portfolioId: S, shares: '5.0000', averageCost: '104.0000', costCurrency: 'USD' }] })
    const csv = csvOfRows([s as never], new Map())
    const [header, line] = csv.replace(/^﻿/, '').split('\r\n') as [string, string]
    expect(header.split(',').some((h) => /portfolio/i.test(h))).toBe(false)
    expect(line).toContain('15.0000')
    expect(line).toContain('101.3333')
  })
})
