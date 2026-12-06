import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { positionOf, type Transaction } from '@investhesis/domain'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { englishLeaks } from '@/i18n/cases-helpers'
import { withLanguage } from '@/test/i18n'
import { renderApp } from '@/test/render-app'
import { makeList, makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const stock = makeStock({ ticker: 'NVDA', name: 'NVIDIA Corporation' })
const route = `GET /stocks/${stock.id}/transactions`
let seq = 0
const entry = (over: Partial<Transaction>): Transaction => ({
  id: `00000000-0000-7000-8000-${String(++seq).padStart(12, '0')}`,
  type: 'buy',
  date: '2026-01-10',
  time: null,
  shares: '10.0000',
  price: '100.0000',
  fee: null,
  currency: 'USD',
  note: null,
  openingBalance: false,
  seq,
  createdAt: '2026-01-10T00:00:00.000Z',
  updatedAt: '2026-01-10T00:00:00.000Z',
  ...over,
})
/** The answer of the API for a log: the position is the domain's own, the list newest first. */
const answer = (log: Transaction[], heldUnknown = false) => ({
  position: positionOf(log),
  heldUnknown,
  transactions: [...log].sort((a, b) => b.date.localeCompare(a.date) || b.seq - a.seq),
})
const api = (read: unknown, extra: Record<string, unknown> = {}) =>
  new StubApi({ 'GET /lists': { items: [makeList('core', 'Core')] }, 'GET /stocks': { items: [stock] }, [`GET /stocks/${stock.id}`]: stock, [route]: read, ...extra })
const position = () => screen.getAllByRole('heading', { name: 'Position' })[0]!.closest('[data-slot="card"]') as HTMLElement
const section = () => screen.getByRole('heading', { name: 'Transactions' }).closest('[data-slot="card"]') as HTMLElement
const open = (stubs: StubApi) => renderApp(`/stocks/${stock.id}`, stubs)

const TWO_BUYS = [entry({ date: '2026-01-10', price: '100.0000' }), entry({ date: '2026-08-08', price: '120.0000', fee: '10.0000' })]

describe('Position card and Transactions section', () => {
  it('TC-U-1660 figures render with the money pattern', async () => {
    open(api(answer(TWO_BUYS)))
    const card = within(await waitFor(() => { const p = position(); expect(within(p).getByText('$110.5000')).toBeInTheDocument(); return p }))
    expect(card.getByText('20')).toBeInTheDocument()
    expect(card.getByText('$2,210.00')).toBeInTheDocument()
    expect(card.getByText('$100')).toBeInTheDocument()
    expect(card.getByText('$120')).toBeInTheDocument()
    expect(card.getByText(/2 trades/)).toBeInTheDocument()
    expect(card.getByText('Fees are included in the average.')).toBeInTheDocument()
  })

  it('TC-U-1661 sold out, held-unknown and not-held states', async () => {
    const sold = [entry({ date: '2026-01-10', price: '95.0000' }), entry({ type: 'sell', date: '2026-11-02', price: '120.0000' })]
    const { unmount } = open(api(answer(sold)))
    expect((await screen.findAllByText(/Sold out · 2 trades, last 2 Nov 2026/)).length).toBeGreaterThan(0)
    expect(within(position()).getAllByText('$95')).toHaveLength(2)
    unmount()

    const held = open(api(answer([], true)))
    expect((await screen.findAllByText('Held · amount not recorded')).length).toBeGreaterThan(0)
    expect(within(position()).getByRole('button', { name: 'Clear held mark' })).toBeInTheDocument()
    held.unmount()

    open(api(answer([])))
    expect((await screen.findAllByText('Not held.')).length).toBeGreaterThan(0)
    expect(within(position()).getByRole('button', { name: 'Mark as held, no amount' })).toBeInTheDocument()
  })

  it('TC-U-1662 newest-first list with labels', async () => {
    const log = [
      entry({ date: '2026-08-08', note: 'Added on the dip' }),
      entry({ type: 'sell', date: '2026-11-02', time: '14:30', price: '120.0000', shares: '5.0000' }),
      entry({ date: '2026-12-01', openingBalance: true }),
    ]
    open(api(answer(log)))
    const rows = within(await waitFor(() => { const s = section(); expect(within(s).getAllByRole('row').length).toBeGreaterThan(1); return s })).getAllByRole('row').slice(1)
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining('1 Dec 2026'), expect.stringContaining('2 Nov 2026 · 14:30'), expect.stringContaining('8 Aug 2026')])
    expect(within(rows[0]!).getByText('Opening balance')).toBeInTheDocument()
    expect(within(rows[1]!).getByText('Sell')).toBeInTheDocument()
    expect(within(rows[2]!).getByText('Added on the dip')).toBeInTheDocument()
  })

  it('TC-U-1663 a load failure stays in the section and Retry reads again', async () => {
    let calls = 0
    const stubs = api(() => {
      if (++calls === 1) throw new ApiError(500, { code: 'internal' })
      return answer(TWO_BUYS)
    })
    open(stubs)
    const alerts = await screen.findAllByText("Couldn't load your trades.", {}, { timeout: 4000 })
    expect(alerts.length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: 'Classification' })).toBeInTheDocument()
    expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument()
    await userEvent.click(within(section()).getByRole('button', { name: 'Retry' }))
    expect(await within(await waitFor(() => { const p = position(); expect(within(p).getByText('$110.5000')).toBeInTheDocument(); return p })).findByText('20')).toBeInTheDocument()
    expect(stubs.callsTo(route)).toHaveLength(2)
  })

  it('TC-U-1664 mark held, no amount', async () => {
    let held = false
    const stubs = api(() => answer([], held), {
      [`PATCH /stocks/${stock.id}`]: () => {
        held = true
        return { ...stock, holding: { shares: null, averageCost: null, costCurrency: 'USD' } }
      },
    })
    open(stubs)
    await userEvent.click(await within(await waitFor(() => { const p = position(); expect(within(p).getByRole('button', { name: 'Mark as held, no amount' })).toBeInTheDocument(); return p })).findByRole('button', { name: 'Mark as held, no amount' }))
    await waitFor(() => expect(stubs.callsTo(`PATCH /stocks/${stock.id}`)).toHaveLength(1))
    expect(stubs.callsTo(`PATCH /stocks/${stock.id}`)[0]!.body).toEqual({ holding: {} })
    expect((await screen.findAllByText('Held · amount not recorded')).length).toBeGreaterThan(0)
  })

  it('TC-U-1665 Thai wording keeps Arabic digits and has no English leaks', async () => {
    await withLanguage('th', async () => {
      open(api(answer([...TWO_BUYS, entry({ type: 'sell', date: '2026-11-02', shares: '5.0000', price: '120.0000' })])))
      const title = await screen.findByRole('heading', { name: 'รายการซื้อขาย' })
      await waitFor(() => expect(within(title.closest('[data-slot="card"]') as HTMLElement).getAllByRole('row').length).toBeGreaterThan(1))
      const card = title.closest('[data-slot="card"]') as HTMLElement
      expect(within(card).getAllByText('ซื้อ').length).toBeGreaterThanOrEqual(2)
      expect(within(card).getAllByText('ขาย').length).toBeGreaterThanOrEqual(1)
      expect(card.textContent).toContain('2 พ.ย. 2026')
      expect(englishLeaks(card, ['NVDA'])).toEqual([])
    })
  })
})
