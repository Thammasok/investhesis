import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { chainIdFor } from '@/test/stock-fixtures'
import { emptyApi } from '@/test/stub-api'
import { apiOf, inChain, menuButtonOf, openChains, openRenameOf, serverApi, slowReads, stockOf, typeName, vcA } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const realMatchMedia = window.matchMedia
afterEach(() => vi.stubGlobal('matchMedia', realMatchMedia))

const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed')
/** The address changes before the page is rendered, so wait for the switch. */
const pressedNow = (name: string, value: 'true' | 'false') => waitFor(() => expect(pressed(name)).toBe(value))
const canvas = (title: string) => screen.findByRole('region', { name: `Graph of ${title}` })
const chainNav = () => screen.getByRole('navigation', { name: 'Chains' })
const linkIn = (name: RegExp) => within(chainNav()).getByRole('link', { name })

describe('graph view on /chains', () => {
  it('TC-U-1131: the switch moves between Lanes and Graph without a request', async () => {
    const { router, stub } = await openChains('/chains?scope=held', apiOf(vcA()))
    const before = stub.calls.length
    expect(pressed('Lanes')).toBe('true')
    expect(screen.getByRole('group', { name: 'View' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Graph' }))
    await waitFor(() => expect(router.state.location.search).toBe('?scope=held&view=graph'))
    await pressedNow('Graph', 'true')
    await pressedNow('Lanes', 'false')
    await canvas('AI & Semis')
    expect(router.state.historyAction).toBe('REPLACE')

    await userEvent.click(screen.getByRole('button', { name: 'Lanes' }))
    await waitFor(() => expect(router.state.location.search).toBe('?scope=held'))
    await pressedNow('Lanes', 'true')
    await pressedNow('Graph', 'false')
    await waitFor(() => expect(screen.queryByRole('navigation', { name: 'Chains' })).toBeNull())
    expect(stub.calls.length).toBe(before)
  })

  it('TC-U-1132: pressing the selected item keeps the view', async () => {
    const { router } = await openChains('/chains?view=graph', apiOf(vcA()))
    await canvas('AI & Semis')
    await userEvent.click(screen.getByRole('button', { name: 'Graph' }))
    expect(router.state.location.search).toBe('?view=graph')
    expect(pressed('Graph')).toBe('true')
  })

  it('TC-U-1133: the chain list marks and switches the current chain', async () => {
    const { router, stub } = await openChains('/chains?view=graph', apiOf(vcA()))
    await canvas('AI & Semis')
    expect(linkIn(/^AI & Semis/)).toHaveAttribute('aria-current', 'true')
    expect(linkIn(/^Oil & Gas/)).not.toHaveAttribute('aria-current')
    expect(linkIn(/^AI & Semis/)).toHaveTextContent('6 stocks · 4 held')
    expect(linkIn(/^Oil & Gas/)).toHaveTextContent('3 stocks · 2 held')
    const before = stub.calls.length

    await userEvent.click(linkIn(/^Oil & Gas/))
    await canvas('Oil & Gas')
    expect(router.state.location.search).toBe(`?view=graph&chain=${chainIdFor('Oil & Gas')}`)
    expect(router.state.historyAction).toBe('REPLACE')
    expect(linkIn(/^Oil & Gas/)).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('heading', { level: 2, name: 'Oil & Gas' })).toBeInTheDocument()
    // The investor's click stays where it was.
    expect(linkIn(/^Oil & Gas/)).toHaveFocus()
    expect(stub.calls.length).toBe(before)

    // The first chain is the default, so picking it leaves `chain` out.
    await userEvent.click(linkIn(/^AI & Semis/))
    await canvas('AI & Semis')
    expect(router.state.location.search).toBe('?view=graph')
  })

  it('TC-U-1134: a chain not in view falls back with a note and leaves the address alone', async () => {
    const { router } = await openChains('/chains?view=graph&chain=ev', apiOf(vcA()))
    await canvas('AI & Semis')
    expect(screen.getByText('The chosen chain is not in this view. Showing AI & Semis.')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?view=graph&chain=ev')
    // Picking a chain ends the note.
    await userEvent.click(linkIn(/^Oil & Gas/))
    await canvas('Oil & Gas')
    expect(screen.queryByText(/The chosen chain is not in this view/)).toBeNull()
  })

  it('TC-U-1135: a bad view shows the lanes with a note', async () => {
    const { router } = await openChains('/chains?view=tree', apiOf(vcA()))
    expect(screen.getByText('Unknown view "tree", showing lanes.')).toBeInTheDocument()
    expect(pressed('Lanes')).toBe('true')
    expect(screen.queryByRole('navigation', { name: 'Chains' })).toBeNull()
    expect(screen.getByRole('region', { name: 'AI & Semis' })).toBeInTheDocument()
    expect(router.state.location.search).toBe('?view=tree')
  })

  it('TC-U-1136: a filter keeps the selected chain while it stays in view', async () => {
    const { router, stub } = await openChains('/chains?view=graph&chain=oil%20%26%20gas', apiOf(vcA()))
    await canvas('Oil & Gas')
    const before = stub.calls.length
    await userEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Filters' })
    const section = within(dialog).getByRole('button', { name: /^Market/ })
    if (section.getAttribute('aria-expanded') === 'false') await userEvent.click(section)
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /^TH/ }))
    await userEvent.keyboard('{Escape}')
    // The filter write is URLSearchParams-encoded (a space is `+`), so compare what the address means.
    await waitFor(() => expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({ view: 'graph', chain: 'oil & gas', market: 'TH' }))
    await canvas('Oil & Gas')
    expect(linkIn(/^Oil & Gas/)).toHaveAttribute('aria-current', 'true')
    expect(stub.calls.length).toBe(before)
  })

  it('TC-U-1140: editing from the graph header keeps the chain selected and focuses its menu', async () => {
    const stub = serverApi([...inChain('AI semis', 'A', 3), ...inChain('Oil & Gas', 'O', 2)])
    const { router } = await openChains('/chains?view=graph&chain=ai%20semis', stub)
    await canvas('AI semis')
    slowReads(stub, 120)
    const dialog = await openRenameOf('AI semis')
    await typeName(dialog, 'AI & Semis')
    // No flash of the not-in-view note on the way (F-8): watch every change of the page from the click on.
    let flashed = false
    const watch = new MutationObserver(() => {
      if (screen.queryByText(/The chosen chain is not in this view/)) flashed = true
    })
    watch.observe(document.body, { childList: true, subtree: true, characterData: true })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await canvas('AI & Semis')
    // The renamed chain is still the first, so nothing is written for it (F-3, owner decision 2).
    await waitFor(() => expect(menuButtonOf('AI & Semis')).toHaveFocus())
    expect(router.state.location.search).toBe('?view=graph')
    expect(screen.getByRole('heading', { level: 2, name: 'AI & Semis' })).toBeInTheDocument()
    expect(menuButtonOf('AI & Semis')).toHaveAttribute('data-chain-menu', chainIdFor('AI semis'))
    watch.disconnect()
    expect(flashed).toBe(false)
    expect(screen.queryByText(/The chosen chain is not in this view/)).toBeNull()
  })

  it('TC-U-1141: a merge selects the merged chain and focuses its heading, with a slow re-read', async () => {
    const stub = serverApi([...inChain('Semis', 'S', 2), ...inChain('AI & Semis', 'A', 3)])
    const { router } = await openChains('/chains?view=graph&chain=semis', stub)
    await canvas('Semis')
    slowReads(stub, 120)
    const dialog = await openRenameOf('Semis')
    await typeName(dialog, 'AI & Semis')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Merge 5 stocks' }))
    // The re-read must land (F-6): the list holds one chain with five stocks, not the two of before the merge.
    await waitFor(() => expect(within(chainNav()).getAllByRole('link')).toHaveLength(1))
    await canvas('AI & Semis')
    expect(within(chainNav()).getByRole('link')).toHaveTextContent('5 stocks')
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'AI & Semis' })).toHaveFocus())
    // The merged chain is now the first one, so the address names no chain.
    await waitFor(() => expect(router.state.location.search).toBe('?view=graph'))
  })

  it('TC-U-1142: empty states keep the switch', async () => {
    const { unmount } = await openChains('/chains?view=graph', emptyApi())
    expect(screen.getByRole('group', { name: 'View' })).toBeInTheDocument()
    expect(pressed('Graph')).toBe('true')
    expect(screen.getByRole('heading', { level: 2, name: 'No value chains yet' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Chains' })).toBeNull()
    unmount()

    await openChains('/chains?view=graph', apiOf([stockOf('AAPL'), stockOf('KO')]))
    expect(screen.getByRole('group', { name: 'View' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'No value chains yet' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Chains' })).toBeNull()
    expect(screen.queryByRole('region', { name: /^Graph of/ })).toBeNull()
  })
})
