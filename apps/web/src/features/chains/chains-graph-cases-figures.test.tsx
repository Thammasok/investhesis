import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { chainIdFor } from '@/test/stock-fixtures'
import { apiOf, held, openChains, RATE_SETTINGS, TH, vcA } from './cases-helpers'
import { DEFAULT_SETTINGS } from '@/test/stub-api'
import { canvas, chainNav, chainOf, linkIn, stageFigures, stockOf, vcgD } from './graph-cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

afterEach(() => vi.restoreAllMocks())

const slug = (title: string) => encodeURIComponent(title.toLowerCase())
/** The graph region of a chain on `/chains?view=graph` plus the extra query. */
async function openGraph(stubStocks: ReturnType<typeof vcA>, title: string, query = '', settings: unknown = RATE_SETTINGS) {
  const stub = apiOf(stubStocks, settings)
  const view = await openChains(`/chains?view=graph&chain=${slug(title)}${query}`, stub)
  const region = await canvas(title)
  await screen.findAllByRole('heading', { level: 3 })
  return { ...view, region }
}
/** The Lanes card of a chain on `/chains`. */
async function openLanes(stubStocks: ReturnType<typeof vcA>, title: string, query = '', settings: unknown = RATE_SETTINGS) {
  const view = await openChains(`/chains${query ? `?${query.replace(/^&/, '')}` : ''}`, apiOf(stubStocks, settings))
  return { ...view, region: screen.getByRole('region', { name: title }) }
}
const summary = (root: HTMLElement) => root.querySelector('[data-slot="card-description"]')?.textContent ?? ''
/** Every `ticker -> ฿value` pair of the stock links under `root`. */
const values = (root: HTMLElement) =>
  Object.fromEntries(
    Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href^="/stocks/s-"]'))
      .filter((a) => !a.getAttribute('href')?.endsWith('/edit'))
      .map((a) => [a.getAttribute('href')!.replace('/stocks/s-', ''), a.textContent?.match(/฿[\d,]+\.\d\d/)?.[0] ?? null]),
  )
const tickersIn = (root: HTMLElement) => Object.keys(values(root))
const stagesOf = (root: HTMLElement) => root.querySelectorAll('h3')

describe('chain list', () => {
  it('TC-C-1108: the list shows each chain once with its counts and a link to its address', async () => {
    await openChains('/chains?view=graph', apiOf(vcA()))
    await canvas('AI & Semis')
    const links = within(chainNav()).getAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual(['AI & Semis6 stocks · 4 held', 'Oil & Gas3 stocks · 2 held'])
    expect(links[0]).toHaveAttribute('href', '/chains?view=graph')
    expect(links[1]).toHaveAttribute('href', `/chains?view=graph&chain=${chainIdFor('Oil & Gas')}`)
    expect(chainNav().textContent).not.toContain('฿')
  })

  it('TC-C-1108: a one-stock chain reads "1 stock · none held"', async () => {
    await openChains('/chains?view=graph', apiOf([...chainOf('Big', [['A1', 'Upstream'], ['A2', 'Upstream']]), ...chainOf('Tiny', [['T1', 'Upstream']])]))
    await canvas('Big')
    expect(linkIn(/^Tiny/)).toHaveTextContent('1 stock · none held')
  })

  it('TC-C-1109: exactly one link is current, marked by shape as well as colour', async () => {
    await openChains('/chains?view=graph', apiOf(vcA()))
    await canvas('AI & Semis')
    const current = within(chainNav()).getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'true')
    expect(current).toHaveLength(1)
    expect(current[0]!.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    for (const cls of ['border-foreground', 'bg-accent']) expect(current[0]!.className).toContain(cls)
    expect(current[0]!.querySelector('span span:nth-child(2)')!.className).toContain('text-foreground')
    const other = linkIn(/^Oil & Gas/)
    expect(other.querySelector('svg')).toBeNull()
    expect(other.className).not.toContain('border-foreground')
    await userEvent.click(other)
    await canvas('Oil & Gas')
    expect(linkIn(/^Oil & Gas/)).toHaveAttribute('aria-current', 'true')
    expect(linkIn(/^AI & Semis/)).not.toHaveAttribute('aria-current')
    expect(linkIn(/^Oil & Gas/).querySelector('svg')).not.toBeNull()
  })

  it('TC-C-1110: the list counts the stocks in view and drops chains with none', async () => {
    const held1 = await openChains('/chains?view=graph&scope=held', apiOf(vcA()))
    await canvas('AI & Semis')
    expect(linkIn(/^AI & Semis/)).toHaveTextContent('4 stocks · 4 held')
    expect(linkIn(/^Oil & Gas/)).toHaveTextContent('2 stocks · 2 held')
    held1.unmount()
    const th = await openChains('/chains?view=graph&market=TH', apiOf(vcA()))
    await canvas('Oil & Gas')
    expect(within(chainNav()).getAllByRole('link')).toHaveLength(1)
    expect(linkIn(/^Oil & Gas/)).toHaveTextContent('3 stocks · 2 held')
    th.unmount()
    await openChains('/chains?view=graph&q=pt', apiOf(vcA()))
    await canvas('Oil & Gas')
    expect(within(chainNav()).getAllByRole('link')).toHaveLength(1)
  })

  it('TC-C-1111: the list and Lanes show the same chains in the same order', async () => {
    const rows: Array<[string, number]> = [['b', 10], ['B', 10], ['a', 10], ['Z', 4], ['ก', 4], ['Chain', 1]]
    const stocks = rows.flatMap(([name, n], i) => Array.from({ length: n }, (_, k) => stockOf(`T${i}x${k}`, { valueChain: name, valueChainPosition: 'Upstream' })))
    const lanes = await openChains('/chains', apiOf(stocks))
    const laneTitles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    lanes.unmount()
    await openChains('/chains?view=graph', apiOf(stocks))
    await canvas(/^Graph of /)
    const listTitles = within(chainNav()).getAllByRole('link').map((l) => l.querySelector('span span')!.textContent)
    expect(listTitles).toEqual(laneTitles)
    expect(listTitles).toHaveLength(5)
  })

  it('TC-C-1112: the current item scrolls into view without smooth behaviour and each link is a real anchor', async () => {
    const spy = vi.spyOn(Element.prototype, 'scrollIntoView')
    const stocks = Array.from({ length: 20 }, (_, i) =>
      stockOf(`C${i}`, { valueChain: `Chain ${String(i + 1).padStart(2, '0')}`, valueChainPosition: 'Upstream', createdAt: new Date(2026, 0, 1, 0, 0, 30 - i).toISOString() }),
    )
    await openChains('/chains?view=graph&chain=chain%2017', apiOf(stocks))
    await canvas('Chain 17')
    await waitFor(() => expect(spy).toHaveBeenCalled())
    expect(spy.mock.contexts.at(-1)).toBe(linkIn(/^Chain 17/))
    expect(spy.mock.calls.at(-1)).toEqual([{ block: 'nearest' }])
    const next = linkIn(/^Chain 03/)
    await userEvent.click(next)
    await canvas('Chain 03')
    expect(spy.mock.contexts.at(-1)).toBe(linkIn(/^Chain 03/))
    expect(linkIn(/^Chain 03/)).toHaveFocus()
    expect(next.tagName).toBe('A')
    expect(next).toHaveAttribute('href')
  })
})

describe('figures, stages and nodes', () => {
  it('TC-C-1113: every figure of the Graph equals the Lanes figure, for both chains', async () => {
    for (const title of ['AI & Semis', 'Oil & Gas']) {
      const graph = await openGraph(vcA(), title)
      const g = { stages: stageFigures(graph.region), total: summary(graph.region.closest('[data-slot="card"]') as HTMLElement), values: values(graph.region) }
      graph.unmount()
      const lanes = await openLanes(vcA(), title)
      const l = { stages: stageFigures(lanes.region), total: summary(lanes.region), values: values(lanes.region) }
      lanes.unmount()
      expect(g.stages).toEqual(l.stages)
      expect(g.total).toBe(l.total)
      expect(g.values).toEqual(l.values)
    }
    const check = await openGraph(vcA(), 'AI & Semis')
    expect(stageFigures(check.region)).toMatchObject({
      Upstream: '2 stocks · 1 held · ฿62,050.00 · 35.4%',
      Midstream: '2 stocks · 2 held · ฿58,400.00 · 33.3%',
      Downstream: '1 stock · 1 held · ฿54,750.00 · 31.3%',
      'Integrated (spans every stage)': '1 stock · none held',
    })
    expect(values(check.region)).toMatchObject({ ASML: '฿62,050.00', TSM: '฿36,500.00', NVDA: '฿21,900.00', MSFT: '฿54,750.00', AMAT: null })
    expect(summary(check.region.closest('[data-slot="card"]') as HTMLElement)).toContain('6 stocks · 4 held · ฿175,200.00')
  })

  it('TC-C-1114: exact figures at the rate boundaries, in both views, and without a rate', async () => {
    const stocks = [
      stockOf('T1', { ...TH, valueChain: 'Edge', valueChainPosition: 'Upstream', holding: held('3', '0.1', 'THB') }),
      stockOf('T2', { ...TH, valueChain: 'Edge', valueChainPosition: 'Midstream', holding: held('9007199254740993', '1', 'THB') }),
      stockOf('U1', { valueChain: 'Edge', valueChainPosition: 'Downstream', holding: held('1', '0.01', 'USD') }),
    ]
    const settings = { ...DEFAULT_SETTINGS, usdThbRate: '36.123456' }
    const graph = await openGraph(stocks, 'Edge', '', settings)
    const gv = values(graph.region)
    expect(gv).toEqual({ T1: '฿0.30', T2: '฿9,007,199,254,740,993.00', U1: '฿0.36' })
    expect(graph.container.textContent).not.toMatch(/NaN|e\+|Infinity/)
    const gs = stageFigures(graph.region)
    graph.unmount()
    const lanes = await openLanes(stocks, 'Edge', '', settings)
    expect(stageFigures(lanes.region)).toEqual(gs)
    lanes.unmount()

    const noRate = await openGraph(stocks, 'Edge', '', DEFAULT_SETTINGS)
    expect(values(noRate.region).U1).toBeNull()
    expect(screen.getByRole('link', { name: /^U1 / })).toHaveTextContent('Held')
    expect(screen.getByText(/rate/i, { selector: '[role="status"] p' })).toBeInTheDocument()
    expect(noRate.container.textContent).toMatch(/left out/)
    const ns = stageFigures(noRate.region)
    noRate.unmount()
    const noRateLanes = await openLanes(stocks, 'Edge', '', DEFAULT_SETTINGS)
    expect(stageFigures(noRateLanes.region)).toEqual(ns)
  })

  it('TC-C-1115: empty and unvalued stages, and a chain with only No position stocks', async () => {
    const og = await openGraph(vcA(), 'Oil & Gas')
    const f = stageFigures(og.region)
    expect(f.Upstream).toBe('1 stock · 1 held · ฿100,000.00 · 100.0%')
    expect(f.Midstream).toBe('1 stock · 1 held')
    expect(f.Downstream).toBe('No stocks')
    expect(f['No position']).toBe('1 stock · none held')
    og.unmount()
    const un = await openGraph(vcgD(), 'Unplaced')
    expect(stageFigures(un.region)).toMatchObject({ Upstream: 'No stocks', Midstream: 'No stocks', Downstream: 'No stocks', 'No position': '2 stocks · none held' })
  })

  it('TC-C-1116: Integrated and No position headings appear only when they hold a stock', async () => {
    const all = [...vcA(), ...vcgD()]
    const heads = async (title: string) => {
      const g = await openGraph(all, title)
      const out = Array.from(stagesOf(g.region)).map((h) => h.textContent)
      g.unmount()
      return out
    }
    expect(await heads('AI & Semis')).toEqual(['Upstream', 'Midstream', 'Downstream', 'Integrated (spans every stage)'])
    expect(await heads('Oil & Gas')).toEqual(['Upstream', 'Midstream', 'Downstream', 'No position'])
    expect(await heads('Wide')).toEqual(['Upstream', 'Midstream', 'Downstream', 'Integrated (spans every stage)', 'No position'])
    expect(await heads('Unplaced')).toEqual(['Upstream', 'Midstream', 'Downstream', 'No position'])
    expect(await heads('Solo')).toEqual(['Upstream', 'Midstream', 'Downstream'])
  })

  it('TC-C-1117: two arrows per chain, hidden from assistive technology, none for the wide groups', async () => {
    for (const [title, stocks] of [['AI & Semis', vcA()], ['Oil & Gas', vcA()], ['Unplaced', vcgD()], ['Wide', vcgD()]] as const) {
      const g = await openGraph(stocks, title)
      await waitFor(() => expect(g.region.querySelectorAll('.react-flow__edge')).toHaveLength(2))
      const edges = Array.from(g.region.querySelectorAll('.react-flow__edge'))
      expect(edges.map((e) => e.getAttribute('data-testid'))).toEqual(['rf__edge-edge:Upstream-Midstream', 'rf__edge-edge:Midstream-Downstream'])
      for (const e of edges) {
        expect(e).toHaveAttribute('aria-hidden', 'true')
        expect(e).not.toHaveAttribute('tabindex')
      }
      g.unmount()
    }
  })

  it('TC-C-1118: stock nodes carry ticker, name, market, Held text and the value', async () => {
    const g = await openGraph(vcA(), 'AI & Semis')
    expect(screen.getByRole('link', { name: 'ASML Held ASML Holding US ฿62,050.00, Upstream' })).toBeInTheDocument()
    const amat = screen.getByRole('link', { name: /^AMAT / })
    expect(amat).not.toHaveTextContent('Held')
    expect(amat).not.toHaveTextContent('฿')
    expect(screen.getByRole('link', { name: /^NVDA / })).toHaveTextContent('฿21,900.00')
    const badge = within(screen.getByRole('link', { name: /^ASML / })).getByText('Held')
    expect(badge.getAttribute('data-slot')).toBe('badge')
    g.unmount()
    await openGraph(vcA(), 'Oil & Gas')
    expect(screen.getByRole('link', { name: /^PTT Held PTT Public Company TH, Midstream$/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^PTTEP / })).toHaveTextContent('TH')
  })

  it('TC-C-1119: stock order inside a stage is the Lanes order', async () => {
    const stocks = chainOf('Order', [
      ['N2', 'Midstream'],
      ['H1', 'Midstream', { ...TH, holding: held('1', '500.00', 'THB') }],
      ['Hu', 'Midstream', { ...TH, holding: held(null, null, 'THB') }],
      ['N1', 'Midstream'],
      ['H2', 'Midstream', { ...TH, holding: held('1', '900.00', 'THB') }],
    ])
    const g = await openGraph(stocks, 'Order')
    const mid = Array.from(g.region.querySelectorAll('.react-flow__node-stock a')).map((a) => a.getAttribute('href')!.replace('/stocks/s-', ''))
    g.unmount()
    const l = await openLanes(stocks, 'Order')
    const lane = within(l.region).getByRole('region', { name: 'Midstream' })
    expect(tickersIn(lane)).toEqual(['H2', 'H1', 'Hu', 'N1', 'N2'])
    expect(mid).toEqual(['H2', 'H1', 'Hu', 'N1', 'N2'])
    l.unmount()
    const ai = await openGraph(vcA(), 'AI & Semis')
    const order = tickersIn(ai.region)
    expect(order.indexOf('ASML')).toBeLessThan(order.indexOf('AMAT'))
    expect(order.indexOf('TSM')).toBeLessThan(order.indexOf('NVDA'))
  })

  it('TC-C-1120: long names truncate with a title, markup renders as text', async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const long = 'The Very Long Company Name Public Company Limited (Thailand)'
    const markup = '<img src=x onerror=alert(1)>'
    const stocks = [
      stockOf('WIDE', { name: long, valueChain: markup, valueChainPosition: 'Upstream' }),
      stockOf('BOLD', { name: '<b>bold</b>', valueChain: markup, valueChainPosition: 'Midstream' }),
    ]
    const stub = apiOf(stocks)
    await openChains(`/chains?view=graph&chain=${encodeURIComponent(markup)}`, stub)
    const region = await canvas(markup)
    expect(region).toHaveAccessibleName(`Graph of ${markup}`)
    const wide = screen.getByRole('link', { name: new RegExp(long.replace(/[()]/g, '\\$&')) })
    const nameEl = wide.querySelector(`[title="${long}"]`)!
    expect(nameEl.className).toContain('truncate')
    expect(wide).toHaveTextContent(long)
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(markup)
    expect(document.querySelector('main img, main b, section img, section b')).toBeNull()
    expect(screen.getByRole('link', { name: /<b>bold<\/b>/ })).toBeInTheDocument()
    expect(alert).not.toHaveBeenCalled()
  })
})
