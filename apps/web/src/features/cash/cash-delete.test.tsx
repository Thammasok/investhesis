import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import type { CashLogRow } from './cash-types'
import { balancesOf, cashApi, cashRow, openCash, PID } from './cash-test-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const entry = (date: string, amount: string, balance: string) =>
  cashRow({ kind: 'deposit', date, currency: 'THB', amount, thb: amount, balanceThb: balance, note: `on ${date}` })

describe('delete a cash entry', () => {
  it('TC-U-3245 Delete sends the delete, moves focus to the neighbour, and Undo restores with the snapshot and focuses the restored row', async () => {
    const [newest, middle, oldest] = [entry('2026-11-30', '300.0000', '600.0000'), entry('2026-11-29', '200.0000', '300.0000'), entry('2026-11-28', '100.0000', '100.0000')]
    let log: CashLogRow[] = [newest, middle, oldest]
    const snapshot = { ...middle, source: undefined, stockId: null }
    const api = cashApi(() => balancesOf(log), {
      [`DELETE /portfolios/${PID}/cash/${middle.id}`]: () => {
        log = [newest, oldest]
        return { snapshot, balances: { THB: '400.0000', USD: '0.0000' } }
      },
      [`POST /portfolios/${PID}/cash/restore`]: () => {
        log = [newest, middle, oldest]
        return { entry: snapshot, balances: { THB: '600.0000', USD: '0.0000' } }
      },
    })
    openCash(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for deposit 29 Nov 2026' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete…' }))
    const confirm = within(await screen.findByRole('alertdialog', { name: 'Delete this deposit?' }))
    expect(confirm.getByText('฿200.00 on 29 Nov 2026. Balances change from the date on.')).toBeInTheDocument()
    await userEvent.click(confirm.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(api.callsTo(`DELETE /portfolios/${PID}/cash/${middle.id}`)).toHaveLength(1))
    await waitFor(() => expect(document.querySelector(`[data-cash-menu="${oldest.id}"]`)).toHaveFocus())
    const [message, options] = vi.mocked(toast).mock.calls[0] as unknown as [string, { duration: number; action: { label: string; onClick: () => void } }]
    expect(message).toBe('Deposit deleted')
    expect(options.duration).toBe(5000)
    expect(options.action.label).toBe('Undo')
    await act(async () => options.action.onClick())
    await waitFor(() => expect(api.callsTo(`POST /portfolios/${PID}/cash/restore`)).toHaveLength(1))
    expect(api.callsTo(`POST /portfolios/${PID}/cash/restore`)[0]?.body).toEqual({ entry: snapshot })
    await waitFor(() => expect(document.querySelector(`[data-cash-menu="${middle.id}"]`)).toHaveFocus())
  })

  it('TC-U-3245 a refused delete shows the alert text and only Close; the entry stays', async () => {
    const deposit = entry('2026-11-28', '100.0000', '100.0000')
    const api = cashApi(balancesOf([deposit]), {
      [`DELETE /portfolios/${PID}/cash/${deposit.id}`]: () => {
        throw new ApiError(409, { code: 'insufficient_cash', portfolioId: PID, currency: 'USD', date: '2026-12-01', missing: '2219.7500' })
      },
    })
    openCash(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for deposit 28 Nov 2026' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete…' }))
    const confirm = within(await screen.findByRole('alertdialog'))
    await userEvent.click(confirm.getByRole('button', { name: 'Delete' }))
    expect(await confirm.findByRole('alert')).toHaveTextContent('Deleting it leaves USD short by 2,219.75 on 1 Dec 2026.')
    expect(confirm.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    expect(confirm.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()
    await userEvent.click(confirm.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Actions for deposit 28 Nov 2026' })).toBeInTheDocument()
  })
})
