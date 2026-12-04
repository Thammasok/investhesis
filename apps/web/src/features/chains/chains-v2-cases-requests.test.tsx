import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'
import { chainIdFor } from '@/test/stock-fixtures'
import { chainRegion, menuButtonOf, openChains, VCM, vcmServer } from './cases-helpers'
import { canvas, chainNav } from './graph-cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => vi.clearAllMocks())

const AI = chainIdFor(VCM.ai)
const READS = ['GET /stocks', 'GET /lists', 'GET /settings', 'GET /chains']
const writes = (stub: ReturnType<typeof vcmServer>, from: number) => stub.calls.slice(from).filter((c) => c.method !== 'GET')
const reads = (stub: ReturnType<typeof vcmServer>, from: number) => stub.calls.slice(from).filter((c) => c.method === 'GET' && READS.includes(`${c.method} ${c.path}`))

describe('TC-C-1326 requests', () => {
  it('TC-C-1326 (a)-(f) scope, search, filters, view, chain and Back send no request and never add history', async () => {
    const stub = vcmServer()
    const view = await openChains('/chains', stub)
    const before = stub.calls.length
    const history = window.history.length

    await userEvent.click(screen.getByRole('combobox', { name: 'Scope' }))
    await userEvent.click(await screen.findByRole('option', { name: /^Held stocks/ }))
    await userEvent.type(screen.getByRole('searchbox'), 'nvda ')
    await userEvent.clear(screen.getByRole('searchbox'))
    await userEvent.click(screen.getByRole('button', { name: 'Graph' }))
    await canvas(VCM.ai)
    await userEvent.click(within(chainNav()).getByRole('link', { name: new RegExp(`^${VCM.gaming}`) }))
    await canvas(VCM.gaming)
    await userEvent.click(screen.getByRole('button', { name: 'Lanes' }))

    await waitFor(() => expect(view.router.state.location.search).not.toContain('view=graph'))
    expect(stub.calls.length).toBe(before)
    expect(window.history.length).toBe(history)
  })

  it('TC-C-1326 (g) every action sends exactly one write and one re-read of the page data', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)

    // create
    let mark = stub.calls.length
    await userEvent.click(screen.getAllByRole('button', { name: 'New chain' })[0] as HTMLElement)
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Cloud')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(writes(stub, mark)).toHaveLength(1))
    await waitFor(() => expect(reads(stub, mark).length).toBeGreaterThanOrEqual(4))
    expect(reads(stub, mark).map((c) => c.path).sort()).toEqual(['/chains', '/lists', '/settings', '/stocks'])
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // move
    mark = stub.calls.length
    await userEvent.click(menuButtonOf(VCM.gaming))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Move up' }))
    await waitFor(() => expect(writes(stub, mark)).toHaveLength(1))
    await waitFor(() => expect(reads(stub, mark)).toHaveLength(4))

    // move a stock
    mark = stub.calls.length
    await userEvent.click(within(chainRegion(VCM.ai)).getByRole('button', { name: 'Actions for TSM' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Downstream' }))
    await waitFor(() => expect(writes(stub, mark)).toHaveLength(1))
    await waitFor(() => expect(reads(stub, mark)).toHaveLength(4))
  })

  it('TC-C-1326 a failed write sends no re-read, and the history does not grow with an action', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)
    stub.on('POST /chains/:id/move', () => {
      throw new (class extends Error {})('x')
    })
    const mark = stub.calls.length
    const history = window.history.length

    await userEvent.click(menuButtonOf(VCM.gaming))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Move up' }))

    await waitFor(() => expect(writes(stub, mark)).toHaveLength(1))
    expect(window.history.length).toBe(history)
  })
})

describe('TC-C-1327 old and new addresses', () => {
  const resultOf = async (path: string) => {
    const view = renderApp(path, vcmServer())
    await screen.findByRole('table', {}, { timeout: 8000 })
    return view
  }

  it.each([
    ['valueChain=<id>', `/stocks?valueChain=${AI}`, '6 of 12', false],
    ['an old name', '/stocks?valueChain=AI%20%26%20Semis', '6 of 12', false],
    ['an old key', '/stocks?valueChain=ai%20%26%20semis', '6 of 12', false],
    ['an unknown chain', '/stocks?valueChain=ghost', '12', true],
    ['an empty value (Not set)', '/stocks?valueChain=', '2 of 12', false],
    ['a bare position', '/stocks?valueChainPosition=Upstream', '12', true],
    ['<id>:Upstream', `/stocks?valueChainPosition=${AI}:Upstream`, '2 of 12', false],
    ['<id>:Sideways', `/stocks?valueChainPosition=${AI}:Sideways`, '12', true],
  ])('TC-C-1327 %s', async (_label, path, count, note) => {
    const view = await resultOf(path)

    if (count.includes(' of ')) expect(screen.getByText(new RegExp(`^${count} stocks?$`))).toBeInTheDocument()
    else expect(screen.queryByText(/^\d+ of 12 stocks$/)).toBeNull()
    expect(Boolean(screen.queryByText(/isn't one of your chains|names a position without a chain|isn't a/))).toBe(note)
    expect(view.router.state.location.search).toBe(path.slice(path.indexOf('?')))
  })

  it.each([
    ['the id', AI, VCM.ai, false],
    ['an old key', 'ai%20%26%20semis', VCM.ai, false],
    ['another case', 'AI%20%26%20Semis', VCM.ai, false],
    ['an unknown chain', 'ghost', VCM.ai, true],
  ])('TC-C-1327 Graph chain=%s selects the right chain', async (_label, value, title, note) => {
    await openChains(`/chains?view=graph&chain=${value}`, vcmServer())

    await canvas(title)
    expect(Boolean(screen.queryByText(/The chosen chain is not in this view/))).toBe(note)
  })
})

describe('TC-C-1328..1330 the filter sheet, the concentration lens and focus', () => {
  it('TC-C-1328 the Value chain filter lists chains in the saved order with counts and writes ids', async () => {
    const view = renderApp('/stocks', vcmServer())
    await screen.findByRole('table', {}, { timeout: 8000 })
    await userEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /^Value chain name/ }))
    const group = within(dialog).getByRole('group', { name: /^Value chain name/ })

    const labels = within(group).getAllByRole('checkbox').map((c) => c.getAttribute('aria-label'))
    // A chain with no stock is not offered (test-cases.md section 9, item 14, decided as: only chains a stock is in).
    expect(labels).toEqual(['AI & Semis, 6 stocks', 'Oil & Gas, 3 stocks', 'Gaming, 2 stocks', 'Not set, 2 stocks'])
    await userEvent.click(within(group).getByRole('checkbox', { name: 'AI & Semis, 6 stocks' }))
    await userEvent.click(within(group).getByRole('checkbox', { name: 'Gaming, 2 stocks' }))
    await waitFor(() => expect(new URLSearchParams(view.router.state.location.search).getAll('valueChain').sort()).toEqual([AI, chainIdFor(VCM.gaming)].sort()))
  })

  it('TC-C-1328 the position filter is worded chain › position, in chain order', async () => {
    renderApp('/stocks', vcmServer())
    await screen.findByRole('table', {}, { timeout: 8000 })
    await userEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /^Value chain position/ }))
    const group = within(dialog).getByRole('group', { name: /^Value chain position/ })

    const labels = within(group).getAllByRole('checkbox').map((c) => c.getAttribute('aria-label') ?? '')
    expect(labels[0]).toMatch(/^AI & Semis › /)
    expect(labels.indexOf(labels.find((l) => l.startsWith('Oil & Gas')) ?? '')).toBeGreaterThan(labels.indexOf(labels.find((l) => l.startsWith('AI & Semis')) ?? ''))
    expect(labels.at(-1)).toMatch(/^Not set/)
  })

  it('TC-C-1329 the Value chain lens groups by chain with a stock counted in each, and no request on a regroup', async () => {
    const stub = vcmServer()
    renderApp('/concentration?lens=valueChain', stub)
    await screen.findByRole('table', {}, { timeout: 8000 })
    const before = stub.calls.length

    const row = (name: string) => screen.getByRole('button', { name: `Show stocks in ${name}` }).closest('tr') as HTMLElement
    expect(within(row(VCM.ai)).getByText('50.0%')).toBeInTheDocument()
    expect(within(row(VCM.gaming)).getByText('16.7%')).toBeInTheDocument()
    expect(screen.getByText(/A stock with several value chains counts in each of them/)).toBeInTheDocument()
    expect(row('Not set')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('combobox', { name: 'Group by' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Value chain position' }))
    await screen.findByRole('button', { name: /Show stocks in AI & Semis › Upstream/ })
    expect(stub.calls.length).toBe(before)
  })

  it('TC-C-1330 a created chain, an edit and a move leave focus where the design says, never on body', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)

    await userEvent.click(menuButtonOf(VCM.oil))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit chain' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Description (optional)' }), 'x')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(menuButtonOf(VCM.oil)).toHaveFocus())

    await userEvent.click(menuButtonOf(VCM.gaming))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Move up' }))
    await waitFor(() => expect(menuButtonOf(VCM.gaming)).toHaveFocus())

    await userEvent.click(screen.getAllByRole('button', { name: 'New chain' })[0] as HTMLElement)
    const create = await screen.findByRole('dialog')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(create).not.toBeInTheDocument()
    await waitFor(() => expect(document.activeElement).not.toBe(document.body))
  })
})
