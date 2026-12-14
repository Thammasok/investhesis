import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Relation } from '@investhesis/domain'
import { i18n } from '@/i18n/i18n'
import { makeStock } from '@/test/stock-fixtures'
import { apiOf, entryLink, openChains, stockOf } from './cases-helpers'
import { chainGraphSearch, readChainsView } from './chains-model'
import { ChainRelationsList } from './graph/chain-relations-list'
import { buildChainGraph } from './graph/chain-graph-model'
import { canvas, chainOf, mediaFor } from './graph-cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
afterEach(() => vi.restoreAllMocks())

const STAMP = '2026-12-04T00:00:00.000Z'
const rel = (id: string, from: string, to: string, extra: Partial<Relation> = {}): Relation => ({ id, kind: 'supplies', fromId: `s-${from}`, toId: `s-${to}`, role: null, criticality: null, segment: null, note: null, createdAt: STAMP, updatedAt: STAMP, ...extra })
const p = (q: string) => new URLSearchParams(q)

function dataset(extra: Relation[] = [], outside: Record<string, number> = { 's-NVDA': 9 }) {
  const stocks = [
    ...chainOf('AI & Semis', [['MU', 'Upstream'], ['NVDA', 'Midstream'], ['MSFT', 'Downstream'], ['XOM', 'Downstream']]),
    stockOf('TSM'),
    stockOf('AMD'),
  ]
  const api = apiOf(stocks)
  api.on('GET /relations', {
    relations: [rel('r1', 'MU', 'NVDA', { criticality: 'high', role: 'HBM' }), rel('r2', 'NVDA', 'MSFT', { criticality: 'very_high' }), rel('r3', 'TSM', 'NVDA'), rel('r4', 'AMD', 'NVDA', { kind: 'competes' }), ...extra],
    outsideCounts: outside,
  })
  return api
}
const search = (router: { state: { location: { search: string } } }) => router.state.location.search

describe('relations on the chains page', () => {
  it('TC-C-1537 rel=1 is read and written with replace; other values are a note and off; rel survives other changes', async () => {
    expect(readChainsView(p('view=graph&rel=1'), []).rel).toBe(true)
    for (const bad of ['rel=yes', 'rel=0', 'rel=1&rel=1', 'rel=']) {
      const v = readChainsView(p(`view=graph&${bad}`), [])
      expect([bad, v.rel, v.notes.length]).toEqual([bad, false, 1])
    }
    expect(chainGraphSearch(p('scope=held&view=graph&chain=x&rel=1'), { chain: null })).toBe('scope=held&view=graph&rel=1')
    expect(chainGraphSearch(p('view=graph&q=nv'), { rel: true })).toBe('view=graph&q=nv&rel=1')
    expect(chainGraphSearch(p('view=graph&rel=1&q=nv'), { rel: false })).toBe('view=graph&q=nv')
    expect(chainGraphSearch(p('view=graph&rel=1'), { view: 'graph' })).toBe('view=graph&rel=1')
    const { router } = await openChains('/chains?view=graph', dataset())
    await canvas('AI & Semis')
    const toggle = () => screen.getByRole('switch', { name: 'Show relations' })
    await userEvent.click(toggle())
    await waitFor(() => expect(search(router)).toBe('?view=graph&rel=1'))
    expect(router.state.historyAction).toBe('REPLACE')
    await userEvent.type(screen.getByRole('searchbox'), 'NV')
    // rel=1 is there already; wait for the search to reach the address, then check rel=1 was kept.
    await waitFor(() => expect(search(router)).toContain('q=NV'))
    expect(search(router)).toContain('rel=1')
  })

  it('TC-C-1538 the note and the legend say what is drawn and what leads out', async () => {
    const stocks = new Map(['MU', 'NVDA'].map((t) => [`s-${t}`, makeStock({ ticker: t })]))
    const show = (drawn: Relation[], leave: number) => {
      const view = render(
        <MemoryRouter>
          <ChainRelationsList drawn={drawn} leaveChain={leave} stocksById={stocks as never} />
        </MemoryRouter>,
      )
      const note = screen.getByRole('status').textContent
      const legend = screen.queryByText(/Arrow: supplies/) !== null
      view.unmount()
      return [note, legend]
    }
    const one = [rel('a', 'MU', 'NVDA')]
    const two = [...one, rel('b', 'NVDA', 'MU')]
    expect(show(two, 11)).toEqual(['2 relations shown · 11 lead outside this chain.', true])
    expect(show(one, 1)).toEqual(['1 relation shown · 1 leads outside this chain.', true])
    expect(show(one, 0)).toEqual(['1 relation shown.', true])
    expect(show([], 9)).toEqual(['No relations between the stocks of this chain. 9 lead outside it.', false])
    expect(show([], 1)).toEqual(['No relations between the stocks of this chain. 1 leads outside it.', false])
    expect(show([], 0)).toEqual(['No relations between the stocks of this chain.', false])
  })

  it('TC-C-1539 the text list gives every arrow, links the stocks, and is closed by default', async () => {
    await openChains('/chains?view=graph&rel=1', dataset())
    await canvas('AI & Semis')
    const trigger = await screen.findByRole('button', { name: /Relations in this chain \(2\)/ })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveAttribute('aria-controls')
    await userEvent.click(trigger)
    const items = (await screen.findAllByRole('listitem')).filter((li) => / supplies | competes with /.test(li.textContent ?? ''))
    expect(items.map((li) => li.textContent)).toEqual(['MU supplies NVDA · HBM · High', 'NVDA supplies MSFT · Very high'])
    expect(within(items[1] as HTMLElement).getByRole('link', { name: 'MSFT' })).toHaveAttribute('href', '/stocks/s-MSFT')
  })

  it('TC-C-1540 arrow style follows criticality and kind, competes has no arrowhead, edges are not focusable', () => {
    const stocksById = new Map(['A', 'B'].map((t) => [`s-${t}`, makeStock({ ticker: t })]))
    const chain = { id: 'c', key: 'c', title: 'C', description: null, order: 0, count: 2, held: 0, value: '0.00', leftOut: { noAmount: 0, needsRate: 0 }, areas: [{ position: 'Upstream' as const, stocks: [{ id: 's-A', held: false, value: null }], count: 1, held: 0, value: '0.00', valueShare: null }, { position: 'Midstream' as const, stocks: [{ id: 's-B', held: false, value: null }], count: 1, held: 0, value: '0.00', valueShare: null }, { position: 'Downstream' as const, stocks: [], count: 0, held: 0, value: '0.00', valueShare: null }] }
    const kinds = ['very_high', 'high', 'medium', 'low', null] as const
    const edges = buildChainGraph({ chain, stocksById, relations: [...kinds.map((c, i) => rel(`s${i}`, 'A', 'B', { criticality: c })), rel('c1', 'A', 'B', { kind: 'competes' })] }).edges
    expect(edges.map((e) => e.className)).toEqual(['rel-supplies rel-strong', 'rel-supplies rel-strong', 'rel-supplies', 'rel-supplies', 'rel-supplies', 'rel-competes'])
    expect(edges.map((e) => e.markerEnd !== undefined)).toEqual([true, true, true, true, true, false])
    expect(edges.every((e) => e.focusable === false && e.source === 'stock:s-A' && e.target === 'stock:s-B')).toBe(true)
  })

  it('TC-C-1540 (b) the canvas description gains the sentence about the list below the graph', async () => {
    await openChains('/chains?view=graph&rel=1', dataset())
    const region = await canvas('AI & Semis')
    const description = document.getElementById(region.getAttribute('aria-describedby') ?? '')
    expect(description?.textContent).toMatch(/list below the graph gives them as text/)
    await userEvent.click(screen.getByRole('switch', { name: 'Show relations' }))
    await waitFor(() => expect(document.getElementById(region.getAttribute('aria-describedby') ?? '')?.textContent).not.toMatch(/list below the graph/))
  })

  it('TC-C-1541 Lanes show the count line only when a count is above zero, with plural rules, in English and Thai', async () => {
    const api = dataset([rel('r5', 'MSFT', 'NVDA'), rel('r6', 'XOM', 'NVDA'), rel('r7', 'NVDA', 'MU')])
    const view = await openChains('/chains', api)
    expect(entryLink('NVDA')).toHaveTextContent('3 suppliers · 2 customers in this chain')
    expect(entryLink('MU')).toHaveTextContent('1 supplier · 1 customer in this chain')
    expect(entryLink('XOM')).toHaveTextContent('1 customer in this chain')
    expect(entryLink('XOM').textContent).not.toMatch(/supplier/)
    expect(entryLink('NVDA').tagName).toBe('A')
    // The page re-words in place when the language changes (no reload, no request).
    await act(async () => {
      await i18n.changeLanguage('th')
    })
    expect(entryLink('NVDA')).toHaveTextContent('3 ซัพพลายเออร์ · 2 ลูกค้า ในห่วงโซ่นี้')
    expect(view.stub.calls.filter((c) => c.method === 'GET' && c.path === '/relations')).toHaveLength(1)
  })

  it('TC-C-1542 switching, search and picking another chain send no request and the arrows follow the stocks in view', async () => {
    const stocks = [...chainOf('One', [['A1', 'Upstream'], ['B1', 'Midstream']]), ...chainOf('Two', [['A2', 'Upstream'], ['B2', 'Midstream']])]
    const api = apiOf(stocks)
    api.on('GET /relations', { relations: [rel('x', 'A1', 'B1', { criticality: 'high' }), rel('y', 'A2', 'B2', { criticality: 'low' })], outsideCounts: {} })
    await openChains('/chains?view=graph&rel=1', api)
    await canvas('One')
    expect(await screen.findByText('1 relation shown.')).toBeInTheDocument()
    const before = api.calls.length
    await userEvent.click(screen.getByRole('switch', { name: 'Show relations' }))
    await userEvent.click(screen.getByRole('switch', { name: 'Show relations' }))
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Chains' })).getByRole('link', { name: /Two/ }))
    await canvas('Two')
    await userEvent.type(screen.getByRole('searchbox'), 'B2')
    await waitFor(() => expect(screen.getByRole('searchbox')).toHaveValue('B2'))
    // The view follows the address, which is written after the box shows the text: wait for the redraw itself.
    expect(await screen.findByText(/^No relations between the stocks of this chain\./)).toBeInTheDocument()
    expect(api.calls.length).toBe(before)
  })

  it('TC-C-1543 below 768 px the switch is hidden, Lanes show with the note, and rel stays in the address', async () => {
    vi.stubGlobal('matchMedia', mediaFor(360))
    const { router } = await openChains('/chains?view=graph&rel=1', dataset())
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /^Graph of/ })).not.toBeInTheDocument()
    expect(await screen.findByText(/graph needs a wider screen/i)).toBeInTheDocument()
    expect(entryLink('NVDA')).toHaveTextContent('in this chain')
    expect(search(router)).toBe('?view=graph&rel=1')
  })
})
