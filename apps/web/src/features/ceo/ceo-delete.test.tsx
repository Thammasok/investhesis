import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { ceoServer, rowPath, stock } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
})

const restorePath = `POST /stocks/${stock.id}/ceo-years/restore`
type Undo = [string, { duration: number; action: { label: string; onClick: () => void } }]
const deletedToast = () => vi.mocked(toast).mock.calls.find((c) => c[0] === 'Entry deleted') as Undo | undefined

async function deleteRow(year: number) {
  await userEvent.click(await screen.findByRole('button', { name: `Delete ${year} CEO entry` }))
  const confirm = await screen.findByRole('alertdialog', { name: `Delete the ${year} CEO entry?` })
  return confirm
}

describe('CEO delete and undo', () => {
  it('TC-U-2444 and TC-C-2473: Cancel is focused; confirm deletes; the toast has Undo for 5000 ms; Undo restores the snapshot', async () => {
    const server = ceoServer()
    renderApp(`/stocks/${stock.id}`, server.api)
    const confirm = await deleteRow(2024)
    expect(within(confirm).getByText('The entry for Jane Doe will be deleted.')).toBeInTheDocument()
    expect(within(confirm).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(server.api.callsTo(`DELETE ${rowPath('c-2024')}`)).toHaveLength(1))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Edit 2024 CEO entry' })).not.toBeInTheDocument())
    await waitFor(() => expect(deletedToast()).toBeDefined())
    expect(deletedToast()?.[1].duration).toBe(5000)
    expect(deletedToast()?.[1].action.label).toBe('Undo')
    // Focus goes to the neighbour's Edit button (the row below, 2023).
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit 2023 CEO entry' })).toHaveFocus())

    deletedToast()?.[1].action.onClick()
    await waitFor(() => expect(server.api.callsTo(restorePath)).toHaveLength(1))
    expect((server.api.callsTo(restorePath)[0]?.body as { entry: { id: string } }).entry.id).toBe('c-2024')
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Entry restored'))
    await waitFor(() =>
      expect(screen.getAllByRole('article').map((r) => r.querySelector('time')?.textContent)).toEqual(['2024', '2023', '2021']),
    )
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit 2024 CEO entry' })).toHaveFocus())
    expect(await screen.findByText('Current: Turnaround · 3 years')).toBeInTheDocument()
  })

  it('TC-C-2474: deleting the only row puts focus on the heading and shows the empty card', async () => {
    const server = ceoServer([ceoServer().rows()[0]!])
    renderApp(`/stocks/${stock.id}`, server.api)
    const confirm = await deleteRow(2024)
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('No CEO history yet')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'CEO history' })).toHaveFocus())
    expect(screen.getByText('Current: not set')).toBeInTheDocument()
  })

  it('TC-C-2473: Cancel changes nothing and returns focus to the Delete button', async () => {
    const server = ceoServer()
    renderApp(`/stocks/${stock.id}`, server.api)
    const confirm = await deleteRow(2023)
    await userEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete 2023 CEO entry' })).toHaveFocus())
    expect(server.api.calls.filter((c) => c.method === 'DELETE')).toHaveLength(0)
  })

  it('TC-C-2473: a failed delete keeps the dialog and the row', async () => {
    const server = ceoServer()
    server.api.on(`DELETE ${rowPath(':ceoYearId')}`, () => {
      throw new ApiError(500, { code: 'internal' })
    })
    renderApp(`/stocks/${stock.id}`, server.api)
    const confirm = await deleteRow(2024)
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete' }))
    expect(await within(screen.getByRole('alertdialog')).findByText("Couldn't delete the entry.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit 2024 CEO entry', hidden: true })).toBeInTheDocument()
    expect(deletedToast()).toBeUndefined()
  })

  it('TC-C-2473: an Undo that meets a refilled year names the row that holds it, and the row stays deleted', async () => {
    const server = ceoServer()
    renderApp(`/stocks/${stock.id}`, server.api)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete 2021 CEO entry' }))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(deletedToast()).toBeDefined())
    server.api.on(restorePath, () => {
      throw new ApiError(409, { code: 'ceo_year_exists', existingId: 'c-2023' })
    })
    deletedToast()?.[1].action.onClick()
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Couldn't restore the entry: 2021 already has an entry (Jane Doe)."),
    )
    expect(screen.queryByRole('button', { name: 'Edit 2021 CEO entry' })).not.toBeInTheDocument()
  })

  it('TC-C-2473: an Undo for a stock that is gone says so', async () => {
    const server = ceoServer()
    renderApp(`/stocks/${stock.id}`, server.api)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete 2021 CEO entry' }))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(deletedToast()).toBeDefined())
    server.api.on(restorePath, () => {
      throw new ApiError(404, { code: 'not_found' })
    })
    deletedToast()?.[1].action.onClick()
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('This entry or stock no longer exists.'))
  })
})
