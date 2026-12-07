import userEvent from '@testing-library/user-event'
import { screen } from '@testing-library/react'
import { positionOf, type Transaction } from '@investhesis/domain'
import { renderApp } from '@/test/render-app'
import { makeList, makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'

export const stock = makeStock({ ticker: 'NVDA', name: 'NVIDIA Corporation' })
export const route = `GET /stocks/${stock.id}/transactions`
let seq = 0
export const entry = (over: Partial<Transaction>): Transaction => ({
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
  portfolioId: '00000000-0000-7000-8000-0000000000aa',
  seq,
  createdAt: '2026-01-10T00:00:00.000Z',
  updatedAt: '2026-01-10T00:00:00.000Z',
  ...over,
})
/** The answer of the API for a log: the position is the domain's own, the list newest first. */
export const answer = (log: Transaction[], heldUnknown = false) => ({
  position: positionOf(log),
  heldUnknown,
  transactions: [...log].sort((a, b) => b.date.localeCompare(a.date) || b.seq - a.seq),
})
export const api = (read: unknown, extra: Record<string, unknown> = {}) =>
  new StubApi({ 'GET /lists': { items: [makeList('core', 'Core')] }, 'GET /stocks': { items: [stock] }, [`GET /stocks/${stock.id}`]: stock, [route]: read, ...extra })
export const position = () => screen.getAllByRole('heading', { name: 'Position' })[0]!.closest('[data-slot="card"]') as HTMLElement
export const section = () => screen.getByRole('heading', { name: 'Transactions' }).closest('[data-slot="card"]') as HTMLElement
export const open = (stubs: StubApi) => renderApp(`/stocks/${stock.id}`, stubs)



export const TWO_BUYS = [entry({ date: '2026-01-10', price: '100.0000' }), entry({ date: '2026-08-08', price: '120.0000', fee: '10.0000' })]

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** Picks a `YYYY-MM-DD` day in the open Date Picker of a dialog: opens it, pages to the month, presses the day. */
export async function pickDate(scope: { getByRole: typeof screen.getByRole }, text: string) {
  const [year, month, day] = text.split('-').map(Number) as [number, number, number]
  await userEvent.click(scope.getByRole('button', { name: /^Date|\d{4}$/ }))
  const caption = `${MONTH_NAMES[month - 1]} ${year}`
  for (let i = 0; i < 240 && !screen.queryByText(caption); i++) {
    const shown = screen.getByRole('grid').getAttribute('aria-label') ?? ''
    const [name, y] = shown.split(' ')
    const current = Number(y) * 12 + MONTH_NAMES.indexOf(name!)
    await userEvent.click(screen.getByRole('button', { name: current > year * 12 + month - 1 ? /previous month/i : /next month/i }))
  }
  await userEvent.click(screen.getByRole('button', { name: new RegExp(`${MONTH_NAMES[month - 1]} ${day}(st|nd|rd|th), ${year}$`) }))
}
