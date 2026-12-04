import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import type { Stock } from '@/features/stocks/types'
import { renderApp } from '@/test/render-app'
import { chainIdFor, makeList, makeStock, type StockOverrides } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi, deferred } from '@/test/stub-api'
import { patches, serverApi } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const inChain = (name: string, tickers: string[], extra: StockOverrides = {}) =>
  tickers.map((t) => makeStock({ ticker: t, valueChain: name, valueChainPosition: 'Upstream', ...extra }))

const lists = [makeList('L1', 'Core', 2)]
/** A fake server for the chain routes, over the given stocks. */
const api = (stocks: Stock[]) => serverApi(stocks, DEFAULT_SETTINGS, lists)

async function open(stub: StubApi, path = '/chains') {
  const view = renderApp(path, stub)
  await screen.findByRole('heading', { level: 1, name: 'Value chains' }, { timeout: 8000 })
  return view
}
const section = (name: string) => screen.getByRole('region', { name })
const menuButton = (chainName: string) => within(section(chainName)).getByRole('button', { name: `Actions for ${chainName}` })
const openRename = async (chainName: string) => {
  await userEvent.click(menuButton(chainName))
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit chain' }))
  return screen.findByRole('dialog')
}
const typeName = async (dialog: HTMLElement, text: string) => {
  const input = within(dialog).getByRole('textbox', { name: 'Name' })
  await userEvent.clear(input)
  if (text) await userEvent.type(input, text)
  return input
}
const renames = (stub: StubApi) => patches(stub)
const save = (dialog: HTMLElement) => userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

beforeEach(() => vi.clearAllMocks())

describe('edit chain dialog', () => {
  it('TC-U-938: a plain rename patches, toasts, re-reads and returns focus', async () => {
    // Two of the three stocks pass the Market filter, so the third is outside the view.
    const stocks = [
      ...inChain('AI semis', ['A', 'B'], { market: 'TH', exchange: 'SET', currency: 'THB' }),
      ...inChain('AI semis', ['C']),
    ]
    const stub = api(stocks)
    await open(stub, '/chains?market=TH')
    const dialog = await openRename('AI semis')
    expect(within(dialog).getByText('Renaming changes it on 3 stocks, including any outside this view.')).toBeInTheDocument()
    const reads = stub.callsTo('GET /stocks').length
    await typeName(dialog, 'AI & Semis')
    await save(dialog)
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Saved AI & Semis'))
    expect(renames(stub)[0]?.path).toBe(`/chains/${chainIdFor('AI semis')}`)
    expect(renames(stub)[0]?.body).toEqual({ name: 'AI & Semis' })
    await waitFor(() => expect(stub.callsTo('GET /stocks').length).toBe(reads + 1))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(menuButton('AI & Semis')).toHaveFocus())
  })

  it('TC-U-939: a known merge asks first, Back keeps the text, Merge sends merge true', async () => {
    const stocks = [...inChain('AI semis', ['A', 'B', 'C']), ...inChain('AI & Semis', ['D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'])]
    const stub = api(stocks)
    await open(stub)
    const dialog = await openRename('AI semis')
    const input = await typeName(dialog, 'ai & semis')
    await save(dialog)
    const title = await within(dialog).findByRole('heading', { name: 'Merge into "AI & Semis"?' })
    expect(title).toHaveFocus()
    expect(within(dialog).getByText(/"AI semis" \(3 stocks\) and "AI & Semis" \(8 stocks\) will become one chain named "ai & semis"/)).toBeInTheDocument()
    expect(renames(stub)).toHaveLength(0)

    await userEvent.click(within(dialog).getByRole('button', { name: 'Back' }))
    expect(within(dialog).getByRole('textbox', { name: 'Name' })).toHaveValue('ai & semis')
    expect(within(dialog).getByRole('textbox', { name: 'Name' })).toHaveFocus()
    expect(input).toBeDefined()
    await save(dialog)
    expect(renames(stub)).toHaveLength(0)
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Merge 11 stocks' }))
    await waitFor(() => expect(renames(stub)).toHaveLength(1))
    expect(renames(stub)[0]?.body).toEqual({ name: 'ai & semis', merge: true })
    // The toast counts the stocks the merged chain holds.
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Merged into ai & semis · 11 stocks'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('TC-U-939: after a merge focus lands on the merged chain heading', async () => {
    const stocks = [...inChain('Banks', ['A']), ...inChain('Finance', ['B', 'C'])]
    const stub = api(stocks)
    await open(stub)
    const dialog = await openRename('Banks')
    await typeName(dialog, 'Finance')
    await save(dialog)
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Merge 3 stocks' }))
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Finance' })).toHaveFocus())
  })

  it('TC-U-940: a 409 from a stale page moves to the merge step with the server figures', async () => {
    const stub = api(inChain('Banks', ['A', 'B']))
    // The page does not know the other chain (it appeared after the load), so the server's 409 carries its figures.
    stub.on('PATCH /chains/:id', (request: { body: unknown }) => {
      if ((request.body as { merge?: boolean }).merge) return { chain: { id: 'x', name: 'Finance' }, merged: { fromId: 'y', moved: 2, overlap: 0 } }
      throw new ApiError(409, { code: 'chain_exists', existingId: 'fin', existingName: 'Finance', existingCount: 2, overlap: 0 })
    })
    await open(stub)
    const dialog = await openRename('Banks')
    await typeName(dialog, 'Finance')
    await save(dialog)
    await within(dialog).findByRole('heading', { name: 'Merge into "Finance"?' })
    expect(within(dialog).getByText(/"Finance" \(2 stocks\)/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Merge 4 stocks' }))
    await waitFor(() => expect(renames(stub)).toHaveLength(2))
    expect(renames(stub)[0]?.body).not.toHaveProperty('merge')
    expect(renames(stub)[1]?.body).toMatchObject({ merge: true })
  })

  it('TC-U-941: a case-only rename is a plain rename', async () => {
    const stub = api(inChain('ai & semis', ['A', 'B']))
    await open(stub)
    const dialog = await openRename('ai & semis')
    await typeName(dialog, 'AI & Semis')
    await save(dialog)
    await waitFor(() => expect(renames(stub)).toHaveLength(1))
    expect(screen.queryByRole('heading', { name: /^Merge into/ })).toBeNull()
    expect(renames(stub)[0]?.body).toEqual({ name: 'AI & Semis' })
  })

  it('TC-U-942: errors keep the dialog and the typed name', async () => {
    const stub = api(inChain('Banks', ['A']))
    const answers: (() => unknown)[] = [
      () => {
        throw new ApiError(400, { code: 'validation_failed', errors: [{ path: 'name', message: 'Server says no.' }] })
      },
      () => {
        throw new ApiError(404, { code: 'not_found' })
      },
    ]
    stub.on('PATCH /chains/:id', () => answers.shift()?.())
    await open(stub)
    let dialog = await openRename('Banks')
    const input = await typeName(dialog, 'Lenders')
    await save(dialog)
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'))
    expect(within(dialog).getByText('Server says no.')).toBeInTheDocument()
    expect(input).toHaveValue('Lenders')

    await save(dialog)
    expect(await within(dialog).findByText('This chain no longer exists.')).toBeInTheDocument()
    expect(within(dialog).getByText('It may have been deleted or merged elsewhere.')).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Save' })).toBeNull()
    const closers = within(dialog).getAllByRole('button', { name: 'Close' })
    await userEvent.click(closers[closers.length - 1] as HTMLElement)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    stub.on('PATCH /chains/:id', () => {
      throw new ApiError(0, {}, 'network_error')
    })
    dialog = await openRename('Banks')
    const again = await typeName(dialog, 'Lenders')
    await save(dialog)
    expect(await within(dialog).findByText("Couldn't save the chain. Try again.")).toBeInTheDocument()
    expect(again).toHaveValue('Lenders')
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeEnabled()
  })

  it('TC-U-943: an unchanged or empty name sends nothing', async () => {
    const stub = api(inChain('AI & Semis', ['A']))
    await open(stub)
    let dialog = await openRename('AI & Semis')
    await save(dialog)
    expect(toast).toHaveBeenCalledWith('No changes to save')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    dialog = await openRename('AI & Semis')
    const input = await typeName(dialog, '')
    await save(dialog)
    expect(await within(dialog).findByText('Enter a name of 1 to 60 characters.')).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveFocus()
    expect(renames(stub)).toHaveLength(0)
  })

  it('TC-U-944: cancel returns focus to the opener', async () => {
    const stub = api([...inChain('Banks', ['A']), ...inChain('Oil', ['B'])])
    await open(stub)
    const dialog = await openRename('Banks')
    const input = within(dialog).getByRole('textbox', { name: 'Name' })
    expect(input).toHaveValue('Banks')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(menuButton('Banks')).toHaveFocus()
    expect(renames(stub)).toHaveLength(0)
  })

  it('a second Enter while saving sends one request and the dialog stays until the answer', async () => {
    const stub = api(inChain('Banks', ['A']))
    const gate = deferred<unknown>()
    stub.on('PATCH /chains/:id', () => gate.promise)
    await open(stub)
    const dialog = await openRename('Banks')
    await typeName(dialog, 'Lenders')
    await userEvent.keyboard('{Enter}{Enter}')
    await waitFor(() => expect(renames(stub)).toHaveLength(1))
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    gate.resolve({ chain: { id: chainIdFor('Banks'), name: 'Lenders' }, merged: null })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(renames(stub)).toHaveLength(1)
  })

  it('TC-U-945: the name limit counts code points, so 60 emoji fit and a 61st is cut', async () => {
    const stub = api(inChain('AI semis', ['A']))
    await open(stub)
    const dialog = await openRename('AI semis')
    const input = within(dialog).getByRole('textbox', { name: 'Name' }) as HTMLInputElement
    await userEvent.clear(input)
    await userEvent.click(input)
    await userEvent.paste('\u{1F600}'.repeat(61))
    expect(Array.from(input.value)).toHaveLength(60)
  })

  it('TC-U-946: when an action leaves the chain out of view, focus goes to the page heading', async () => {
    // Merging AI semis into Finance moves its stocks to Finance's id, so a filter on the old chain matches nothing.
    const stocks = [...inChain('AI semis', ['A', 'B']), ...inChain('Finance', ['C'])]
    const stub = api(stocks)
    await open(stub, `/chains?valueChain=${chainIdFor('AI semis')}`)
    const dialog = await openRename('AI semis')
    await typeName(dialog, 'Finance')
    await save(dialog)
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Merge 3 stocks' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Value chains' })).toHaveFocus())
  })
})
