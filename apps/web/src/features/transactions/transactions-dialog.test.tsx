import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Transaction } from '@investhesis/domain'
import { describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { localToday } from './transaction-form-model'
import { answer, api, entry, open, pickDate, stock } from './test-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const base = `/stocks/${stock.id}/transactions`
const sectionCard = () => screen.getByRole('heading', { name: 'Transactions' }).closest('[data-slot="card"]') as HTMLElement
const dialog = () => screen.getByRole('dialog')
const position = (log: Transaction[]) => answer(log).position

/** A stub whose log changes with the writes, like the API's. */
function live(initial: Transaction[], extra: Record<string, unknown> = {}) {
  const log = { current: [...initial] }
  const stubs = api(() => answer(log.current), extra)
  return { log, stubs }
}

async function openAdd() {
  const add = await waitFor(() => {
    const button = within(sectionCard()).getAllByRole('button', { name: /Add (trade|buy)/ })[0]!
    expect(button).not.toHaveAttribute('aria-disabled', 'true')
    return button
  })
  await userEvent.click(add)
  return within(await screen.findByRole('dialog'))
}

describe('Transaction dialog', () => {
  it('TC-U-1670 add a buy with the preview', async () => {
    const first = entry({ shares: '10.0000', price: '100.0000' })
    const { log, stubs } = live([first])
    const created = entry({ date: localToday(), shares: '10.0000', price: '120.0000' })
    stubs.on(`POST ${base}`, () => {
      log.current = [...log.current, created]
      return { transaction: created, position: position(log.current) }
    })
    open(stubs)
    const d = await openAdd()
    await userEvent.type(d.getByLabelText('Shares'), '10')
    await userEvent.type(d.getByLabelText('Price per share'), '120')
    expect(await d.findByText('After this trade: 20 shares · average $110.0000')).toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
    await waitFor(() => expect(stubs.callsTo(`POST ${base}`)).toHaveLength(1))
    expect(stubs.callsTo(`POST ${base}`)[0]!.body).toEqual({ type: 'buy', date: localToday(), shares: '10', price: '120' })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Buy added'))
    await waitFor(() => expect(document.activeElement?.getAttribute('data-transaction-menu')).toBe(created.id))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('TC-U-1671 an oversell is caught before sending', async () => {
    const { stubs } = live([entry({ shares: '10.0000', date: '2026-01-10' })])
    open(stubs)
    const d = await openAdd()
    await userEvent.click(d.getByRole('radio', { name: 'Sell' }))
    await pickDate(d, '2026-02-01')
    await userEvent.type(d.getByLabelText('Shares'), '15')
    await userEvent.type(d.getByLabelText('Price per share'), '120')
    await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
    expect(await d.findByText("Only 10 shares are held on 1 Feb 2026. A sell can't take the total below 0.")).toBeInTheDocument()
    expect(stubs.callsTo(`POST ${base}`)).toHaveLength(0)
    expect(d.getByLabelText('Shares')).toHaveFocus()
  })

  it('TC-U-1672 a 409 from the server lands on the field', async () => {
    const { stubs } = live([entry({ shares: '100.0000', date: '2026-01-10' })])
    stubs.on(`POST ${base}`, () => {
      throw new ApiError(409, { code: 'negative_position', date: '2026-03-01' })
    })
    open(stubs)
    const d = await openAdd()
    await userEvent.click(d.getByRole('radio', { name: 'Sell' }))
    await userEvent.type(d.getByLabelText('Shares'), '5')
    await userEvent.type(d.getByLabelText('Price per share'), '120')
    await userEvent.click(d.getByRole('button', { name: 'Add trade' }))
    expect(await d.findByText(/1 Mar 2026/)).toBeInTheDocument()
    expect(dialog()).toBeInTheDocument()
    await waitFor(() => expect(d.getByLabelText('Shares')).toHaveAttribute('aria-invalid', 'true'))
  })

  it('TC-U-1673 currency is fixed by the first trade: no radios, a portfolio in another currency is flagged', async () => {
    const aa = '00000000-0000-7000-8000-0000000000aa'
    const { stubs } = live([entry({ currency: 'THB', portfolioId: aa })], {
      'GET /portfolios': { items: [{ id: aa, name: 'Dime', description: null, currency: 'USD', transactions: 1 }] },
    })
    open(stubs)
    const d = await openAdd()
    expect(d.queryByRole('radio', { name: 'USD' })).not.toBeInTheDocument()
    expect(d.queryByRole('radio', { name: 'THB' })).not.toBeInTheDocument()
    expect(await d.findByText(/This stock's trades are in THB; Dime uses USD\./)).toBeInTheDocument()
  })

  it('TC-U-1674 edit sends only changed fields, and nothing when nothing changed', async () => {
    const e = entry({ shares: '10.0000', fee: '1.5000', note: 'dip' })
    const { stubs } = live([e])
    stubs.on(`PATCH ${base}/${e.id}`, () => ({ transaction: { ...e, shares: '12.0000', fee: null }, position: position([e]) }))
    open(stubs)
    const menu = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(`[data-transaction-menu="${e.id}"]`)
      expect(found).not.toBeNull()
      return found!
    })
    await userEvent.click(menu)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    let d = within(await screen.findByRole('dialog'))
    // Nothing changed: no request, a toast.
    await userEvent.click(d.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('No changes to save'))
    expect(stubs.callsTo(`PATCH ${base}/${e.id}`)).toHaveLength(0)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await userEvent.click(document.querySelector<HTMLElement>(`[data-transaction-menu="${e.id}"]`)!)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    d = within(await screen.findByRole('dialog'))
    await userEvent.clear(d.getByLabelText('Shares'))
    await userEvent.type(d.getByLabelText('Shares'), '12')
    await userEvent.clear(d.getByLabelText('Fee (optional)'))
    await userEvent.click(d.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(stubs.callsTo(`PATCH ${base}/${e.id}`)).toHaveLength(1))
    expect(stubs.callsTo(`PATCH ${base}/${e.id}`)[0]!.body).toEqual({ shares: '12', fee: null })
  })

  it('TC-U-1675 delete with Undo restores the snapshot, and focus goes to the neighbour', async () => {
    const [a, b, c] = [entry({ date: '2026-03-01' }), entry({ date: '2026-02-01' }), entry({ date: '2026-01-01' })]
    const { log, stubs } = live([c, b, a])
    stubs.on(`DELETE ${base}/${b.id}`, () => {
      log.current = log.current.filter((x) => x.id !== b.id)
      return { snapshot: b, position: position(log.current) }
    })
    stubs.on(`POST ${base}/restore`, () => {
      log.current = [...log.current, b]
      return { transaction: b, position: position(log.current) }
    })
    open(stubs)
    const menu = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(`[data-transaction-menu="${b.id}"]`)
      expect(found).not.toBeNull()
      return found!
    })
    await userEvent.click(menu)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete…' }))
    const d = within(await screen.findByRole('alertdialog'))
    expect(d.getByRole('button', { name: 'Cancel' })).toHaveFocus()
    await userEvent.click(d.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Trade deleted', expect.objectContaining({ duration: 5000 })))
    await waitFor(() => expect(document.activeElement?.getAttribute('data-transaction-menu')).toBe(c.id))
    const call = vi.mocked(toast).mock.calls.find((args) => args[0] === 'Trade deleted')!
    ;(call[1] as unknown as { action: { onClick: () => void } }).action.onClick()
    await waitFor(() => expect(stubs.callsTo(`POST ${base}/restore`)).toHaveLength(1))
    expect(stubs.callsTo(`POST ${base}/restore`)[0]!.body).toEqual({ entry: b })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Trade restored'))
  })

  it('TC-U-1676 a refused delete stays open and names the date', async () => {
    const e = entry({ date: '2026-01-01' })
    const { stubs } = live([e])
    stubs.on(`DELETE ${base}/${e.id}`, () => {
      throw new ApiError(409, { code: 'negative_position', date: '2026-02-01' })
    })
    open(stubs)
    const menu = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(`[data-transaction-menu="${e.id}"]`)
      expect(found).not.toBeNull()
      return found!
    })
    await userEvent.click(menu)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete…' }))
    const d = within(await screen.findByRole('alertdialog'))
    await userEvent.click(d.getByRole('button', { name: 'Delete' }))
    expect(await d.findByRole('alert')).toHaveTextContent('A later sell on 1 Feb 2026 needs these shares.')
    expect(d.getByRole('button', { name: 'Delete' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })

  it('TC-U-1677 at 1,000 trades Add trade is aria-disabled and the limit is noted', async () => {
    const log = Array.from({ length: 1000 }, (_, i) => entry({ date: `2025-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`, shares: '1.0000', price: '10.0000' }))
    open(api(answer(log)))
    expect(await screen.findByText('A stock can hold up to 1,000 trades.', {}, { timeout: 8000 })).toBeInTheDocument()
    for (const button of within(sectionCard()).getAllByRole('button', { name: 'Add trade' })) expect(button).toHaveAttribute('aria-disabled', 'true')
  }, 30000)
})
