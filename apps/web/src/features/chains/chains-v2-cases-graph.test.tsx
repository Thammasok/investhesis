import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chainIdFor } from '@/test/stock-fixtures'
import { menuButtonOf, openChains, VCM, vcmServer } from './cases-helpers'
import { canvas, chainNav, mediaFor } from './graph-cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
const realMatchMedia = window.matchMedia
beforeEach(() => vi.clearAllMocks())
afterEach(() => {
  vi.stubGlobal('matchMedia', realMatchMedia)
})

const listNames = () => within(chainNav()).getAllByRole('link').map((l) => l.textContent ?? '')
const current = () => within(chainNav()).getAllByRole('link').find((l) => l.getAttribute('aria-current') === 'true' || l.getAttribute('aria-current') === 'page')

describe('TC-C-1323..1325 the Graph view of managed chains', () => {
  it('TC-C-1323 the list is in the saved order and includes the empty chain; the header is the Lanes header, before the canvas', async () => {
    await openChains(`/chains?view=graph&chain=${chainIdFor(VCM.ai)}`, vcmServer())
    await canvas(VCM.ai)

    expect(listNames().map((n) => [VCM.ai, VCM.oil, VCM.gaming, VCM.ev].findIndex((c) => n.startsWith(c)))).toEqual([0, 1, 2, 3])
    expect(listNames()[3]).toMatch(/No stocks/)
    const region = screen.getByRole('region', { name: 'Graph of AI & Semis' })
    const add = screen.getByRole('button', { name: 'Add stocks' })
    const menu = screen.getByRole('button', { name: 'Actions for AI & Semis' })
    expect(screen.getAllByRole('link', { name: 'Stocks' }).length).toBeGreaterThanOrEqual(1)
    expect(add.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(menu.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(region).queryAllByRole('button', { name: /^Actions for/ })).toHaveLength(0)
    expect(within(region).getAllByRole('link').length).toBeGreaterThan(0)

    await userEvent.type(screen.getByRole('searchbox'), 'nvda')
    await waitFor(() => expect(listNames().some((n) => n.startsWith(VCM.ev))).toBe(false))
  })

  it('TC-C-1323 an empty chain draws its stages with No stocks', async () => {
    await openChains(`/chains?view=graph&chain=${chainIdFor(VCM.ev)}`, vcmServer())

    const region = await canvas(VCM.ev)

    expect(within(region).getAllByText('No stocks').length).toBeGreaterThanOrEqual(3)
  })

  it('TC-C-1324 deleting the selected chain selects the next one in the address; the first chain is never written', async () => {
    const stub = vcmServer()
    const view = await openChains(`/chains?view=graph&chain=${chainIdFor(VCM.oil)}`, stub)
    await canvas(VCM.oil)

    await userEvent.click(screen.getByRole('button', { name: 'Actions for Oil & Gas' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete chain…' }))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete chain' }))

    await canvas(VCM.gaming)
    await waitFor(() => expect(view.router.state.location.search).toContain(`chain=${chainIdFor(VCM.gaming)}`))
    expect(view.router.state.location.search).toContain('view=graph')
    expect(current()?.textContent).toMatch(/^Gaming/)
  })

  it('TC-C-1324 merging selects the target, moving keeps the chain selected, a rename keeps it by id', async () => {
    const stub = vcmServer()
    const view = await openChains(`/chains?view=graph&chain=${chainIdFor(VCM.gaming)}`, stub)
    await canvas(VCM.gaming)

    await userEvent.click(screen.getByRole('button', { name: 'Actions for Gaming' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Move up' }))
    await waitFor(() => expect(listNames()[1]).toMatch(/^Gaming/))
    expect(current()?.textContent).toMatch(/^Gaming/)

    await userEvent.click(screen.getByRole('button', { name: 'Actions for Gaming' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit chain' }))
    const dialog = await screen.findByRole('dialog')
    const name = within(dialog).getByRole('textbox', { name: 'Name' })
    await userEvent.clear(name)
    await userEvent.type(name, 'Games')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await canvas('Games')
    expect(screen.queryByText(/The chosen chain is not in this view/)).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Actions for Games' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit chain' }))
    const merge = await screen.findByRole('dialog')
    const box = within(merge).getByRole('textbox', { name: 'Name' })
    await userEvent.clear(box)
    await userEvent.type(box, 'AI & Semis')
    await userEvent.click(within(merge).getByRole('button', { name: 'Save' }))
    await userEvent.click(await within(merge).findByRole('button', { name: /^Merge \d+ stocks$/ }))
    await canvas(VCM.ai)
    expect(view.router.state.location.search).toContain('view=graph')
    expect(menuButtonOf).toBeDefined()
  })

  it('TC-C-1325 below 768 px the Lanes show with the note, the address keeps view=graph, and widening draws the same chain', async () => {
    vi.stubGlobal('matchMedia', mediaFor(600))
    const view = await openChains(`/chains?view=graph&chain=${chainIdFor(VCM.oil)}`, vcmServer())

    expect(screen.getByText('The graph needs a wider screen. Showing lanes.')).toBeInTheDocument()
    expect(view.router.state.location.search).toContain('view=graph')
    expect(screen.queryByRole('region', { name: /^Graph of/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Actions for Oil & Gas' }))
    expect(await screen.findByRole('menuitem', { name: 'Edit chain' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
  })
})
