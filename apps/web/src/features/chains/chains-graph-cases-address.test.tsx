import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FakeAuthClient } from '@/test/fake-auth-client'
import { createRoutes } from '@/routers/router'
import { chainIdFor } from '@/test/stock-fixtures'
import { apiOf, openChains, vcA } from './cases-helpers'
import { canvas, chainNav, linkIn, pressed, pressedNow, stockOf } from './graph-cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

afterEach(() => vi.restoreAllMocks())

const NOT_IN_VIEW = /The chosen chain is not in this view/
const unknownView = () => screen.queryAllByText(/^Unknown view /)

async function filterMarket(option: RegExp) {
  await userEvent.click(screen.getByRole('button', { name: /^Filters/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Filters' })
  const trigger = within(dialog).getByRole('button', { name: /^Market/ })
  if (trigger.getAttribute('aria-expanded') === 'false') await userEvent.click(trigger)
  await userEvent.click(within(dialog).getByRole('checkbox', { name: option }))
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Filters' })).toBeNull())
}

describe('TC-C-1100..1107 address, switch and history', () => {
  it('TC-C-1100: the View group has two items, one tab stop, arrows move, a press writes only view', async () => {
    const { router } = await openChains('/chains', apiOf(vcA()))
    const group = screen.getByRole('group', { name: 'View' })
    const items = within(group).getAllByRole('button')
    expect(items.map((b) => b.textContent)).toEqual(['Lanes', 'Graph'])
    for (const item of items) expect(item.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(pressed('Lanes')).toBe('true')
    expect(screen.getByRole('region', { name: 'AI & Semis' })).toBeInTheDocument()
    // one Tab stop: the roving item is tabbable, the other is not
    expect([group, ...items].filter((b) => b.tabIndex === 0)).toHaveLength(1)
    act(() => items[0]!.focus())
    await userEvent.keyboard('{ArrowRight}')
    expect(items[1]).toHaveFocus()
    await userEvent.click(items[1]!)
    await waitFor(() => expect(router.state.location.search).toBe('?view=graph'))
    await canvas('AI & Semis')
    expect(screen.getByRole('button', { name: 'Graph' })).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: 'Lanes' }))
    await waitFor(() => expect(router.state.location.search).toBe(''))
  })

  it.each([
    ['(1) none', '/chains', 'lanes', 0],
    ['(2) graph', '/chains?view=graph', 'graph', 0],
    ['(3) GRAPH', '/chains?view=GRAPH', 'lanes', 1],
    ['(4) trailing space', '/chains?view=graph%20', 'lanes', 1],
    ['(5) tree', '/chains?view=tree', 'lanes', 1],
    ['(6) empty', '/chains?view=', 'lanes', 1],
    ['(10) NUL', '/chains?view=%00', 'lanes', 1],
  ] as const)('TC-C-1101: view address %s', async (_name, path, mode, notes) => {
    const { router } = await openChains(path, apiOf(vcA()))
    await pressedNow(mode === 'graph' ? 'Graph' : 'Lanes', 'true')
    expect(unknownView()).toHaveLength(notes)
    expect(router.state.location.search + router.state.location.pathname).toBe(new URL(path, 'http://x').search + '/chains')
    // a note shows the value as text, never as markup
    expect(document.querySelector('[role="status"] img, [role="status"] script')).toBeNull()
  })

  it.each([
    ['(1) absent', '', 'AI & Semis', false],
    ['(2) first', '&chain=ai%20%26%20semis', 'AI & Semis', false],
    ['(3) second', '&chain=oil%20%26%20gas', 'Oil & Gas', false],
    ['(8) gone', '&chain=gone', 'AI & Semis', true],
    ['(9) repeated', '&chain=oil%20%26%20gas&chain=ev', 'Oil & Gas', false],
    ['(10) inner spaces', '&chain=ai%20%26%20%20semis', 'AI & Semis', true],
  ] as const)('TC-C-1102: chain address %s', async (_name, query, title, note) => {
    const { router } = await openChains(`/chains?view=graph${query}`, apiOf(vcA()))
    await canvas(title)
    if (note) expect(screen.getByText(`The chosen chain is not in this view. Showing ${title}.`)).toBeInTheDocument()
    else expect(screen.queryByText(NOT_IN_VIEW)).toBeNull()
    expect(router.state.location.search).toBe(`?view=graph${query}`)
  })

  it('TC-C-1103: the not-in-view note ends when a chain is picked', async () => {
    const { router, unmount } = await openChains('/chains?view=graph&chain=gone', apiOf(vcA()))
    await canvas('AI & Semis')
    expect(screen.getByText(/The chosen chain is not in this view\. Showing AI & Semis\./)).toBeInTheDocument()
    expect(router.state.location.search).toBe('?view=graph&chain=gone')
    await userEvent.click(linkIn(/^Oil & Gas/))
    await canvas('Oil & Gas')
    expect(router.state.location.search).toBe(`?view=graph&chain=${chainIdFor('Oil & Gas')}`)
    expect(screen.queryByText(NOT_IN_VIEW)).toBeNull()
    await userEvent.click(linkIn(/^AI & Semis/))
    await canvas('AI & Semis')
    expect(router.state.location.search).toBe('?view=graph')
    unmount()

    const second = await openChains('/chains?view=graph&chain=gone', apiOf(vcA()))
    await canvas('AI & Semis')
    await userEvent.click(linkIn(/^AI & Semis/))
    await waitFor(() => expect(second.router.state.location.search).toBe('?view=graph'))
    await waitFor(() => expect(screen.queryByText(NOT_IN_VIEW)).toBeNull())
  })

  it('TC-C-1104: scope, search and filters keep the chain while it is in view and send no request', async () => {
    const { router, stub } = await openChains('/chains?view=graph&chain=oil%20%26%20gas', apiOf(vcA()))
    await canvas('Oil & Gas')
    const before = stub.calls.length
    const query = () => Object.fromEntries(new URLSearchParams(router.state.location.search))

    await filterMarket(/^TH, /)
    await waitFor(() => expect(query()).toMatchObject({ view: 'graph', chain: 'oil & gas', market: 'TH' }))
    await canvas('Oil & Gas')
    expect(linkIn(/^Oil & Gas/)).toHaveAttribute('aria-current', 'true')
    expect(screen.queryByText(NOT_IN_VIEW)).toBeNull()

    await userEvent.click(screen.getAllByRole('button', { name: 'Clear all' })[0] as HTMLElement)
    await waitFor(() => expect(query()).toMatchObject({ view: 'graph', chain: 'oil & gas' }))

    // search "nvda": Oil & Gas leaves the view, the first remaining chain is drawn with the note
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search stocks' }), 'nvda')
    await canvas('AI & Semis')
    expect(await screen.findByText(/The chosen chain is not in this view\. Showing AI & Semis\./)).toBeInTheDocument()
    expect(query().chain).toBe('oil & gas')
    await userEvent.clear(screen.getByRole('searchbox', { name: 'Search stocks' }))
    await canvas('Oil & Gas')
    expect(screen.queryByText(NOT_IN_VIEW)).toBeNull()
    expect(stub.calls.length).toBe(before)
  })

  it('TC-C-1105: Lanes ignores chain and keeps it, Graph shows it again', async () => {
    const { router } = await openChains('/chains?chain=oil%20%26%20gas', apiOf(vcA()))
    expect(screen.getByRole('region', { name: 'AI & Semis' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Graph' }))
    await canvas('Oil & Gas')
    await userEvent.click(screen.getByRole('button', { name: 'Lanes' }))
    await waitFor(() => expect(router.state.location.search).toBe('?chain=oil%20%26%20gas'))
    await userEvent.click(screen.getByRole('button', { name: 'Graph' }))
    await canvas('Oil & Gas')
  })

  it('TC-C-1106: picks and switches replace the entry, so Back leaves the page', async () => {
    const api = apiOf(vcA())
    const router = createMemoryRouter(createRoutes(FakeAuthClient.signedIn(), { apiClient: api.client() }), { initialEntries: ['/stocks', '/chains'], initialIndex: 1 })
    render(<RouterProvider router={router} />)
    await screen.findByRole('heading', { level: 1, name: 'Value chains' }, { timeout: 8000 })
    const length = window.history.length
    await userEvent.click(screen.getByRole('button', { name: 'Graph' }))
    await canvas('AI & Semis')
    await userEvent.click(linkIn(/^Oil & Gas/))
    await canvas('Oil & Gas')
    await userEvent.click(linkIn(/^AI & Semis/))
    await canvas('AI & Semis')
    await userEvent.click(screen.getByRole('button', { name: 'Lanes' }))
    await waitFor(() => expect(router.state.location.search).toBe(''))
    await userEvent.click(screen.getByRole('button', { name: 'Graph' }))
    await waitFor(() => expect(router.state.location.search).toBe('?view=graph'))
    expect(router.state.historyAction).toBe('REPLACE')
    expect(window.history.length).toBe(length)
    await act(() => router.navigate(-1))
    expect(router.state.location.pathname).toBe('/stocks')
    await act(() => router.navigate(1))
    expect(router.state.location.pathname + router.state.location.search).toBe('/chains?view=graph')
  })

  it('TC-C-1107: awkward chain names survive the address round trip (the address holds the chain id)', async () => {
    const names = ['น้ำมัน', 'A&B/C?d=e#f%20+g', '😀'.repeat(60), '<img src=x onerror=alert(1)>']
    const nfd = 'น้ำมัน'.normalize('NFKD')
    const stocks = [
      ...[...names, nfd].map((n, i) => stockOf(`Z${i}`, { valueChain: n, valueChainPosition: 'Upstream', createdAt: new Date(2026, 0, 1, 0, 0, 100 - i).toISOString() })),
    ]
    const { router, unmount } = await openChains('/chains?view=graph', apiOf(stocks))
    expect(within(chainNav()).getAllByRole('link')).toHaveLength(5)
    const awkward = names[1]!
    await userEvent.click(within(chainNav()).getAllByRole('link').find((l) => l.textContent?.startsWith('A&B'))!)
    await waitFor(() => expect(router.state.location.search).toContain('chain='))
    const search = router.state.location.search
    expect(search).toContain(chainIdFor(awkward))
    expect([...new URLSearchParams(search).keys()]).toEqual(['view', 'chain'])
    expect(new URLSearchParams(search).get('chain')).toBe(chainIdFor(awkward))
    unmount()
    await openChains(`/chains${search}`, apiOf(stocks))
    await canvas(awkward)
    expect(screen.queryByText(NOT_IN_VIEW)).toBeNull()
  })
})
