import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { StubApi } from '@/test/stub-api'
import { ceoB, ceoServer, stock } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-10T12:00:00') })
})
afterEach(() => vi.useRealTimers())

const postPath = `POST /stocks/${stock.id}/ceo-years`
const open = (api: StubApi) => renderApp(`/stocks/${stock.id}`, api)
const openAdd = async (api: StubApi) => {
  open(api)
  await userEvent.click((await screen.findAllByRole('button', { name: 'Add year' }))[0]!)
  return await screen.findByRole('dialog', { name: 'Add CEO year · NVDA' })
}
const pickStyle = async (dialog: HTMLElement, label: string) => {
  await userEvent.click(within(dialog).getByRole('combobox', { name: 'Style' }))
  await userEvent.click(await screen.findByRole('option', { name: label }))
}

describe('CEO year dialog', () => {
  it('TC-C-2466: Add starts on Year, defaults to latest + 1 capped at the current year, keeps digits only', async () => {
    const dialog = await openAdd(ceoServer().api)
    const year = within(dialog).getByRole('textbox', { name: 'Year' })
    expect(year).toHaveFocus()
    expect(year).toHaveValue('2025')
    expect(year).toHaveAttribute('maxlength', '4')
    await userEvent.clear(year)
    await userEvent.type(year, 'a2b 0c2d6')
    expect(year).toHaveValue('2026')
  })

  it('TC-U-2441: blank name and style and a future year give three errors and no request', async () => {
    const api = ceoServer().api
    const dialog = await openAdd(api)
    const year = within(dialog).getByRole('textbox', { name: 'Year' })
    await userEvent.clear(year)
    await userEvent.type(year, '2099')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add year' }))

    expect(await within(dialog).findByText(/Year must be a whole year from 1900 to 2026/)).toBeInTheDocument()
    expect(within(dialog).getByText(/CEO name is required/)).toBeInTheDocument()
    expect(within(dialog).getByText(/Style is required/)).toBeInTheDocument()
    expect(year).toHaveAttribute('aria-invalid', 'true')
    expect(api.callsTo(postPath)).toHaveLength(0)
  })

  it('TC-C-2469: the Style select lists the seven styles in order and the body carries the key', async () => {
    const server = ceoServer([])
    const dialog = await openAdd(server.api)
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Style' }))
    const options = (await screen.findAllByRole('option')).map((o) => o.textContent)
    expect(options).toEqual(['Founder-led', 'Professional manager', 'Turnaround', 'Operator', 'Visionary', 'Financial engineer', 'Other'])
    await userEvent.click(screen.getByRole('option', { name: 'Financial engineer' }))
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'CEO name' }), '  Ann Lee ')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add year' }))

    await waitFor(() => expect(server.api.callsTo(postPath)).toHaveLength(1))
    expect(server.api.callsTo(postPath)[0]?.body).toEqual({ year: 2026, ceoName: 'Ann Lee', style: 'financial_engineer' })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Entry added'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    // After the re-read the new row's Edit button has focus.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit 2026 CEO entry' })).toHaveFocus())
    expect(await screen.findByText('Current: Financial engineer · 1 year')).toBeInTheDocument()
  })

  it('TC-U-2442: a year another row holds is refused before sending, naming the row', async () => {
    const api = ceoServer().api
    const dialog = await openAdd(api)
    const year = within(dialog).getByRole('textbox', { name: 'Year' })
    await userEvent.clear(year)
    await userEvent.type(year, '2024')
    expect(await within(dialog).findByText('2024 already has an entry (Jane Doe). Edit it instead.')).toBeInTheDocument()
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'CEO name' }), 'X')
    await pickStyle(dialog, 'Operator')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add year' }))
    expect(api.callsTo(postPath)).toHaveLength(0)
    expect(year).toHaveFocus()
  })

  it('TC-U-2442: a server 409 for a year the list did not show names the row it knows, and keeps the dialog', async () => {
    const server = ceoServer()
    const api = server.api
    // The list on screen lacks 2023, but the server has it.
    api.on(`GET /stocks/${stock.id}/ceo-years`, { items: ceoB().filter((r) => r.year !== 2023) })
    api.on(postPath, () => {
      throw new ApiError(409, { code: 'ceo_year_exists', existingId: 'c-2021' })
    })
    const dialog = await openAdd(api)
    const year = within(dialog).getByRole('textbox', { name: 'Year' })
    await userEvent.clear(year)
    await userEvent.type(year, '2023')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'CEO name' }), 'Zed')
    await pickStyle(dialog, 'Operator')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add year' }))

    expect(await within(dialog).findByText('2023 already has an entry (John Smith). Edit it instead.')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: 'CEO name' })).toHaveValue('Zed')
  })

  it('TC-C-2472: a 500, a 400 on fields and a 404 keep every typed value; 404 says the stock is gone', async () => {
    const api = ceoServer([]).api
    let answer: () => never = () => {
      throw new ApiError(500, { code: 'internal' })
    }
    api.on(postPath, () => answer())
    const dialog = await openAdd(api)
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'CEO name' }), 'Zed')
    await pickStyle(dialog, 'Operator')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add year' }))
    expect(await within(dialog).findByText("Couldn't save the entry. Try again.")).toBeInTheDocument()

    answer = () => {
      throw new ApiError(400, { code: 'validation_failed', errors: [{ path: 'ceoName', message: 'must be 1-100 characters' }] })
    }
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add year' }))
    expect(await within(dialog).findByText('CEO name must be 1-100 characters')).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: 'CEO name' })).toHaveFocus()

    answer = () => {
      throw new ApiError(404, { code: 'not_found' })
    }
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add year' }))
    expect(await within(dialog).findByText('This stock no longer exists.')).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'Back to stocks' })).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: 'CEO name' })).toHaveValue('Zed')
  })

  it('TC-C-2489: Ctrl+Enter submits, and a second submit while busy sends no second request', async () => {
    const server = ceoServer([])
    const dialog = await openAdd(server.api)
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'CEO name' }), 'Zed')
    await pickStyle(dialog, 'Operator')
    within(dialog).getByRole('textbox', { name: 'CEO name' }).focus()
    await userEvent.keyboard('{Control>}{Enter}{Enter}{/Control}')
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Entry added'))
    expect(server.api.callsTo(postPath)).toHaveLength(1)
  })
})

describe('CEO year dialog: edit', () => {
  const edit = async (api: StubApi, year = 2023) => {
    open(api)
    await userEvent.click(await screen.findByRole('button', { name: `Edit ${year} CEO entry` }))
    return await screen.findByRole('dialog', { name: 'Edit CEO year · NVDA' })
  }

  it('TC-C-2471: Edit starts on CEO name and sends only the changed field', async () => {
    const server = ceoServer()
    const dialog = await edit(server.api)
    const name = within(dialog).getByRole('textbox', { name: 'CEO name' })
    expect(name).toHaveFocus()
    await userEvent.clear(name)
    await userEvent.type(name, 'Janet Doe')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    const patch = `PATCH /stocks/${stock.id}/ceo-years/c-2023`
    await waitFor(() => expect(server.api.callsTo(patch)).toHaveLength(1))
    expect(server.api.callsTo(patch)[0]?.body).toEqual({ ceoName: 'Janet Doe' })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Entry updated'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit 2023 CEO entry' })).toHaveFocus())
  })

  it('TC-C-2471: saving with no change sends nothing and says so', async () => {
    const server = ceoServer()
    const dialog = await edit(server.api)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('No changes to save'))
    expect(server.api.calls.filter((c) => c.method === 'PATCH')).toHaveLength(0)
  })

  it('TC-C-2470: editing onto another row\'s year is refused; keeping its own year is not', async () => {
    const server = ceoServer()
    const dialog = await edit(server.api)
    const year = within(dialog).getByRole('textbox', { name: 'Year' })
    expect(within(dialog).queryByText(/already has an entry/)).not.toBeInTheDocument()
    await userEvent.clear(year)
    await userEvent.type(year, '2024')
    expect(await within(dialog).findByText('2024 already has an entry (Jane Doe). Edit it instead.')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(server.api.calls.filter((c) => c.method === 'PATCH')).toHaveLength(0)
  })
})
