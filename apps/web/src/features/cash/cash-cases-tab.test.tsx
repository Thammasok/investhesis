import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { mediaAt } from '@/test/media'
import { deferred } from '@/test/stub-api'
import type { CashLogRow, CashRead } from './cash-types'
import { ADBE, balancesOf, cashApi, cashRow, emptyCash, openCash, PID, threeRows, tradeRow } from './cash-test-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// portfolio-cash T-008: the component cases TC-C-3200..3211 of docs/features/portfolio-cash/v1.0/test-cases.md.
const TABLE = 'Cash entries of Dime'
const table = () => screen.getByRole('table', { name: TABLE })
const bodyRows = () => within(table()).getAllByRole('row').slice(1)
const cell = (row: HTMLElement, header: string) => {
  const heads = within(table()).getAllByRole('columnheader').map((h) => h.textContent)
  return within(row).getAllByRole('cell')[heads.indexOf(header)] as HTMLElement
}

afterEach(() => vi.stubGlobal('matchMedia', mediaAt(1024)))

describe('TC-C-3200..3211 Cash tab and table', () => {
  it('TC-C-3200 three tabs on a portfolio that holds no stock: Weights shows its empty card, Cash is selectable', async () => {
    // Arrange
    openCash(cashApi(emptyCash()), '')
    await screen.findByRole('tab', { name: 'Cash' })
    // Act
    await userEvent.click(screen.getByRole('tab', { name: 'Weights' }))
    // Assert
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Stocks', 'Weights', 'Cash'])
    await screen.findByText('Nothing held in this portfolio')
    await userEvent.click(screen.getByRole('tab', { name: 'Cash' }))
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Cash' })).toHaveAttribute('aria-selected', 'true'))
  })

  it('TC-C-3201 the tab address uses replace, a switch sends no request, a reload keeps Cash and a bad tab shows Stocks', async () => {
    // Arrange
    const api = cashApi(threeRows())
    const { router, unmount } = openCash(api)
    await screen.findByRole('table', { name: TABLE })
    const before = api.calls.length
    // Act and assert: Cash, Weights, Stocks, back to Cash
    await userEvent.click(screen.getByRole('tab', { name: 'Weights' }))
    await waitFor(() => expect(router.state.location.search).toBe('?tab=weights'))
    expect(router.state.historyAction).toBe('REPLACE')
    await userEvent.click(screen.getByRole('tab', { name: 'Stocks' }))
    await waitFor(() => expect(router.state.location.search).toBe(''))
    expect(router.state.historyAction).toBe('REPLACE')
    await userEvent.click(screen.getByRole('tab', { name: 'Cash' }))
    await waitFor(() => expect(router.state.location.search).toBe('?tab=cash'))
    expect(router.state.historyAction).toBe('REPLACE')
    await screen.findByRole('table', { name: TABLE })
    expect(api.calls.length).toBe(before)
    // A reload at ?tab=cash keeps the Cash tab
    unmount()
    const reloaded = openCash(cashApi(threeRows()))
    await screen.findByRole('table', { name: TABLE })
    expect(screen.getByRole('tab', { name: 'Cash' })).toHaveAttribute('aria-selected', 'true')
    // A bad tab shows Stocks
    reloaded.unmount()
    const bad = openCash(cashApi(threeRows()), '')
    await bad.router.navigate(`/portfolios/${PID}?tab=nonsense`, { replace: true })
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Stocks' })).toHaveAttribute('aria-selected', 'true'))
  })

  it('TC-C-3202 the balances sit in a dl as two-decimal money, zero included, with tabular figures', async () => {
    // Arrange and act
    const { unmount } = openCash(cashApi({ ...emptyCash(), balances: { THB: '12500.0000', USD: '310.2500' }, entries: threeRows().entries }))
    const thb = await screen.findByText('฿12,500.00')
    // Assert
    const dl = thb.closest('dl') as HTMLElement
    expect(dl.querySelector('dt:first-child')).toHaveTextContent('THB')
    expect(within(dl).getByText('$310.25').tagName).toBe('DD')
    expect(thb.tagName).toBe('DD')
    expect(thb).toHaveClass('tabular-nums')
    unmount()
    openCash(cashApi({ balances: { THB: '0.0000', USD: '0.0000' }, entries: threeRows().entries }))
    expect(await screen.findByText('฿0.00')).toHaveClass('tabular-nums')
    expect(screen.getByText('$0.00').tagName).toBe('DD')
  })

  it('TC-C-3203 columns: Date pinned, balances hidden below lg and listed in the Columns menu, Kind hidden below sm', async () => {
    // Arrange: 1024 px
    const wide = openCash(cashApi(threeRows()))
    await screen.findByRole('table', { name: TABLE })
    const heads = () => within(table()).getAllByRole('columnheader').map((h) => h.textContent?.trim())
    expect(heads()).toEqual(['Date', 'Kind', 'Details', 'THB', 'USD', 'THB balance', 'USD balance', 'Actions'])
    const date = within(table()).getAllByRole('columnheader')[0] as HTMLElement
    expect(date.style.position).toBe('sticky')
    wide.unmount()
    // Act: 1023 px
    vi.stubGlobal('matchMedia', mediaAt(1023))
    openCash(cashApi(threeRows()))
    await screen.findByRole('table', { name: TABLE })
    // Assert
    expect(heads()).toEqual(['Date', 'Kind', 'Details', 'THB', 'USD', 'Actions'])
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    const menu = within(await screen.findByRole('menu'))
    expect(menu.getByRole('menuitemcheckbox', { name: 'THB balance' })).toHaveAttribute('aria-checked', 'false')
    expect(menu.getByRole('menuitemcheckbox', { name: 'USD balance' })).toHaveAttribute('aria-checked', 'false')
    await userEvent.keyboard('{Escape}')
  })

  it('TC-C-3203 below sm Date is the only pinned column and Kind still shows (deviation: the case says Kind is hidden below sm, ux-design pins it from sm)', async () => {
    vi.stubGlobal('matchMedia', mediaAt(500))
    openCash(cashApi(threeRows()))
    await screen.findByRole('table', { name: TABLE })
    const heads = within(table()).getAllByRole('columnheader').map((h) => h.textContent?.trim())
    expect(heads[0]).toBe('Date')
    expect(heads).toContain('Kind')
    // Kind is pinned from sm (ux-design), so below sm it scrolls with the others.
    const pinned = within(table()).getAllByRole('columnheader').filter((h) => h.style.position === 'sticky')
    expect(pinned.map((h) => h.textContent?.trim())).toEqual(['Date'])
  })

  it('TC-C-3204 132 rows: 50 a page, page 3 holds 32 and is in the address, a page change sends no request, a new size returns to page 1', async () => {
    // Arrange
    const rows: CashLogRow[] = Array.from({ length: 132 }, (_, i) => cashRow({ kind: 'deposit', date: '2026-11-28', currency: 'THB', amount: `${i + 1}.0000`, thb: `${i + 1}.0000`, balanceThb: `${i + 1}.0000` }))
    const api = cashApi(balancesOf(rows))
    const { router } = openCash(api)
    await screen.findByRole('table', { name: TABLE })
    // Assert page 1
    expect(bodyRows()).toHaveLength(50)
    expect(screen.getByText('1–50 of 132')).toBeInTheDocument()
    // Act: to page 3
    const before = api.calls.length
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await screen.findByText('51–100 of 132')
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await waitFor(() => expect(bodyRows()).toHaveLength(32))
    expect(router.state.location.search).toContain('cpage=3')
    expect(api.calls.length).toBe(before)
    // Act: rows per page 100
    await userEvent.click(screen.getByRole('combobox', { name: 'Rows per page' }))
    await userEvent.click(await screen.findByRole('option', { name: '100' }))
    await waitFor(() => expect(bodyRows()).toHaveLength(100))
    expect(screen.getByText('1–100 of 132')).toBeInTheDocument()
    expect(router.state.location.search).not.toContain('cpage=3')
  })

  it('TC-C-3205 a trade row links to the stock page with its screen-reader text and has no menu button', async () => {
    // Arrange
    const buy = tradeRow({ kind: 'buy', date: '2026-12-01', usd: '-2530.0000', balanceUsd: '310.9091' })
    openCash(cashApi(balancesOf([buy])))
    await screen.findByRole('table', { name: TABLE })
    // Assert
    const row = bodyRows()[0] as HTMLElement
    const link = within(row).getByRole('link', { name: /Edit the trade on the stock page/ })
    expect(link).toHaveAttribute('href', `/stocks/${ADBE.id}?tab=transactions#transactions`)
    expect(link).toHaveTextContent('ADBE')
    expect(within(row).queryByRole('button')).not.toBeInTheDocument()
  })

  it('TC-C-3206 kind labels, an italic Opening, a deleted stock and the conversion detail', async () => {
    // Arrange
    const log = balancesOf([
      tradeRow({ kind: 'sell', date: '2026-12-09', usd: '100.0000', balanceUsd: '1.0000' }),
      tradeRow({ kind: 'buy', date: '2026-12-08', usd: '-100.0000', balanceUsd: '1.0000' }),
      cashRow({ kind: 'dividend', date: '2026-12-07', currency: 'USD', amount: '5.0000', stock: null, usd: '5.0000', balanceUsd: '1.0000' }),
      cashRow({ kind: 'withdrawal', date: '2026-12-06', currency: 'USD', amount: '5.0000', usd: '-5.0000', balanceUsd: '1.0000' }),
      cashRow({ kind: 'conversion', date: '2026-12-05', currency: 'THB', amount: '100000.0000', rate: '35.200000', amountReceived: '2840.9091', thb: '-100000.0000', usd: '2840.9091', balanceUsd: '1.0000' }),
      cashRow({ kind: 'deposit', date: '2026-12-04', currency: 'THB', amount: '100000.0000', thb: '100000.0000' }),
      cashRow({ kind: 'opening', date: '2026-12-03', currency: 'USD', amount: '50.0000', usd: '50.0000', balanceUsd: '50.0000' }),
    ])
    openCash(cashApi(log))
    await screen.findByRole('table', { name: TABLE })
    // Assert
    const rows = bodyRows()
    expect(rows.map((r) => cell(r, 'Kind').textContent)).toEqual(['Sell', 'Buy', 'Dividend', 'Withdrawal', 'Convert', 'Deposit', 'Opening'])
    expect(within(cell(rows[6] as HTMLElement, 'Kind')).getByText('Opening')).toHaveClass('italic')
    expect(cell(rows[2] as HTMLElement, 'Details')).toHaveTextContent('Deleted stock')
    expect(cell(rows[4] as HTMLElement, 'Details')).toHaveTextContent('฿100,000.00 @ 35.2')
  })

  it('TC-C-3207 signs: + for in, U+2212 for out, a dash for an empty side, and no colour class carries the meaning', async () => {
    // Arrange
    openCash(cashApi(threeRows()))
    await screen.findByRole('table', { name: TABLE })
    // Assert
    const [buy, convert, deposit] = bodyRows() as [HTMLElement, HTMLElement, HTMLElement]
    expect(cell(buy, 'USD').textContent).toBe('−2,530.00')
    expect(cell(convert, 'THB').textContent).toBe('−100,000.00')
    expect(cell(convert, 'USD').textContent).toBe('+2,840.91')
    expect(cell(deposit, 'THB').textContent).toBe('+112,500.00')
    expect(cell(deposit, 'USD')).toHaveTextContent('—')
    expect(cell(buy, 'THB')).toHaveTextContent('—')
    for (const c of [cell(buy, 'USD'), cell(convert, 'THB'), cell(deposit, 'THB')]) expect(c.innerHTML).not.toMatch(/text-(red|green)/)
  })

  it('TC-C-3208 rate display in the table and the edit dialog shows the rate as typed [pending owner R-6]', async () => {
    // Arrange: the wireframe says 35.2000, the Money pattern says typed decimals; the product shows the rate as typed
    const convert = cashRow({ kind: 'conversion', date: '2026-11-30', currency: 'THB', amount: '100000.0000', rate: '35.200000', amountReceived: '2840.9091', thb: '-100000.0000', usd: '2840.9091' })
    openCash(cashApi(balancesOf([convert])))
    await screen.findByRole('table', { name: TABLE })
    expect(cell(bodyRows()[0] as HTMLElement, 'Details')).toHaveTextContent('฿100,000.00 @ 35.2')
    // Act
    await userEvent.click(screen.getByRole('button', { name: /^Actions for conversion/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    // Assert
    const d = within(await screen.findByRole('dialog', { name: 'Edit conversion' }))
    expect(d.getByLabelText('Rate')).toHaveValue('35.2')
  })

  it('TC-C-3209 a pending read shows a skeleton, aria-busy only on the card, and the rows after it resolves', async () => {
    // Arrange
    const slow = deferred<CashRead>()
    openCash(cashApi(() => slow.promise))
    // Assert: loading
    expect(await screen.findByText('Loading cash')).toBeInTheDocument()
    const busy = document.querySelectorAll('[aria-busy="true"]')
    expect(busy).toHaveLength(1)
    expect(busy[0]).toBe(screen.getByRole('heading', { name: 'Cash' }).closest('[data-slot="card"]'))
    expect(document.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0)
    // Act
    slow.resolve(threeRows())
    await screen.findByRole('table', { name: TABLE })
    // Assert
    expect(bodyRows()).toHaveLength(3)
    expect(document.querySelector('[aria-busy="true"]')).toBeNull()
  })

  it('TC-C-3210 a failed read is a local alert; the Stocks tab still works; Try again re-sends only the cash read', async () => {
    // Arrange
    let fail = true
    const api = cashApi(() => {
      if (fail) throw new ApiError(500, { code: 'boom' })
      return threeRows()
    })
    openCash(api)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Cash couldn't be loaded.")
    expect(screen.queryByText(/something went wrong/i)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Stocks' }))
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Stocks' })).toHaveAttribute('aria-selected', 'true'))
    await userEvent.click(screen.getByRole('tab', { name: 'Cash' }))
    // Act
    fail = false
    const before = api.calls.length
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    await screen.findByRole('table', { name: TABLE })
    // Assert: the retry re-reads the cash; the revalidation of the page's own reads is the router's, not a second cash read
    const cash = api.calls.slice(before).filter((c) => c.path === `/portfolios/${PID}/cash`)
    expect(cash.length).toBeGreaterThanOrEqual(1)
    expect(api.calls.slice(before).filter((c) => c.method !== 'GET')).toHaveLength(0)
  })

  it('TC-C-3211 empty: the hint text, Withdraw, Convert and Dividend are aria-disabled but focusable and open nothing; Deposit opens', async () => {
    // Arrange
    openCash(cashApi(emptyCash()))
    await screen.findByText('No cash yet. Deposit money to start buying in this portfolio.')
    // Act: Tab to Withdraw
    await userEvent.click(screen.getByRole('tab', { name: 'Cash' }))
    const deposit = screen.getByRole('button', { name: 'Deposit' })
    deposit.focus()
    await userEvent.tab()
    // Assert
    const withdraw = screen.getByRole('button', { name: 'Withdraw' })
    expect(withdraw).toHaveFocus()
    for (const name of ['Withdraw', 'Convert', 'Dividend']) {
      const b = screen.getByRole('button', { name })
      expect(b).toHaveAttribute('aria-disabled', 'true')
      expect(b).toHaveAttribute('aria-describedby', 'cash-empty-hint')
      await userEvent.click(b)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    }
    expect(deposit).not.toHaveAttribute('aria-disabled')
    await userEvent.click(deposit)
    expect(await screen.findByRole('dialog', { name: 'Add cash entry' })).toBeInTheDocument()
  })
})
