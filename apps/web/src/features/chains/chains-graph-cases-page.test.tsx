import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { chainIdFor } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS } from '@/test/stub-api'
import { apiOf, held, inChain, openChains, menuButtonOf, openRenameOf, patches, serverApi, slowReads, stockOf, TH, typeName, vcA, LISTS } from './cases-helpers'
import { canvas, chainNav, linkIn, pressedNow } from './graph-cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
const realMatchMedia = window.matchMedia
beforeEach(() => {
  vi.mocked(toast).mockClear()
})
afterEach(() => {
  vi.stubGlobal('matchMedia', realMatchMedia)
  vi.restoreAllMocks()
})

const submit = (dialog: HTMLElement) => userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
const posts = (stub: ReturnType<typeof serverApi>) => patches(stub)
const SERVER = () => serverApi(vcA())

/** A `matchMedia` whose width a case can change while the page is open. */
function widthControl(start: number) {
  const state = { w: start }
  const listeners = new Set<() => void>()
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query.includes('max-width: 767px') ? state.w < 768 : false
    },
    media: query,
    onchange: null,
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }))
  return (w: number) =>
    act(async () => {
      state.w = w
      listeners.forEach((l) => l())
    })
}

describe('the chain header and the page around the canvas', () => {
  it('TC-C-1129: the header holds the same pieces as a Lanes card and the links carry no view or chain', async () => {
    await openChains('/chains?view=graph&scope=L-core&market=US&chain=ai%20%26%20semis', apiOf(vcA()))
    await canvas('AI & Semis')
    expect(screen.getByRole('heading', { level: 2, name: 'AI & Semis' })).toBeInTheDocument()
    const stocks = within(screen.getByRole('region', { name: 'AI & Semis' })).getByRole('link', { name: /^Stocks/ })
    const href = new URL(stocks.getAttribute('href')!, 'http://x')
    expect(href.pathname).toBe('/lists/L-core')
    expect(Object.fromEntries(href.searchParams)).toEqual({ valueChain: chainIdFor('AI & Semis'), market: 'US' })
    expect(menuButtonOf('AI & Semis')).toHaveAttribute('data-chain-menu', chainIdFor('AI & Semis'))
    const conc = new URL(screen.getByRole('link', { name: /See concentration/ }).getAttribute('href')!, 'http://x')
    expect(conc.pathname).toBe('/concentration')
    expect(conc.searchParams.get('lens')).toBe('valueChain')
    for (const url of [href, conc]) {
      expect(url.searchParams.has('view')).toBe(false)
      expect(url.searchParams.has('chain')).toBe(false)
    }
  })

  it('TC-C-1129: no other spelling is named under the title', async () => {
    await openChains('/chains?view=graph', apiOf(vcA()))
    await canvas('AI & Semis')
    expect(screen.queryByText(/Also spelled/)).toBeNull()
  })

  it('TC-C-1129: a chain with a held stock without amounts names it in the left-out line', async () => {
    await openChains('/chains?view=graph&chain=oil%20%26%20gas', apiOf(vcA()))
    await canvas('Oil & Gas')
    expect(screen.getByText('1 held stock has no shares or cost and is left out of the value.')).toBeInTheDocument()
  })

  it('TC-C-1130: the toolbar, notes and advice are the v1.0 elements in the Graph view', async () => {
    const stub = apiOf(vcA(), DEFAULT_SETTINGS)
    await openChains('/chains?view=graph&market=US', stub)
    await canvas('AI & Semis')
    expect(screen.getByRole('combobox', { name: 'Scope' })).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Search stocks' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Filters/ })).toBeInTheDocument()
    expect(screen.getByText('3 stocks in view have no value chain.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Show them' })).toHaveAttribute('href', expect.stringMatching(/^\/stocks\?.*valueChain=/))
    expect(screen.getByRole('link', { name: 'Set rate on Concentration' })).toBeInTheDocument()
    expect(screen.getByText('These chains and costs are your own classifications, not advice.')).toBeInTheDocument()
    expect(screen.getAllByRole('status').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByRole('button', { name: 'Clear all' }).length).toBeGreaterThan(0)
  })
})

describe('edit from the graph header', () => {
  it('TC-C-1131: rename, case-only rename and merge keep the chain selected and put focus back', async () => {
    const stub = SERVER()
    const { router } = await openChains('/chains?view=graph&chain=oil%20%26%20gas', stub)
    await canvas('Oil & Gas')
    slowReads(stub, 120)
    let dialog = await openRenameOf('Oil & Gas')
    await typeName(dialog, 'Energy')
    await submit(dialog)
    await waitFor(() => expect(router.state.location.search).toBe(`?view=graph&chain=${chainIdFor('Oil & Gas')}`))
    await canvas('Energy')
    expect(screen.getByRole('heading', { level: 2, name: 'Energy' })).toBeInTheDocument()
    await waitFor(() => expect(menuButtonOf('Energy')).toHaveFocus())
    expect(menuButtonOf('Energy')).toHaveAttribute('data-chain-menu', chainIdFor('Oil & Gas'))

    // (b) case-only: the key is the same, so the address does not change
    dialog = await openRenameOf('Energy')
    await typeName(dialog, 'ENERGY')
    const before = router.state.location.search
    await submit(dialog)
    await waitFor(() => expect(posts(stub)).toHaveLength(2))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'ENERGY' })).toBeInTheDocument())
    expect(router.state.location.search).toBe(before)
    await waitFor(() => expect(menuButtonOf('ENERGY')).toHaveFocus())

    // (c) merge ENERGY into AI & Semis
    dialog = await openRenameOf('ENERGY')
    await typeName(dialog, 'AI & Semis')
    await submit(dialog)
    await userEvent.click(await within(dialog).findByRole('button', { name: /^Merge \d+ stocks$/ }))
    // The merged chain is the first one now: nothing is written for it, and the re-read (slow here) has landed (F-6).
    await waitFor(() => expect(router.state.location.search).toBe('?view=graph'))
    await canvas('AI & Semis')
    await waitFor(() => expect(screen.getByRole('heading', { level: 2 })).toHaveFocus())
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('AI & Semis')
    expect(within(chainNav()).getAllByRole('link')).toHaveLength(1)
    expect(within(chainNav()).getByRole('link')).toHaveTextContent('9 stocks')
  })

  it('TC-C-1131: a case-only rename of the first chain leaves the address alone and shows the new spelling', async () => {
    const stub = SERVER()
    const { router } = await openChains('/chains?view=graph', stub)
    await canvas('AI & Semis')
    slowReads(stub, 120)
    const dialog = await openRenameOf('AI & Semis')
    await typeName(dialog, 'ai & semis')
    await submit(dialog)
    await waitFor(() => expect(posts(stub)).toHaveLength(1))
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'ai & semis' })).toBeInTheDocument())
    await waitFor(() => expect(menuButtonOf('ai & semis')).toHaveFocus())
    expect(router.state.location.search).toBe('?view=graph')
    expect(screen.queryByText('Also spelled: ai & semis')).toBeNull()
  })

  it('TC-C-1131: a rename that leaves the first chain first writes no chain, and one that was picked by address drops it', async () => {
    const stub = SERVER()
    const { router } = await openChains('/chains?view=graph&chain=ai%20%26%20semis', stub)
    await canvas('AI & Semis')
    const dialog = await openRenameOf('AI & Semis')
    await typeName(dialog, 'AI and Semis')
    await submit(dialog)
    await canvas('AI and Semis')
    await waitFor(() => expect(router.state.location.search).toBe('?view=graph'))
    await waitFor(() => expect(menuButtonOf('AI and Semis')).toHaveFocus())
  })

  it('TC-C-1133: a merge that a filter on the old chain hides writes the target id and keeps the filter', async () => {
    const stub = SERVER()
    const aiId = chainIdFor('AI & Semis')
    const oilId = chainIdFor('Oil & Gas')
    const { router } = await openChains(`/chains?view=graph&chain=${encodeURIComponent(aiId)}&valueChain=${encodeURIComponent(aiId)}`, stub)
    await canvas('AI & Semis')
    const dialog = await openRenameOf('AI & Semis')
    await typeName(dialog, 'Oil & Gas')
    await submit(dialog)
    await userEvent.click(await within(dialog).findByRole('button', { name: /^Merge \d+ stocks$/ }))
    await waitFor(() => expect(posts(stub)).toHaveLength(1))
    // The stocks moved to Oil & Gas's id, so the filter on the old id matches nothing; the address still follows the merge.
    await waitFor(() => expect(router.state.location.search).toBe(`?view=graph&chain=${encodeURIComponent(oilId)}&valueChain=${encodeURIComponent(aiId)}`))
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Value chains' })).toHaveFocus())
    expect(screen.queryByRole('region', { name: /^Graph of / })).toBeNull()
    expect(document.activeElement).not.toBe(document.body)
  })

  it('TC-C-1132: the PATCH body has only name and no and no amount reaches a request, toast or dialog', async () => {
    const stub = SERVER()
    await openChains('/chains?view=graph&chain=oil%20%26%20gas', stub)
    await canvas('Oil & Gas')
    const dialog = await openRenameOf('Oil & Gas')
    await typeName(dialog, 'Energy')
    const before = stub.calls.length
    await submit(dialog)
    await waitFor(() => expect(posts(stub)).toHaveLength(1))
    expect(Object.keys(posts(stub)[0]!.body as object).sort()).toEqual(['name'])
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const after = stub.calls.slice(before).map((c) => `${c.method} ${c.path}`)
    expect(after.filter((c) => c.startsWith('PATCH'))).toEqual([`PATCH /chains/${chainIdFor('Oil & Gas')}`])
    expect(after.filter((c) => c.startsWith('GET'))).toEqual(expect.arrayContaining(['GET /stocks', 'GET /chains', 'GET /lists', 'GET /settings']))
    const seen = JSON.stringify([stub.calls.map((c) => c.body), vi.mocked(toast).mock.calls, vi.mocked(toast.success).mock.calls])
    expect(seen).not.toMatch(/1000|36\.5|averageCost|shares/)
    // a pick sends nothing
    const calls = stub.calls.length
    await userEvent.click(linkIn(/^AI & Semis/))
    await canvas('AI & Semis')
    expect(stub.calls.length).toBe(calls)
  })

  it('TC-C-1134: a 404 offers only Close, then the chain leaves the list and the first remaining chain is drawn', async () => {
    const stub = serverApi([...inChain('Banks', 'A', 1), ...inChain('Oil', 'O', 1)])
    const { router } = await openChains('/chains?view=graph&chain=banks', stub)
    await canvas('Banks')
    const dialog = await openRenameOf('Banks')
    await typeName(dialog, 'Lenders')
    stub.dropChain(chainIdFor('Banks'))
    await submit(dialog)
    expect(await within(dialog).findByText('This chain no longer exists.')).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Save' })).toBeNull()
    expect(screen.getAllByRole('region', { name: /^Graph of /, hidden: true }).length).toBe(1)
    await userEvent.click(within(dialog).getAllByRole('button', { name: 'Close' }).find((b) => b.textContent === 'Close')!)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(within(chainNav()).queryByRole('link', { name: /^Banks/ })).toBeNull())
    await canvas(/^Graph of /)
    expect(router.state.location.search).toContain('chain=')
    expect(screen.getByText(/The chosen chain is not in this view\./)).toBeInTheDocument()
  })

  it.each([
    ['500', () => new ApiError(500, { code: 'internal' })],
    ['network failure', () => new ApiError(0, { code: 'network_error' })],
  ])('TC-C-1134: a %s keeps the typed name and the buttons, and the canvas stays', async (_n, error) => {
    const stub = SERVER()
    await openChains('/chains?view=graph', stub)
    await canvas('AI & Semis')
    stub.on('PATCH /chains/:id', () => {
      throw error()
    })
    const dialog = await openRenameOf('AI & Semis')
    const input = await typeName(dialog, 'Chips')
    await submit(dialog)
    await waitFor(() => expect(posts(stub)).toHaveLength(1))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Save' })).toBeEnabled())
    expect(input).toHaveValue('Chips')
    expect(screen.getByRole('region', { name: 'Graph of AI & Semis', hidden: true })).toBeInTheDocument()
  })

  it('TC-C-1134: a 409 asks for the merge and the graph is not blanked', async () => {
    const stub = SERVER()
    await openChains('/chains?view=graph', stub)
    await canvas('AI & Semis')
    const dialog = await openRenameOf('AI & Semis')
    await typeName(dialog, 'Oil & Gas')
    await submit(dialog)
    expect(await within(dialog).findByRole('heading', { name: /^Merge into/ })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Graph of AI & Semis', hidden: true })).toBeInTheDocument()
  })
})

describe('fallbacks and states', () => {
  it('TC-C-1137: the phone state is announced once by a status note', async () => {
    widthControl(360)
    await openChains('/chains?view=graph', apiOf(vcA()))
    const notes = screen.getAllByText('The graph needs a wider screen. Showing lanes.')
    expect(notes).toHaveLength(1)
    expect(notes[0]!.closest('[role="status"]')).not.toBeNull()
    await pressedNow('Graph', 'true')
    expect(screen.getAllByRole('region', { name: /AI & Semis|Oil & Gas/ })).toHaveLength(2)
  })
})

describe('whole journeys', () => {
  it('TC-C-1143: the only network calls are the page reads and the edit, nothing leaves the API client', async () => {
    Object.defineProperty(navigator, 'sendBeacon', { value: () => false, configurable: true })
    const outside = [
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no fetch')),
      vi.spyOn(XMLHttpRequest.prototype, 'open'),
      vi.spyOn(navigator, 'sendBeacon'),
    ]
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warns = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const stub = SERVER()
    await openChains('/chains?view=graph', stub)
    await canvas('AI & Semis')
    await userEvent.click(linkIn(/^Oil & Gas/))
    await canvas('Oil & Gas')
    await userEvent.click(screen.getByRole('button', { name: 'Fit to view' }))
    await userEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search stocks' }), 'pt')
    await canvas('Oil & Gas')
    await userEvent.clear(screen.getByRole('searchbox', { name: 'Search stocks' }))
    await userEvent.click(screen.getByRole('button', { name: 'Lanes' }))
    await userEvent.click(screen.getByRole('button', { name: 'Graph' }))
    await canvas('Oil & Gas')
    const dialog = await openRenameOf('Oil & Gas')
    await typeName(dialog, 'Energy')
    await submit(dialog)
    await waitFor(() => expect(posts(stub)).toHaveLength(1))
    await canvas('Energy')
    for (const spy of outside) expect(spy).not.toHaveBeenCalled()
    expect(new Set(stub.calls.map((c) => `${c.method} ${c.path}`))).toEqual(new Set(['GET /me', 'GET /stocks', 'GET /chains', 'GET /lists', 'GET /settings', 'GET /relations', 'GET /portfolios', `PATCH /chains/${chainIdFor('Oil & Gas')}`]))
    expect(stub.callsTo('GET /stocks').length).toBeLessThanOrEqual(3)
    expect(errors).not.toHaveBeenCalled()
    expect(warns).not.toHaveBeenCalled()
  })

  it('TC-C-1144: shares, average cost and the rate never reach the page, only the value at cost', async () => {
    const stocks = [
      stockOf('S1', { ...TH, valueChain: 'Secret', chainPosition: 'Upstream', holding: held('7777.1234', '1234.5678', 'THB') }),
      stockOf('S2', { valueChain: 'Secret', chainPosition: 'Midstream', holding: held('3', '5', 'USD') }),
    ]
    await openChains('/chains?view=graph', apiOf(stocks, { ...DEFAULT_SETTINGS, usdThbRate: '36.123456' }))
    const region = await canvas('Secret')
    const dump = (el: Element) => [el.textContent, ...Array.from(el.querySelectorAll('*')).flatMap((e) => [...e.getAttributeNames()].map((n) => e.getAttribute(n)))].join(' ')
    const all = dump(document.body)
    for (const s of ['7777.1234', '1234.5678', '36.123456', '7,777']) expect(all).not.toContain(s)
    expect(region.textContent).toMatch(/฿9,\d{3},\d{3}\.\d\d/)
    for (const t of Array.from(region.querySelectorAll('.react-flow__node [title]'))) expect(t.getAttribute('title')).toMatch(/Inc\.$/)
  })

  it('TC-C-1145: the Lanes view is the v1.0 body plus the switch', async () => {
    const { container } = await openChains('/chains', apiOf(vcA()))
    const switchWrapper = screen.getByRole('group', { name: 'View' }).parentElement!
    switchWrapper.remove()
    expect(container.querySelector('nav[aria-label="Chains"], .react-flow')).toBeNull()
    expect(screen.getAllByRole('region', { name: /AI & Semis|Oil & Gas/ })).toHaveLength(2)
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent).slice(0, 4)).toEqual(['Upstream', 'Midstream', 'Downstream', 'Integrated (spans every stage)'])
    expect(container.querySelectorAll('section ul a[href^="/stocks/s-"]').length).toBeGreaterThan(8)
  })

  it('TC-C-1146: redraws in jsdom stay under 300 ms and send no request (soft bound, median of five logged)', async () => {
    const stocks = Array.from({ length: 200 }, (_, i) =>
      stockOf(`C${String(i).padStart(3, '0')}`, {
        ...TH,
        valueChain: `Chain ${String(Math.floor(i / 10) + 1).padStart(2, '0')}`,
        chainPosition: ['Upstream', 'Midstream', 'Downstream'][i % 3]!,
        listIds: i < 50 ? ['L-core'] : [],
        holding: i % 2 === 0 ? held('10', `${i + 1}.50`, 'THB') : null,
      }),
    )
    const { router, stub } = await openChains('/chains?view=graph', apiOf(stocks, undefined, LISTS))
    await canvas('Chain 01')
    const before = stub.calls.length
    const time = async (act2: () => Promise<void>, expectTitle: string) => {
      const t0 = performance.now()
      await act2()
      await canvas(expectTitle)
      return performance.now() - t0
    }
    const picks: number[] = []
    for (const n of ['05', '11', '02', '19', '07']) picks.push(await time(() => userEvent.click(linkIn(new RegExp(`^Chain ${n}`))), `Chain ${n}`))
    picks.sort((a, b) => a - b)
    console.log(`TC-C-1146 pick another chain: median ${picks[2]!.toFixed(0)} ms, max ${picks[4]!.toFixed(0)} ms (jsdom)`)
    expect(picks[2]).toBeLessThan(300)
    expect(router.state.location.search).toBe(`?view=graph&chain=${chainIdFor('Chain 07')}`)
    expect(stub.calls.length).toBe(before)
  })
})
