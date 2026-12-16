import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
import { ApiError } from '@/lib/api-client'
import { balancesOf, cashApi, cashRow, openCash, PID } from './cash-test-helpers'

// portfolio-cash T-008: TC-C-3232 (the Undo window) and TC-C-3255 (results are announced) with the real sonner Toaster, so
// the toast's own role and timer are what is tested. Every timer is the test's (fake), so nothing here waits on the wall clock.
const deposit = cashRow({ kind: 'deposit', date: '2026-11-28', currency: 'THB', amount: '50000.0000', thb: '50000.0000', balanceThb: '50000.0000' })
const snapshot = { ...deposit, source: undefined, stockId: null }
const RESTORE = `POST /portfolios/${PID}/cash/restore`
// Lets the router's actions, loaders and React commits settle without moving the clock (user-event waits on a real timer
// that a fake clock never fires, so a frozen step uses fireEvent).
const settle = async () => {
  for (let i = 0; i < 20; i++) await act(async () => void (await vi.advanceTimersByTimeAsync(0)))
}

// The page and the Cash tab are lazy chunks (real imports), so each test renders and waits with real timers first.
const freeze = () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 13, 10, 0, 0))
}
beforeEach(() => {
  vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((cb) => setTimeout(() => cb(performance.now()), 0) as unknown as number)
})
afterEach(() => {
  toast.dismiss()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const DELETE = `DELETE /portfolios/${PID}/cash/${deposit.id}`
const deleteApi = () => cashApi(balancesOf([deposit]), { [DELETE]: { snapshot, balances: { THB: '0.0000', USD: '0.0000' } }, [RESTORE]: { entry: snapshot, balances: { THB: '50000.0000', USD: '0.0000' } } })

/** Deletes the deposit; the clock is frozen just before the confirm, so the toast's 5,000 ms start on the fake clock. */
async function deleteDeposit(frozen: boolean) {
  const api = deleteApi()
  const u = userEvent.setup()
  render(<Toaster />)
  openCash(api)
  await u.click(await screen.findByRole('button', { name: 'Actions for deposit 28 Nov 2026' }))
  await u.click(await screen.findByRole('menuitem', { name: 'Delete…' }))
  const confirm = within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' })
  if (frozen) {
    freeze()
    await act(async () => void fireEvent.click(confirm))
    await settle()
  } else {
    await u.click(confirm)
    await screen.findByText('Deposit deleted')
  }
  return { api }
}

describe('TC-C-3232 Undo window', () => {
  it('TC-C-3232 at 4,999 ms Undo is still on screen and sends the restore with the snapshot', async () => {
    const { api } = await deleteDeposit(true)
    const undo = screen.getByRole('button', { name: 'Undo' })
    await act(async () => void (await vi.advanceTimersByTimeAsync(4999)))
    expect(screen.getByRole('button', { name: 'Undo' })).toBe(undo)
    await act(async () => void fireEvent.click(undo))
    await settle()
    expect(api.callsTo(RESTORE)).toHaveLength(1)
    expect(api.callsTo(RESTORE)[0]?.body).toEqual({ entry: snapshot })
  })

  it('TC-C-3232 at 5,000 ms the toast is dismissed and there is no Undo left to press', async () => {
    const { api } = await deleteDeposit(true)
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
    await act(async () => void (await vi.advanceTimersByTimeAsync(5000)))
    // sonner marks the toast removed at its duration and unmounts it after its exit animation
    await act(async () => void (await vi.advanceTimersByTimeAsync(600)))
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
    expect(api.callsTo(RESTORE)).toHaveLength(0)
  })
})

describe('TC-C-3255 results are announced', () => {
  it('TC-C-3255 a deleted deposit is a toast with role status ("Deposit deleted") and an Undo action', async () => {
    await deleteDeposit(false)
    const item = screen.getByText('Deposit deleted').closest('li') as HTMLElement
    expect(item).toBeInTheDocument()
    // Deviation: the case says role="status" on the toast; sonner announces through a polite live region around its toasts
    // (the li carries no role), which is what a screen reader hears. Asserted as built.
    expect(item.closest('[aria-live="polite"]')).not.toBeNull()
    expect(within(item).getByRole('button', { name: 'Undo' })).toBeInTheDocument()
  })

  it('TC-C-3255 a failed save is text with role alert, and the live preview is not repeated', async () => {
    const api = cashApi(balancesOf([deposit]), {
      [`POST /portfolios/${PID}/cash`]: () => {
        throw new ApiError(500, { code: 'boom' })
      },
    })
    const u = userEvent.setup()
    render(<Toaster />)
    openCash(api)
    await u.click(await screen.findByRole('button', { name: 'Deposit' }))
    const d = within(await screen.findByRole('dialog'))
    await u.type(d.getByLabelText('Amount'), '5')
    await u.click(d.getByRole('button', { name: 'Add deposit' }))
    expect(await d.findByRole('alert')).toHaveTextContent('The entry could not be saved. Try again.')
    // The preview line is the only polite region of the form and it is not an alert
    expect(document.querySelectorAll('form [aria-live="polite"]')).toHaveLength(1)
    expect(within(d.getByRole('alert')).queryByText(/After this/)).not.toBeInTheDocument()
  })

  it('TC-C-3255 a saved entry is announced as a toast', async () => {
    const api = cashApi(balancesOf([deposit]), { [`POST /portfolios/${PID}/cash`]: { entry: { ...deposit, stockId: null }, balances: { THB: '0.0000', USD: '0.0000' } } })
    const u = userEvent.setup()
    render(<Toaster />)
    openCash(api)
    await u.click(await screen.findByRole('button', { name: 'Deposit' }))
    await u.type(within(await screen.findByRole('dialog')).getByLabelText('Amount'), '5')
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add deposit' }))
    await waitFor(() => expect(screen.getByText('Cash entry added')).toBeInTheDocument())
  })
})
