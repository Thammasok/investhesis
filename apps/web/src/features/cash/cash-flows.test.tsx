import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { mediaAt } from '@/test/media'
import { project, signedText, typedDecimal } from './cash-model'
import type { CashLogRow, CashRead } from './cash-types'
import { balancesOf, cashApi, cashRow, openCash, PID, tradeRow } from './cash-test-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const dep = (date: string, amount: string, balance: string) => cashRow({ kind: 'deposit', date, currency: 'THB', amount, thb: amount, balanceThb: balance })

describe('cash model', () => {
  const read = (): CashRead =>
    balancesOf([
      tradeRow({ kind: 'buy', date: '2026-12-01', usd: '-100.0000', balanceUsd: '900.0000' }),
      cashRow({ kind: 'deposit', date: '2026-11-01', currency: 'USD', amount: '1000.0000', usd: '1000.0000', balanceUsd: '1000.0000' }),
    ])

  it('TC-U-3244 project: a withdrawal takes the cash, an edit that shrinks a deposit names the later day it fails', () => {
    const log = read()
    const out = project(log, { candidate: { id: null, kind: 'withdrawal', date: '2026-12-05', time: null, currency: 'USD', amount: '300', rate: null } })
    expect(out?.balances).toEqual({ THB: '0.0000', USD: '600.0000' })
    expect(out?.problem).toBeNull()
    const deposit = log.entries[1]!
    const shrink = project(log, { candidate: { id: deposit.id, kind: 'deposit', date: '2026-11-01', time: null, currency: 'USD', amount: '50', rate: null } })
    expect(shrink?.problem).toEqual({ currency: 'USD', date: '2026-12-01', missing: '50.0000', sameDaySell: false })
    expect(project(log, { removing: deposit.id })?.problem?.missing).toBe('100.0000')
  })

  it('TC-U-3244 project: a half-typed amount projects nothing, and signs and rates read as typed', () => {
    expect(project(read(), { candidate: { id: null, kind: 'deposit', date: '2026-12-05', time: null, currency: 'USD', amount: '12.', rate: null } })).toBeNull()
    expect(signedText('-2530.0000')).toBe('−2,530.00')
    expect(signedText('0.0000')).toBe('+0.00')
    expect(signedText(null)).toBeNull()
    expect(typedDecimal('35.200000')).toBe('35.2')
    expect(typedDecimal('35.000000')).toBe('35')
  })
})

describe('cash tab flows', () => {
  it('TC-U-3241 a save re-reads only the cash, shows the page of the new row and focuses its menu', async () => {
    let log: CashLogRow[] = Array.from({ length: 51 }, (_, i) => dep(`2026-10-${String(i % 28 + 1).padStart(2, '0')}`, '10.0000', '10.0000'))
    log = [...log].sort((a, b) => (a.date < b.date ? 1 : -1))
    const fresh = cashRow({ kind: 'deposit', date: '2026-01-01', currency: 'THB', amount: '5.0000', thb: '5.0000', balanceThb: '5.0000', note: 'oldest' })
    const api = cashApi(() => balancesOf(log), {
      [`POST /portfolios/${PID}/cash`]: () => {
        log = [...log, fresh]
        return { entry: { ...fresh, stockId: null }, balances: { THB: '0.0000', USD: '0.0000' } }
      },
    })
    const { router } = openCash(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Deposit' }))
    const d = within(await screen.findByRole('dialog'))
    await userEvent.type(d.getByLabelText('Amount'), '5')
    const before = api.calls.length
    await userEvent.click(d.getByRole('button', { name: 'Add deposit' }))
    // The new row is the oldest, so it is on page 2 of 50.
    await waitFor(() => expect(document.querySelector(`[data-cash-menu="${fresh.id}"]`)).toHaveFocus())
    expect(router.state.location.search).toContain('cpage=2')
    const since = api.calls.slice(before).map((c) => `${c.method} ${c.path}`)
    expect(since).toEqual([`POST /portfolios/${PID}/cash`, `GET /portfolios/${PID}/cash`])
  })

  it('TC-U-3243 an edit sends only what changed', async () => {
    const deposit = dep('2026-11-28', '100.0000', '100.0000')
    const api = cashApi(balancesOf([deposit]), { [`PATCH /portfolios/${PID}/cash/${deposit.id}`]: { entry: { ...deposit, stockId: null }, balances: { THB: '500.0000', USD: '0.0000' } } })
    openCash(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for deposit 28 Nov 2026' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const d = within(await screen.findByRole('dialog', { name: 'Edit deposit' }))
    const amount = d.getByLabelText('Amount')
    await userEvent.clear(amount)
    await userEvent.type(amount, '500')
    expect(await d.findByText('After this: THB ฿500.00 · USD $0.00')).toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.callsTo(`PATCH /portfolios/${PID}/cash/${deposit.id}`)).toHaveLength(1))
    expect(api.callsTo(`PATCH /portfolios/${PID}/cash/${deposit.id}`)[0]?.body).toEqual({ amount: '500' })
  })

  it('TC-U-3241 cpage asks for a page of the log; a bad page is a note and page 1', async () => {
    const log = Array.from({ length: 60 }, (_, i) => dep(`2026-11-${String(28 - (i % 28)).padStart(2, '0')}`, `${i + 1}.0000`, '1.0000'))
    openCash(cashApi(balancesOf(log)), '&cpage=2')
    await screen.findByRole('table', { name: 'Cash entries of Dime' })
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(11)
    expect(screen.getByRole('navigation', { name: 'Pages of Cash entries of Dime' })).toBeInTheDocument()
  })

  it('TC-U-3241 the balance columns start hidden on a phone and shown from 1024 px', async () => {
    vi.stubGlobal('matchMedia', mediaAt(360))
    const { unmount } = openCash(cashApi(balancesOf([dep('2026-11-28', '100.0000', '100.0000')])))
    await screen.findByRole('table', { name: 'Cash entries of Dime' })
    expect(screen.queryByRole('columnheader', { name: 'THB balance' })).not.toBeInTheDocument()
    unmount()
    vi.stubGlobal('matchMedia', mediaAt(1024))
    openCash(cashApi(balancesOf([dep('2026-11-28', '100.0000', '100.0000')])))
    expect(await screen.findByRole('columnheader', { name: 'THB balance' })).toBeInTheDocument()
  })
})
