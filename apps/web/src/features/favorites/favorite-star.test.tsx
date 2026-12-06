import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { makeList, makeStock } from '@/test/stock-fixtures'
import { StubApi, deferred } from '@/test/stub-api'
import { sortStocks } from '@/features/stocks/sort-stocks'
import { favoriteOverlay } from './favorite-overlay'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

beforeEach(() => {
  favoriteOverlay.reset()
  vi.mocked(toast.error).mockClear()
})

const aapl = makeStock({ id: 'a', ticker: 'AAPL', name: 'Apple' })
const msft = makeStock({ id: 'm', ticker: 'MSFT', name: 'Microsoft', favorite: true })
const api = () =>
  new StubApi({ 'GET /stocks': { items: [aapl, msft] }, 'GET /stocks/a': aapl, 'GET /lists': { items: [makeList('L1', 'Core', 2)] } })

describe('favorite star', () => {
  it('TC-U-1730: every row has a star named for the stock, pressed from the flag', async () => {
    renderApp('/stocks', api())
    const apple = await screen.findByRole('button', { name: 'Favorite AAPL' })
    expect(apple).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Favorite MSFT' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('TC-U-1731: a press shows the new state while the request is pending, sends one PUT and no re-read', async () => {
    const pending = deferred<{ id: string; favorite: boolean }>()
    const stub = api().on('PUT /stocks/:id/favorite', () => pending.promise)
    renderApp('/stocks', stub)
    const star = await screen.findByRole('button', { name: 'Favorite AAPL' })
    const reads = stub.callsTo('GET /stocks').length
    await userEvent.click(star)
    expect(star).toHaveAttribute('aria-pressed', 'true')
    pending.resolve({ id: 'a', favorite: true })
    await waitFor(() => expect(stub.callsTo('PUT /stocks/a/favorite')).toHaveLength(1))
    expect(stub.callsTo('PUT /stocks/a/favorite')[0]?.body).toEqual({ favorite: true })
    expect(stub.callsTo('GET /stocks')).toHaveLength(reads)
    expect(screen.getByRole('button', { name: 'Favorite AAPL' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('TC-U-1732: a failed press puts the star back and raises an error toast with Retry', async () => {
    const stub = api().on('PUT /stocks/:id/favorite', () => {
      throw new ApiError(500, { code: 'internal', detail: 'x' })
    })
    renderApp('/stocks', stub)
    await userEvent.click(await screen.findByRole('button', { name: 'Favorite AAPL' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(vi.mocked(toast.error).mock.calls[0]?.[0]).toBe("Couldn't save the star for AAPL.")
    expect(vi.mocked(toast.error).mock.calls[0]?.[1]).toMatchObject({ action: { label: 'Retry' } })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Favorite AAPL' })).toHaveAttribute('aria-pressed', 'false'))
  })

  it('TC-U-1733: a 401 raises no toast', async () => {
    const stub = api().on('PUT /stocks/:id/favorite', () => {
      throw new ApiError(401, { code: 'unauthenticated', detail: 'x' })
    })
    renderApp('/stocks', stub)
    await userEvent.click(await screen.findByRole('button', { name: 'Favorite AAPL' }))
    await waitFor(() => expect(stub.callsTo('PUT /stocks/a/favorite').length).toBeGreaterThan(0))
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('TC-U-1734: pressing the star does not open the stock', async () => {
    const { router } = renderApp('/stocks', api())
    await userEvent.click(await screen.findByRole('button', { name: 'Favorite AAPL' }))
    expect(router.state.location.pathname).toBe('/stocks')
  })

  it('TC-U-1735: the stock page has the star beside the ticker, before the heading', async () => {
    renderApp('/stocks/a', api())
    const star = await screen.findByRole('button', { name: 'Favorite AAPL' })
    const h1 = screen.getByRole('heading', { level: 1 })
    expect(star.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await userEvent.click(star)
    expect(star).toHaveAttribute('aria-pressed', 'true')
  })

  it('TC-U-1736: the star column sorts favorites first, ascending, ties by ticker', () => {
    const rows = [aapl, msft, makeStock({ id: 'z', ticker: 'ZZZ', favorite: true })]
    expect(sortStocks(rows, 'favorite', 'asc').map((s) => s.ticker)).toEqual(['MSFT', 'ZZZ', 'AAPL'])
  })

  it('TC-U-1737: descending puts the non-favorites first', () => {
    expect(sortStocks([aapl, msft], 'favorite', 'desc').map((s) => s.ticker)).toEqual(['AAPL', 'MSFT'])
  })

  it('TC-U-1738: the star header is a sort button named Favorite', async () => {
    renderApp('/stocks', api())
    await screen.findByRole('table')
    const head = screen.getByRole('columnheader', { name: /Favorite/ })
    await userEvent.click(within(head).getByRole('button', { name: 'Sort by Favorite' }))
    await waitFor(() => expect(head).toHaveAttribute('aria-sort', 'ascending'))
    const tickers = screen.getAllByRole('row').slice(1).map((r) => within(r).getByRole('link').textContent)
    expect(tickers).toEqual(['MSFT', 'AAPL'])
  })
})
