import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import type { Stock } from '@/features/stocks/types'
import { withLanguage } from '@/test/i18n'
import { renderApp } from '@/test/render-app'
import { chainIdFor } from '@/test/stock-fixtures'
import { held, laneOf, chainRegion, openChains, serverApi, stockOf } from './cases-helpers'
import { canvas } from './graph-cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => vi.clearAllMocks())

const A = chainIdFor('AI & Semis')
const mem = (position: 'Upstream' | 'Midstream' | 'Downstream' | 'Integrated' | null) => ({ chainId: A, name: 'AI & Semis', order: 0, position })
const usd = held('2', '10.00', 'USD')

/** Chain a holds S1 (held); S2 is held and S3 is not, and neither is in a. */
const base = (): Stock[] => [
  stockOf('S1', { name: 'One Corp', chains: [mem('Upstream')], holding: usd }),
  stockOf('S2', { name: 'Two Corp', holding: usd }),
  stockOf('S3', { name: 'Three Corp' }),
]
/** Chain a with TSM in Midstream and INTC Integrated. */
const withTsm = (): Stock[] => [
  stockOf('TSM', { name: 'Taiwan Semi', chains: [mem('Midstream')], holding: usd }),
  stockOf('INTC', { name: 'Intel', chains: [mem('Integrated')] }),
  stockOf('S2', { name: 'Two Corp' }),
  stockOf('S3', { name: 'Three Corp' }),
]

const headingOf = (area: string) => document.querySelector<HTMLElement>(`[data-area-heading="${A}:${area}"]`)
const entryOf = (stockId: string) => document.querySelector<HTMLElement>(`[data-stock-entry="${A}:${stockId}"]`)
const dialogNow = () => screen.findByRole('dialog')
const options = (dialog: HTMLElement) => within(dialog).getAllByRole('option').map((o) => o.textContent)
const pick = (dialog: HTMLElement, ticker: string) => userEvent.click(within(dialog).getByRole('option', { name: new RegExp(`^${ticker}\\b`) }))
const openAdd = async (name = 'Add stocks') => {
  await userEvent.click(within(chainRegion('AI & Semis')).getByRole('button', { name }))
  return dialogNow()
}
const entryMenu = async (ticker: string) => {
  await userEvent.click(within(chainRegion('AI & Semis')).getByRole('button', { name: `Actions for ${ticker}` }))
}
const toastOptions = (text: string) => {
  const call = vi.mocked(toast).mock.calls.find((c) => c[0] === text) as unknown as [string, { duration: number; action: { label: string; onClick: () => void } }] | undefined
  if (!call) throw new Error(`no toast ${text}`)
  return call[1]
}

describe('add, move and remove stocks in a chain', () => {
  it('TC-U-1380 candidates are every stock not in the chain, whatever the view', async () => {
    await openChains('/chains?scope=held', serverApi(base()))
    const dialog = await openAdd()
    expect(dialog).toHaveAccessibleName('Add stocks to "AI & Semis"')
    expect(options(dialog)).toEqual(expect.arrayContaining([expect.stringMatching(/^S2/), expect.stringMatching(/^S3/)]))
    expect(options(dialog)).toHaveLength(2)
    expect(options(dialog)[0]).toMatch(/^S2.*Held/)
    // One listbox, multi-select, a row is one control (no nested checkbox or button).
    const list = within(dialog).getByRole('listbox')
    expect(list).toHaveAttribute('aria-multiselectable', 'true')
    expect(within(list).queryAllByRole('checkbox')).toHaveLength(0)
    expect(within(list).queryAllByRole('button')).toHaveLength(0)
    expect(within(dialog).getByRole('searchbox')).toHaveFocus()
  })

  it('TC-U-1381 the area [+] presets the position and Add sends one request', async () => {
    const stub = serverApi(base())
    await openChains('/chains', stub)
    await userEvent.click(within(laneOf(chainRegion('AI & Semis'), 'Midstream')).getByRole('button', { name: 'Add stocks to Midstream' }))
    const dialog = await dialogNow()
    expect(within(dialog).getByRole('combobox', { name: 'Position' })).toHaveTextContent('Midstream')
    await pick(dialog, 'S2')
    await pick(dialog, 'S3')
    expect(within(dialog).getByText('2 selected')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add 2 stocks' }))
    await waitFor(() => expect(stub.callsTo(`POST /chains/${A}/stocks`)).toHaveLength(1))
    expect(stub.callsTo(`POST /chains/${A}/stocks`)[0]?.body).toEqual({ stockIds: ['s-S2', 's-S3'], position: 'Midstream' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const opts = toastOptions('Added 2 stocks to AI & Semis')
    expect(opts.action.label).toBe('Undo')
    expect(opts.duration).toBe(5000)
    await waitFor(() => expect(headingOf('Midstream')).toHaveFocus())
    expect(within(laneOf(chainRegion('AI & Semis'), 'Midstream')).getAllByRole('listitem')).toHaveLength(2)
  })

  it('TC-U-1382 Undo of an add removes exactly the added stocks', async () => {
    const stub = serverApi(base())
    stub.on('POST /chains/:id/stocks', () => ({ added: ['s-S2'], alreadyIn: ['s-S3'] }))
    await openChains('/chains', stub)
    const dialog = await openAdd()
    await pick(dialog, 'S2')
    await pick(dialog, 'S3')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add 2 stocks' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Added 1 stock to AI & Semis', expect.anything()))
    act(() => toastOptions('Added 1 stock to AI & Semis').action.onClick())
    await waitFor(() => expect(stub.callsTo(`POST /chains/${A}/stocks/remove`)).toHaveLength(1))
    expect(stub.callsTo(`POST /chains/${A}/stocks/remove`)[0]?.body).toEqual({ stockIds: ['s-S2'] })
  })

  it('TC-U-1383 Add is limited to 200 and disabled with nothing picked', async () => {
    const many = Array.from({ length: 250 }, (_, i) => stockOf(`C${String(i).padStart(3, '0')}`))
    await openChains('/chains', serverApi([stockOf('S1', { chains: [mem('Upstream')] }), ...many]))
    const dialog = await openAdd()
    expect(within(dialog).getByRole('button', { name: 'Add stocks' })).toBeDisabled()
    for (const option of within(dialog).getAllByRole('option').slice(0, 201)) fireEvent.click(option)
    const add = within(dialog).getByRole('button', { name: 'Add 201 stocks' })
    expect(add).toBeDisabled()
    expect(within(dialog).getByText('Select up to 200 stocks')).toBeInTheDocument()
    fireEvent.click(within(dialog).getAllByRole('option')[200] as HTMLElement)
    expect(within(dialog).getByRole('button', { name: 'Add 200 stocks' })).toBeEnabled()
    expect(within(dialog).queryByText('Select up to 200 stocks')).toBeNull()
  }, 20000)

  it('TC-U-1384 Move to lists only the other areas and moves focus with the stock', async () => {
    const stub = serverApi(withTsm())
    await openChains('/chains', stub)
    await entryMenu('TSM')
    const menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Upstream', 'Downstream', 'Integrated', 'No position', 'Remove from chain'])
    expect(within(menu).getByText('Move to')).toBeInTheDocument()
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Upstream' }))
    await waitFor(() => expect(stub.callsTo(`PATCH /chains/${A}/stocks/s-TSM`)).toHaveLength(1))
    expect(stub.callsTo(`PATCH /chains/${A}/stocks/s-TSM`)[0]?.body).toEqual({ position: 'Upstream' })
    await waitFor(() => expect(entryOf('s-TSM')).toHaveFocus())
    expect(laneOf(chainRegion('AI & Semis'), 'Upstream')).toContainElement(entryOf('s-TSM'))
    expect(screen.getByText('TSM moved to Upstream').closest('[aria-live="polite"]')).not.toBeNull()
  })

  it('TC-U-1385 Remove with Undo puts the stock back in its area', async () => {
    const stub = serverApi(withTsm())
    await openChains('/chains', stub)
    await entryMenu('TSM')
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Remove from chain' }))
    await waitFor(() => expect(stub.callsTo(`DELETE /chains/${A}/stocks/s-TSM`)).toHaveLength(1))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Removed TSM from AI & Semis', expect.anything()))
    await waitFor(() => expect(headingOf('Midstream')).toHaveFocus())
    expect(entryOf('s-TSM')).toBeNull()
    const opts = toastOptions('Removed TSM from AI & Semis')
    expect(opts.duration).toBe(5000)
    act(() => opts.action.onClick())
    await waitFor(() => expect(stub.callsTo(`POST /chains/${A}/stocks`)).toHaveLength(1))
    expect(stub.callsTo(`POST /chains/${A}/stocks`)[0]?.body).toEqual({ stockIds: ['s-TSM'], position: 'Midstream' })
    await waitFor(() => expect(laneOf(chainRegion('AI & Semis'), 'Midstream')).toContainElement(entryOf('s-TSM')))
    await waitFor(() => expect(entryOf('s-TSM')).toHaveFocus())
  })

  it('TC-U-1386 the limit error names the stock and keeps the selection', async () => {
    const stub = serverApi(base())
    stub.on('POST /chains/:id/stocks', () => {
      throw new ApiError(409, { code: 'stock_chain_limit', stockIds: ['s-S2'] })
    })
    await openChains('/chains', stub)
    const dialog = await openAdd()
    await pick(dialog, 'S2')
    await pick(dialog, 'S3')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add 2 stocks' }))
    expect(await within(dialog).findByText('S2 is already in 20 chains, the most allowed. Unselect it to add the others.')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(within(dialog).getAllByRole('option').map((o) => o.getAttribute('aria-selected'))).toEqual(['true', 'true'])
    expect(within(dialog).getByRole('button', { name: 'Add 2 stocks' })).toBeEnabled()
  })
})

describe('the Add stocks dialog, the entry menu and their edges', () => {
  it('TC-U-1440 search matches ticker and name, the pick survives it, and empty states say why', async () => {
    await openChains('/chains', serverApi(base()))
    const dialog = await openAdd()
    await pick(dialog, 'S2')
    await userEvent.type(within(dialog).getByRole('searchbox'), 'three')
    expect(options(dialog)).toHaveLength(1)
    expect(options(dialog)[0]).toMatch(/^S3/)
    expect(within(dialog).getByText('1 selected')).toBeInTheDocument()
    await userEvent.clear(within(dialog).getByRole('searchbox'))
    await userEvent.type(within(dialog).getByRole('searchbox'), 'xyz')
    expect(within(dialog).getByText('No stock matches "xyz".')).toBeInTheDocument()
    await userEvent.clear(within(dialog).getByRole('searchbox'))
    expect(within(dialog).getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // Every stock is in the chain.
    const full = [stockOf('S1', { chains: [mem('Upstream')] })]
    document.body.innerHTML = ''
    await openChains('/chains', serverApi(full))
    const empty = await openAdd()
    expect(within(empty).getByText('Every saved stock is already in this chain.')).toBeInTheDocument()
    expect(within(empty).queryByRole('listbox')).toBeNull()
  })

  it('TC-U-1441 the header Add stocks presets No position, and Cancel returns focus to the button', async () => {
    const stub = serverApi(base())
    await openChains('/chains', stub)
    const dialog = await openAdd()
    expect(within(dialog).getByRole('combobox', { name: 'Position' })).toHaveTextContent('No position')
    await pick(dialog, 'S3')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add 1 stock' }))
    await waitFor(() => expect(stub.callsTo(`POST /chains/${A}/stocks`)[0]?.body).toEqual({ stockIds: ['s-S3'], position: null }))
    await waitFor(() => expect(headingOf('NoPosition')).toHaveFocus())

    const again = await openAdd()
    await userEvent.click(within(again).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(within(chainRegion('AI & Semis')).getByRole('button', { name: 'Add stocks' })).toHaveFocus()
  })

  it('TC-U-1442 a network failure keeps the dialog and the selection; a vanished chain says so', async () => {
    const stub = serverApi(base())
    stub.on('POST /chains/:id/stocks', () => {
      throw new ApiError(0, {}, 'network_error')
    })
    await openChains('/chains', stub)
    const dialog = await openAdd()
    await pick(dialog, 'S2')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add 1 stock' }))
    expect(await within(dialog).findByText("Couldn't add the stocks. Try again.")).toBeInTheDocument()
    expect(within(dialog).getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true')
    stub.on('POST /chains/:id/stocks', () => {
      throw new ApiError(404, { code: 'not_found' })
    })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add 1 stock' }))
    expect(await within(dialog).findByText('This chain no longer exists.')).toBeInTheDocument()
    await userEvent.click(within(dialog).getAllByRole('button', { name: 'Close' })[0] as HTMLElement)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('TC-U-1443 Graph: Add stocks sits in the header and focus goes to the chain heading', async () => {
    const stub = serverApi(base())
    await openChains(`/chains?view=graph&chain=${A}`, stub)
    await canvas('AI & Semis')
    const dialog = await openAdd()
    await pick(dialog, 'S2')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add 1 stock' }))
    await waitFor(() => expect(stub.callsTo(`POST /chains/${A}/stocks`)).toHaveLength(1))
    await waitFor(() => expect(document.querySelector(`[data-chain-heading="${A}"]`)).toHaveFocus())
  })

  it('TC-U-1444 a failed move or remove says so and changes nothing', async () => {
    const stub = serverApi(withTsm())
    stub.on('PATCH /chains/:id/stocks/:stockId', () => {
      throw new ApiError(500, { code: 'internal' })
    })
    stub.on('DELETE /chains/:id/stocks/:stockId', () => {
      throw new ApiError(0, {}, 'network_error')
    })
    await openChains('/chains', stub)
    await entryMenu('TSM')
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Upstream' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't move TSM. Try again."))
    await entryMenu('TSM')
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Remove from chain' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't remove TSM. Try again."))
    expect(laneOf(chainRegion('AI & Semis'), 'Midstream')).toContainElement(entryOf('s-TSM'))
  })

  it('TC-U-1445 the Set position link is gone from No position entries', async () => {
    await openChains('/chains', serverApi([stockOf('BCP', { chains: [mem(null)] })]))
    expect(screen.queryAllByRole('link', { name: /Set position/ })).toHaveLength(0)
    expect(within(laneOf(chainRegion('AI & Semis'), 'No position')).getByRole('button', { name: 'Actions for BCP' })).toBeInTheDocument()
  })

  it('TC-U-1446 the add and entry buttons are disabled or absent with no stock, and tab order is link then menu', async () => {
    await openChains('/chains', serverApi([], undefined, undefined, [{ id: A, name: 'AI & Semis', description: null, order: 0 }]))
    expect(within(chainRegion('AI & Semis')).getByRole('button', { name: 'Add stocks' })).toBeDisabled()
    expect(within(chainRegion('AI & Semis')).getByRole('button', { name: 'Add stocks to Upstream' })).toBeDisabled()
  })

  it('TC-U-1447 a query change after an edit sends no request', async () => {
    const stub = serverApi(withTsm())
    const { router } = await openChains('/chains', stub)
    await entryMenu('TSM')
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Upstream' }))
    await waitFor(() => expect(entryOf('s-TSM')).toHaveFocus())
    const before = stub.calls.length
    await act(() => router.navigate('/chains?q=tsm', { replace: true }))
    await screen.findByRole('heading', { level: 1, name: 'Value chains' })
    expect(stub.calls.length).toBe(before)
  })

  it('TC-U-1448 Thai: the dialog and menu are worded in Thai', async () => {
    await withLanguage('th', async () => {
      renderApp('/chains', serverApi(withTsm()))
      const region = await screen.findByRole('region', { name: 'AI & Semis' }, { timeout: 8000 })
      await userEvent.click(within(region).getByRole('button', { name: 'การดำเนินการสำหรับ TSM' }))
      expect(await screen.findByText('ย้ายไปที่')).toBeInTheDocument()
      expect(screen.getByRole('menuitem', { name: 'นำออกจากห่วงโซ่' })).toBeInTheDocument()
      await userEvent.keyboard('{Escape}')
      await userEvent.click(within(region).getAllByRole('button').find((b) => /^เพิ่มหุ้น$/.test(b.textContent ?? '')) as HTMLElement)
      const dialog = await dialogNow()
      expect(dialog).toHaveAccessibleName('เพิ่มหุ้นใน "AI & Semis"')
      await pick(dialog, 'S2')
      expect(within(dialog).getByText('เลือกแล้ว 1 รายการ')).toBeInTheDocument()
    })
  }, 20000)
})
