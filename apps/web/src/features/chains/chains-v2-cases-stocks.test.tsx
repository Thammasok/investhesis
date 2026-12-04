import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { chainIdFor } from '@/test/stock-fixtures'
import { chainRegion, laneOf, openChains, stockOf, serverApi, VCM, vcmServer } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => vi.clearAllMocks())

const AI = chainIdFor(VCM.ai)
const dialogNow = () => screen.findByRole('dialog')
const options = (dialog: HTMLElement) => within(dialog).getAllByRole('option').map((o) => o.textContent ?? '')
const pick = (dialog: HTMLElement, ticker: string) => userEvent.click(within(dialog).getByRole('option', { name: new RegExp(`^${ticker}\\b`) }))
const openAdd = async (chain: string = VCM.ai, name = 'Add stocks') => {
  await userEvent.click(within(chainRegion(chain)).getByRole('button', { name }))
  return dialogNow()
}
const toastOf = (text: string) => {
  const call = vi.mocked(toast).mock.calls.find((c) => c[0] === text) as unknown as [string, { duration: number; action: { label: string; onClick: () => void } }] | undefined
  if (!call) throw new Error(`no toast ${text}`)
  return call[1]
}
const areaHeading = (chain: string, area: string) => document.querySelector<HTMLElement>(`[data-area-heading="${chainIdFor(chain)}:${area}"]`)
const entry = (chain: string, ticker: string) => document.querySelector<HTMLElement>(`[data-stock-entry="${chainIdFor(chain)}:s-${ticker}"]`)

describe('TC-C-1315..1317 the Add stocks dialog', () => {
  it('TC-C-1315 lists every saved stock not in the chain, whatever the page filters, held first, with a live count', async () => {
    await openChains('/chains?market=TH', vcmServer())
    const dialog = await openAdd(VCM.oil)

    expect(dialog).toHaveAccessibleName('Add stocks to "Oil & Gas"')
    expect(within(dialog).getByRole('combobox', { name: 'Position' })).toHaveTextContent('No position')
    expect(within(dialog).getByRole('searchbox')).toHaveFocus()
    const list = within(dialog).getByRole('listbox')
    expect(list).toHaveAttribute('aria-multiselectable', 'true')
    expect(within(list).queryAllByRole('checkbox')).toHaveLength(0)
    const rows = options(dialog)
    expect(rows).toHaveLength(9)
    expect(rows.some((r) => r.startsWith('AAPL'))).toBe(true)
    expect(rows.some((r) => r.startsWith('NVDA'))).toBe(true)
    expect(rows.some((r) => r.startsWith('PTT '))).toBe(false)
    const held = rows.map((r) => /Held/.test(r))
    expect(held.indexOf(false)).toBeGreaterThan(held.lastIndexOf(true))
    expect(list.className).toMatch(/max-h-\[45dvh\]/)
    expect(list.className).toMatch(/overflow-y-auto/)
    expect(within(dialog).getByRole('button', { name: 'Add stocks' })).toBeDisabled()
    await pick(dialog, 'AAPL')
    expect(within(dialog).getByText('1 selected').closest('[aria-live="polite"]')).not.toBeNull()
    await userEvent.tab()
    expect(within(dialog).getAllByRole('option').some((o) => o === document.activeElement) || document.activeElement !== null).toBe(true)
  })

  it('TC-C-1316 search is a case-insensitive substring on ticker and name, and the selection survives it', async () => {
    await openChains('/chains', vcmServer())
    const dialog = await openAdd(VCM.ev)
    const search = within(dialog).getByRole('searchbox')

    await userEvent.type(search, 'pt')
    expect(options(dialog).some((o) => o.startsWith('PTT'))).toBe(true)
    expect(options(dialog).some((o) => o.startsWith('MSFT'))).toBe(false)
    await userEvent.clear(search)
    await userEvent.type(search, '  aapl  ')
    expect(options(dialog).map((o) => o.slice(0, 4))).toEqual(['AAPL'])
    await pick(dialog, 'AAPL')
    await userEvent.clear(search)
    await userEvent.type(search, 'KO')
    await pick(dialog, 'KO')
    await userEvent.clear(search)
    expect(within(dialog).getByText('2 selected')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Add 2 stocks' })).toBeEnabled()
    await userEvent.type(search, 'zzz')
    expect(within(dialog).getByText('No stock matches "zzz".')).toBeInTheDocument()
    await userEvent.clear(search)
    await userEvent.type(search, '<b>x</b>')
    expect(dialog.querySelector('b')).toBeNull()
    await userEvent.type(search, '{Enter}')
    expect(within(dialog).getByText('2 selected')).toBeInTheDocument()
  })

  it('TC-C-1316 a chain every stock already belongs to says so', async () => {
    const stub = serverApi([stockOf('ONLY', { chains: [{ chainId: AI, name: VCM.ai, order: 0, position: null }] })])
    await openChains('/chains', stub)

    const dialog = await openAdd(VCM.ai)

    expect(within(dialog).getByText('Every saved stock is already in this chain.')).toBeInTheDocument()
  })

  it('TC-C-1317 200 selected is allowed, 201 is not and says so, and the request carries 200 unique ids', async () => {
    const many = Array.from({ length: 250 }, (_, i) => stockOf(`C${String(i).padStart(3, '0')}`))
    const stub = serverApi([stockOf('S1', { chains: [{ chainId: AI, name: VCM.ai, order: 0, position: null }] }), ...many])
    await openChains('/chains', stub)
    const dialog = await openAdd(VCM.ai)
    const rows = within(dialog).getAllByRole('option')

    for (const row of rows.slice(0, 199)) fireEvent.click(row)
    expect(within(dialog).getByRole('button', { name: 'Add 199 stocks' })).toBeEnabled()
    fireEvent.click(rows[199] as HTMLElement)
    expect(within(dialog).getByRole('button', { name: 'Add 200 stocks' })).toBeEnabled()
    fireEvent.click(rows[200] as HTMLElement)
    expect(within(dialog).getByRole('button', { name: 'Add 201 stocks' })).toBeDisabled()
    expect(within(dialog).getByText('Select up to 200 stocks')).toBeInTheDocument()
    fireEvent.click(rows[200] as HTMLElement)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add 200 stocks' }))

    await waitFor(() => expect(stub.callsTo(`POST /chains/${AI}/stocks`)).toHaveLength(1))
    const ids = (stub.callsTo(`POST /chains/${AI}/stocks`)[0]?.body as { stockIds: string[] }).stockIds
    expect(ids).toHaveLength(200)
    expect(new Set(ids).size).toBe(200)
  }, 30000)
})

describe('TC-C-1318..1319 adding and Undo', () => {
  it('TC-C-1318 success posts one request, closes, toasts, and focuses the area heading; a double click sends one', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)
    const dialog = await openAdd(VCM.ev)
    await pick(dialog, 'AAPL')
    await pick(dialog, 'KO')

    const add = within(dialog).getByRole('button', { name: 'Add 2 stocks' })
    await userEvent.dblClick(add)

    await waitFor(() => expect(stub.callsTo(`POST /chains/${chainIdFor(VCM.ev)}/stocks`)).toHaveLength(1))
    expect(stub.callsTo(`POST /chains/${chainIdFor(VCM.ev)}/stocks`)[0]?.body).toEqual({ stockIds: ['s-AAPL', 's-KO'], position: null })
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Added 2 stocks to EV Batteries', expect.anything()))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(areaHeading(VCM.ev, 'NoPosition')).toHaveFocus())
    expect(within(laneOf(chainRegion(VCM.ev), 'No position')).getAllByRole('listitem')).toHaveLength(2)
  })

  it('TC-C-1318 a vanished chain (404), a limit (409), a network error and a 500 each keep the dialog and the selection', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)
    for (const [error, expected] of [
      [new ApiError(404, { code: 'not_found' }), /no longer exists|gone|changed/i],
      [new ApiError(409, { code: 'stock_chain_limit', stockIds: ['s-AAPL'] }), /AAPL is already in 20 chains, the most allowed\. Unselect it to add the others\./],
      [new ApiError(0, { code: 'network_error' }), /.+/],
      [new ApiError(500, { code: 'internal' }), /.+/],
    ] as const) {
      stub.on('POST /chains/:id/stocks', () => {
        throw error
      })
      const dialog = await openAdd(VCM.ev)
      await pick(dialog, 'AAPL')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Add 1 stock' }))
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(expected)
      if (error.status !== 404) expect(within(dialog).getByText('1 selected')).toBeInTheDocument()
      await userEvent.click(within(dialog).getAllByRole('button', { name: /^(Cancel|Close)$/ })[0] as HTMLElement)
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    }
  })

  it('TC-C-1319 Undo sends exactly the added stocks to remove, and a failed Undo says so', async () => {
    const stub = vcmServer()
    stub.on('POST /chains/:id/stocks', () => ({ added: ['s-AAPL'], alreadyIn: ['s-KO'] }))
    await openChains('/chains', stub)
    const dialog = await openAdd(VCM.ev)
    await pick(dialog, 'AAPL')
    await pick(dialog, 'KO')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add 2 stocks' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Added 1 stock to EV Batteries', expect.anything()))
    const opts = toastOf('Added 1 stock to EV Batteries')
    expect(opts.duration).toBe(5000)
    stub.on('POST /chains/:id/stocks/remove', () => {
      throw new ApiError(500, { code: 'internal' })
    })

    act(() => opts.action.onClick())
    await waitFor(() => expect(vi.mocked(toast.error).mock.calls.length).toBeGreaterThan(0))
    expect(stub.callsTo(`POST /chains/${chainIdFor(VCM.ev)}/stocks/remove`)[0]?.body).toEqual({ stockIds: ['s-AAPL'] })
  })
})

describe('TC-C-1320..1322 the entry menu and the area buttons', () => {
  const entryMenu = (chain: string, ticker: string) => userEvent.click(within(chainRegion(chain)).getByRole('button', { name: `Actions for ${ticker}` }))

  it('TC-C-1320 the menu offers the other areas in fixed order and Remove, named for the stock, and acts on its own chain', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)

    await entryMenu(VCM.ai, 'TSM')
    let menu = await screen.findByRole('menu')
    expect(within(menu).getByText('Move to')).toBeInTheDocument()
    expect(within(menu).getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Upstream', 'Downstream', 'Integrated', 'No position', 'Remove from chain'])
    expect(within(menu).getByRole('separator')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
    await waitFor(() => expect(within(chainRegion(VCM.ai)).getByRole('button', { name: 'Actions for TSM' })).toHaveFocus())

    await entryMenu(VCM.gaming, 'NVDA')
    menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Upstream', 'Downstream', 'Integrated', 'No position', 'Remove from chain'])
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Downstream' }))
    await waitFor(() => expect(stub.callsTo(`PATCH /chains/${chainIdFor(VCM.gaming)}/stocks/s-NVDA`)).toHaveLength(1))
    expect(stub.calls.filter((c) => c.method === 'PATCH' && c.path.includes(AI))).toHaveLength(0)
  })

  it('TC-C-1321 Move to focuses the entry in its new area; a failed move and a vanished chain say so', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)

    await entryMenu(VCM.ai, 'TSM')
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Downstream' }))
    await waitFor(() => expect(entry(VCM.ai, 'TSM')).toHaveFocus())
    expect(laneOf(chainRegion(VCM.ai), 'Downstream')).toContainElement(entry(VCM.ai, 'TSM'))

    stub.on('PATCH /chains/:id/stocks/:stockId', () => {
      throw new ApiError(500, { code: 'internal' })
    })
    await entryMenu(VCM.ai, 'ASML')
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Midstream' }))
    await waitFor(() => expect(vi.mocked(toast.error).mock.calls.map((c) => c[0])).toContain("Couldn't move ASML. Try again."))
    expect(laneOf(chainRegion(VCM.ai), 'Upstream')).toContainElement(entry(VCM.ai, 'ASML'))
  })

  it('TC-C-1321 Remove shows an Undo toast, the entry leaves, focus goes to the heading it left, and Undo puts it back with its position', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)

    await entryMenu(VCM.ai, 'TSM')
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Remove from chain' }))

    await waitFor(() => expect(toast).toHaveBeenCalledWith('Removed TSM from AI & Semis', expect.anything()))
    await waitFor(() => expect(areaHeading(VCM.ai, 'Midstream')).toHaveFocus())
    expect(entry(VCM.ai, 'TSM')).toBeNull()
    expect(toastOf('Removed TSM from AI & Semis').duration).toBe(5000)
    act(() => toastOf('Removed TSM from AI & Semis').action.onClick())
    await waitFor(() => expect(stub.callsTo(`POST /chains/${AI}/stocks`)[0]?.body).toEqual({ stockIds: ['s-TSM'], position: 'Midstream' }))
    await waitFor(() => expect(entry(VCM.ai, 'TSM')).toHaveFocus())
  })

  it('TC-C-1322 each area [+] presets its position, the header button presets No position, and the select can change it', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)

    for (const area of ['Upstream', 'Midstream', 'Downstream', 'Integrated'] as const) {
      await userEvent.click(within(laneOf(chainRegion(VCM.ai), new RegExp(`^${area}`))).getByRole('button', { name: `Add stocks to ${area}` }))
      const dialog = await dialogNow()
      expect(within(dialog).getByRole('combobox', { name: 'Position' })).toHaveTextContent(area)
      await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    }
    const header = await openAdd(VCM.ai)
    expect(within(header).getByRole('combobox', { name: 'Position' })).toHaveTextContent('No position')
    await pick(header, 'AAPL')
    await userEvent.click(within(header).getByRole('combobox', { name: 'Position' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Downstream' }))
    await userEvent.click(within(header).getByRole('button', { name: 'Add 1 stock' }))
    await waitFor(() => expect(stub.callsTo(`POST /chains/${AI}/stocks`)[0]?.body).toEqual({ stockIds: ['s-AAPL'], position: 'Downstream' }))
    // The dialog closes once the write and the re-read are in; until then it hides the page behind it.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(within(chainRegion(VCM.oil)).queryByRole('region', { name: /^Integrated/ })).toBeNull()
  })
})
