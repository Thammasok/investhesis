import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '@/lib/api-client'
import type { Holding, ListSummary, Stock } from '@/features/stocks/types'
import { renderApp } from '@/test/render-app'
import { chainIdFor, makeList, makeStock, type StockOverrides } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'

export const held = (shares: string | null, cost: string | null, costCurrency: Holding['costCurrency'] = 'THB'): Holding => ({ shares, averageCost: cost, costCurrency })
export const TH = { market: 'TH', exchange: 'SET', currency: 'THB' } as const
export const RATE_SETTINGS = { ...DEFAULT_SETTINGS, usdThbRate: '36.500000' }

/** Creation times that increase with the call order, so "the earliest spelling" is the first stock made. */
let clock = 0
export const created = () => new Date(Date.UTC(2026, 0, 1) + ++clock * 1000).toISOString()

export const stockOf = (ticker: string, over: StockOverrides = {}): Stock => makeStock({ ticker, createdAt: created(), ...over })

/** Dataset VC-A of test-cases.md (twelve stocks, list Core = ASML, TSM, PTTEP). */
export function vcA(): Stock[] {
  const usd = (shares: string, cost: string) => held(shares, cost, 'USD')
  const core = ['ASML', 'TSM', 'PTTEP']
  const one = (ticker: string, name: string, chain: string | null, position: string | null, extra: StockOverrides = {}) =>
    stockOf(ticker, { name, valueChain: chain, chainPosition: position, listIds: core.includes(ticker) ? ['L-core'] : [], ...extra })
  return [
    one('ASML', 'ASML Holding', 'AI & Semis', 'Upstream', { holding: usd('2', '850.00') }),
    one('AMAT', 'Applied Materials', 'ai & semis', 'Upstream'),
    one('TSM', 'Taiwan Semiconductor', 'AI & Semis', 'Midstream', { holding: usd('10', '100.00') }),
    one('NVDA', 'NVIDIA Corporation', 'AI & Semis', 'Midstream', { holding: usd('5', '120.00') }),
    one('MSFT', 'Microsoft Corporation', 'AI & Semis', 'Downstream', { holding: usd('5', '300.00') }),
    one('INTC', 'Intel Corporation', 'AI & Semis', 'Integrated'),
    one('PTTEP', 'PTT Exploration', 'Oil & Gas', 'Upstream', { ...TH, holding: held('1000', '100.00') }),
    one('PTT', 'PTT Public Company', 'Oil & Gas', 'Midstream', { ...TH, holding: held(null, null) }),
    one('BCP', 'Bangchak', 'Oil & Gas', 'None', { ...TH }),
    one('AAPL', 'Apple Inc', null, null),
    one('KO', 'Coca-Cola', null, null, { holding: usd('10', '60.00') }),
    one('JNJ', 'Johnson & Johnson', null, null),
  ]
}

export const LISTS: ListSummary[] = [makeList('L-core', 'Core', 3)]

export function apiOf(stocks: Stock[], settings: unknown = RATE_SETTINGS, lists: ListSummary[] = LISTS): StubApi {
  return new StubApi({ 'GET /stocks': { items: stocks }, 'GET /lists': { items: lists }, 'GET /settings': settings })
}

export async function openChains(path: string, stub: StubApi) {
  const view = renderApp(path, stub)
  await screen.findByRole('heading', { level: 1, name: 'Value chains' }, { timeout: 8000 })
  return { ...view, stub }
}

export const chainRegion = (name: string | RegExp) => screen.getByRole('region', { name })
export const laneOf = (chain: HTMLElement, name: string | RegExp) => within(chain).getByRole('region', { name })
/** The h2 titles of the chains on screen, in order. */
export const chainTitles = () => screen.queryAllByRole('heading', { level: 2 }).map((h) => h.textContent)

/** The entry link of a stock by ticker (its href is `/stocks/s-<ticker>` with `makeStock` ids). */
export const entryLink = (ticker: string): HTMLElement => {
  const link = document.querySelector<HTMLElement>(`main a[href="/stocks/s-${ticker}"], section a[href="/stocks/s-${ticker}"]`)
  if (!link) throw new Error(`no entry for ${ticker}`)
  return link
}

/** The investor's chain list as the stocks' memberships say (first seen, in order), for `groupChains`. */
export const chainsOf = (stocks: readonly Stock[]) => {
  const seen = new Map<string, { id: string; name: string; description: null; order: number }>()
  for (const stock of stocks) for (const c of stock.chains) if (!seen.has(c.chainId)) seen.set(c.chainId, { id: c.chainId, name: c.name, description: null, order: c.order })
  return [...seen.values()].map((c, order) => ({ ...c, order }))
}

/** A chain row of the fake server. */
export type ServerChain = { id: string; name: string; description: string | null; order: number }

const keyOf = (n: string) => n.trim().toLocaleLowerCase('en')

/**
 * A stub that behaves like the chain routes of the API (`GET/POST /chains`, `PATCH/DELETE /chains/:id`, move, restore):
 * it keeps its own chains and stocks, answers 200, 201, 404 or 409 as the API does, and later reads show the result.
 * The chains start as what the stocks' memberships say (first seen, in order), plus `extra` chains with no stock.
 */
export function serverApi(initial: Stock[], settings: unknown = RATE_SETTINGS, lists: ListSummary[] = LISTS, extra: ServerChain[] = []) {
  let rows = initial.map((s) => ({ ...s, chains: s.chains.map((c) => ({ ...c })) }))
  const seen = new Map<string, ServerChain>()
  for (const stock of rows)
    for (const c of stock.chains) if (!seen.has(c.chainId)) seen.set(c.chainId, { id: c.chainId, name: c.name, description: null, order: c.order })
  // Stable sort: stocks made with the one-chain shorthand all say order 0, so first seen stays first.
  let chainRows: ServerChain[] = [...[...seen.values()].sort((a, b) => a.order - b.order), ...extra].map((c, i) => ({ ...c, order: i }))
  const stub = new StubApi({ 'GET /lists': { items: lists }, 'GET /settings': settings })
  const renumber = () => (chainRows = [...chainRows].sort((a, b) => a.order - b.order).map((c, order) => ({ ...c, order })))
  const view = (c: ServerChain) => ({ ...c, stockCount: rows.filter((r) => r.chains.some((m) => m.chainId === c.id)).length, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' })
  const sync = () => {
    rows = rows.map((r) => {
      const chains = r.chains
        .flatMap((m) => {
          const c = chainRows.find((x) => x.id === m.chainId)
          return c ? [{ ...m, name: c.name, order: c.order }] : []
        })
        .sort((a, b) => a.order - b.order)
      return { ...r, chains }
    })
  }
  const find = (id: string | undefined) => chainRows.find((c) => c.id === id)
  stub.on('GET /stocks', () => ({ items: rows.map((s) => ({ ...s })) }))
  stub.on('GET /chains', () => ({ chains: chainRows.map(view) }))
  stub.on('POST /chains', (request: { body: unknown }) => {
    const { name, description } = request.body as { name: string; description?: string }
    const hit = chainRows.find((c) => keyOf(c.name) === keyOf(name))
    if (hit) throw new ApiError(409, { code: 'chain_exists', existingId: hit.id, existingName: hit.name })
    const chain = { id: chainIdFor(`new:${name}`), name: name.trim(), description: description ?? null, order: chainRows.length }
    chainRows = [...chainRows, chain]
    return view(chain)
  })
  stub.on('PATCH /chains/:id', (request: { body: unknown; params?: Record<string, string> }) => {
    const chain = find(request.params?.id)
    if (!chain) throw new ApiError(404, { code: 'not_found' })
    const { name, description, merge } = request.body as { name?: string; description?: string | null; merge?: boolean }
    const target = name === undefined ? undefined : chainRows.find((c) => c.id !== chain.id && keyOf(c.name) === keyOf(name))
    if (target && !merge) {
      const mine = new Set(rows.filter((r) => r.chains.some((m) => m.chainId === chain.id)).map((r) => r.id))
      const theirs = rows.filter((r) => r.chains.some((m) => m.chainId === target.id))
      throw new ApiError(409, { code: 'chain_exists', existingId: target.id, existingName: target.name, existingCount: theirs.length, overlap: theirs.filter((r) => mine.has(r.id)).length })
    }
    if (target) {
      // The target's position wins; the edited chain's other memberships move over, then it is deleted.
      rows = rows.map((r) => {
        const from = r.chains.find((m) => m.chainId === chain.id)
        if (!from) return r
        const has = r.chains.some((m) => m.chainId === target.id)
        const chains = r.chains.filter((m) => m.chainId !== chain.id)
        return { ...r, chains: has ? chains : [...chains, { ...from, chainId: target.id }] }
      })
      const moved = rows.filter((r) => r.chains.some((m) => m.chainId === target.id)).length
      chainRows = chainRows.filter((c) => c.id !== chain.id).map((c) => (c.id === target.id ? { ...c, name: (name as string).trim(), description: description !== undefined ? description : (c.description ?? chain.description) } : c))
      renumber()
      sync()
      return { chain: view(find(target.id) as ServerChain), merged: { fromId: chain.id, moved, overlap: 0 } }
    }
    chainRows = chainRows.map((c) => (c.id === chain.id ? { ...c, name: name === undefined ? c.name : name.trim(), description: description === undefined ? c.description : description } : c))
    sync()
    return { chain: view(find(chain.id) as ServerChain), merged: null }
  })
  stub.on('POST /chains/:id/move', (request: { body: unknown; params?: Record<string, string> }) => {
    const chain = find(request.params?.id)
    if (!chain) throw new ApiError(404, { code: 'not_found' })
    const to = Math.min(Math.max(chain.order + ((request.body as { direction: string }).direction === 'up' ? -1 : 1), 0), chainRows.length - 1)
    chainRows = chainRows.map((c) => (c.id === chain.id ? { ...c, order: to } : c.order === to ? { ...c, order: chain.order } : c))
    renumber()
    sync()
    return { order: to }
  })
  stub.on('DELETE /chains/:id', (request: { params?: Record<string, string> }) => {
    const chain = find(request.params?.id)
    if (!chain) throw new ApiError(404, { code: 'not_found' })
    const members = rows.flatMap((r) => r.chains.filter((m) => m.chainId === chain.id).map((m) => ({ stockId: r.id, position: m.position, addedAt: '2026-01-01T00:00:00.000Z' })))
    rows = rows.map((r) => ({ ...r, chains: r.chains.filter((m) => m.chainId !== chain.id) }))
    chainRows = chainRows.filter((c) => c.id !== chain.id)
    renumber()
    sync()
    return { chain: { id: chain.id, name: chain.name, description: chain.description, order: chain.order, createdAt: '2026-01-01T00:00:00.000Z' }, members }
  })
  stub.on('POST /chains/restore', (request: { body: unknown }) => {
    const { chain, members } = request.body as { chain: ServerChain; members: { stockId: string; position: string | null }[] }
    if (chainRows.some((c) => keyOf(c.name) === keyOf(chain.name))) throw new ApiError(409, { code: 'chain_exists' })
    chainRows = [...chainRows, { id: chain.id, name: chain.name, description: chain.description, order: chainRows.length }]
    chainRows = chainRows.map((c) => (c.id === chain.id ? { ...c, order: chain.order - 0.5 } : c))
    renumber()
    let skipped = 0
    for (const m of members) {
      const row = rows.find((r) => r.id === m.stockId)
      if (!row) skipped += 1
      else row.chains = [...row.chains, { chainId: chain.id, name: chain.name, order: 0, position: m.position as Stock['chains'][number]['position'] }]
    }
    sync()
    return { chain: view(find(chain.id) as ServerChain), members: members.length - skipped, skipped }
  })
  // Membership routes (T-008): add, undo-add, move a stock between areas, remove, like the API's answers.
  type Pos = Stock['chains'][number]['position']
  stub.on('POST /chains/:id/stocks', (request: { body: unknown; params?: Record<string, string> }) => {
    const chain = find(request.params?.id)
    const { stockIds, position } = request.body as { stockIds: string[]; position: Pos }
    if (!chain || stockIds.some((id) => !rows.some((r) => r.id === id))) throw new ApiError(404, { code: 'not_found' })
    const added: string[] = []
    const alreadyIn: string[] = []
    for (const id of stockIds) {
      const row = rows.find((r) => r.id === id) as Stock
      if (row.chains.some((m) => m.chainId === chain.id)) alreadyIn.push(id)
      else {
        row.chains = [...row.chains, { chainId: chain.id, name: chain.name, order: chain.order, position }]
        added.push(id)
      }
    }
    sync()
    return { added, alreadyIn }
  })
  stub.on('POST /chains/:id/stocks/remove', (request: { body: unknown; params?: Record<string, string> }) => {
    const chain = find(request.params?.id)
    if (!chain) throw new ApiError(404, { code: 'not_found' })
    const { stockIds } = request.body as { stockIds: string[] }
    let removed = 0
    rows = rows.map((r) => {
      if (!stockIds.includes(r.id) || !r.chains.some((m) => m.chainId === chain.id)) return r
      removed += 1
      return { ...r, chains: r.chains.filter((m) => m.chainId !== chain.id) }
    })
    sync()
    return { removed }
  })
  stub.on('PATCH /chains/:id/stocks/:stockId', (request: { body: unknown; params?: Record<string, string> }) => {
    const chain = find(request.params?.id)
    const row = rows.find((r) => r.id === request.params?.stockId)
    if (!chain || !row || !row.chains.some((m) => m.chainId === chain.id)) throw new ApiError(404, { code: 'not_found' })
    const { position } = request.body as { position: Pos }
    row.chains = row.chains.map((m) => (m.chainId === chain.id ? { ...m, position } : m))
    sync()
    return { chainId: chain.id, position }
  })
  stub.on('DELETE /chains/:id/stocks/:stockId', (request: { params?: Record<string, string> }) => {
    const chain = find(request.params?.id)
    const row = rows.find((r) => r.id === request.params?.stockId)
    const member = row?.chains.find((m) => m.chainId === chain?.id)
    if (!chain || !row || !member) throw new ApiError(404, { code: 'not_found' })
    row.chains = row.chains.filter((m) => m.chainId !== chain.id)
    sync()
    return { chainId: chain.id, stockId: row.id, position: member.position, addedAt: '2026-01-01T00:00:00.000Z' }
  })
  return Object.assign(stub, {
    rows: () => rows,
    setRows: (next: Stock[]) => (rows = next),
    chainRows: () => chainRows,
    /** Somebody else deleted the chain: the server no longer has it or its memberships. */
    dropChain: (id: string) => {
      rows = rows.map((r) => ({ ...r, chains: r.chains.filter((m) => m.chainId !== id) }))
      chainRows = chainRows.filter((c) => c.id !== id)
      renumber()
      sync()
    },
  })
}

/** The requests that changed a chain (`PATCH /chains/<id>`), in order. */
export const patches = (stub: StubApi) => stub.calls.filter((c) => c.method === 'PATCH' && c.path.startsWith('/chains/'))

/** From now on a read of the stocks takes `ms`, like a real network, so a write that cancels the re-read after a save shows. */
export function slowReads(stub: ReturnType<typeof serverApi>, ms: number) {
  stub.on('GET /stocks', async () => {
    await new Promise((resolve) => setTimeout(resolve, ms))
    return { items: stub.rows().map((s) => ({ ...s })) }
  })
}

/** Stocks of one chain, all Upstream, with tickers `<prefix>1..n`. */
export const inChain = (name: string, prefix: string, n: number, extra: StockOverrides = {}) =>
  Array.from({ length: n }, (_, i) => stockOf(`${prefix}${i + 1}`, { valueChain: name, chainPosition: 'Upstream', ...extra }))

/** The `⋯` menu button of a chain, found inside its region. */
export const menuButtonOf = (chainTitle: string) => within(chainRegion(chainTitle)).getByRole('button', { name: `Actions for ${chainTitle}` })

/** Opens the chain's `⋯` menu and chooses Edit chain; returns the dialog. */
export async function openRenameOf(chainTitle: string) {
  await userEvent.click(within(chainRegion(chainTitle)).getByRole('button', { name: `Actions for ${chainTitle}` }))
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit chain' }))
  return screen.findByRole('dialog')
}
export async function typeName(dialog: HTMLElement, text: string) {
  const input = within(dialog).getByRole('textbox', { name: 'Name' })
  await userEvent.clear(input)
  if (text) await userEvent.type(input, text)
  return input
}

/** Dataset VCM-A of the v2.0 test-cases.md: four chains (EV Batteries empty) and a stock in two chains. */
export const VCM = { ai: 'AI & Semis', oil: 'Oil & Gas', gaming: 'Gaming', ev: 'EV Batteries' } as const
type VcmPosition = 'Upstream' | 'Midstream' | 'Downstream' | 'Integrated' | null
const m = (name: string, order: number, position: VcmPosition) => ({ chainId: chainIdFor(name), name, order, position })
export function vcmA(): Stock[] {
  const ai = (p: VcmPosition) => m(VCM.ai, 0, p)
  const oil = (p: VcmPosition) => m(VCM.oil, 1, p)
  const gaming = (p: VcmPosition) => m(VCM.gaming, 2, p)
  return [
    stockOf('NVDA', { name: 'NVIDIA Corporation', holding: held('10', '100.00', 'USD'), chains: [ai('Upstream'), gaming('Midstream')] }),
    stockOf('TSM', { name: 'Taiwan Semiconductor', holding: held('200', '100.00', 'THB'), chains: [ai('Midstream')] }),
    stockOf('ASML', { name: 'ASML Holding', chains: [ai('Upstream')] }),
    stockOf('MSFT', { name: 'Microsoft Corporation', holding: held(null, null, 'USD'), chains: [ai('Downstream')] }),
    stockOf('INTC', { name: 'Intel Corporation', chains: [ai('Integrated')] }),
    stockOf('AMAT', { name: 'Applied Materials', holding: held('1', '50.00', 'USD'), chains: [ai('Integrated')] }),
    stockOf('PTT', { name: 'PTT Public Company', ...TH, holding: held('100', '400.00', 'THB'), chains: [oil('Midstream')] }),
    stockOf('PTTEP', { name: 'PTT Exploration', ...TH, chains: [oil('Upstream')] }),
    stockOf('BCP', { name: 'Bangchak', ...TH, chains: [oil(null)] }),
    stockOf('GAME', { name: 'Game Studio', chains: [gaming('Downstream')] }),
    stockOf('AAPL', { name: 'Apple Inc' }),
    stockOf('KO', { name: 'Coca-Cola' }),
  ]
}
/** A `serverApi` over VCM-A with the empty chain EV Batteries and a three-line description on AI & Semis. */
export function vcmServer(settings: unknown = RATE_SETTINGS) {
  const stub = serverApi(vcmA(), settings, LISTS, [{ id: chainIdFor(VCM.ev), name: VCM.ev, description: null, order: 3 }])
  return stub
}
