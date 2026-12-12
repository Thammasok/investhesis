import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { groupChains, type Chain } from '@investhesis/domain'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Stock } from '@/features/stocks/types'
import { RATE_SETTINGS, chainsOf, openChains } from './cases-helpers'
import { apiOf } from './cases-helpers'
import ChainGraph from './graph/chain-graph'
import { canvas, chainOf, linkIn, mediaFor, stockOf, vcgD } from './graph-cases-helpers'
import { vcA } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// React Flow's instance is wrapped so a case can see (and for the viewport, steer) what the canvas asks of it.
const probe = vi.hoisted(() => ({
  fitView: vi.fn(),
  setCenter: vi.fn(),
  viewport: null as null | { x: number; y: number; zoom: number },
  size: null as null | { w: number; h: number },
}))
vi.mock('@xyflow/react', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@xyflow/react')>()
  return {
    ...mod,
    useReactFlow: () => {
      const flow = mod.useReactFlow()
      return {
        ...flow,
        fitView: (o?: Parameters<typeof flow.fitView>[0]) => (probe.fitView(o), flow.fitView(o)),
        setCenter: (...a: Parameters<typeof flow.setCenter>) => (probe.setCenter(...a), flow.setCenter(...a)),
        getViewport: () => probe.viewport ?? flow.getViewport(),
      }
    },
    useStoreApi: () => {
      const api = mod.useStoreApi()
      return { ...api, getState: () => ({ ...api.getState(), ...(probe.size ? { width: probe.size.w, height: probe.size.h } : {}) }) }
    },
  }
})

const realMatchMedia = window.matchMedia
beforeEach(() => {
  probe.viewport = null
  probe.size = null
})
afterEach(() => {
  vi.stubGlobal('matchMedia', realMatchMedia)
  probe.fitView.mockClear()
  probe.setCenter.mockClear()
  vi.restoreAllMocks()
})

const chainOfA = (title: string, stocks: Stock[] = vcA(), rate: string | null = '36.500000'): { chain: Chain; stocksById: Map<string, Stock> } => {
  const chain = groupChains({ chains: chainsOf(stocks), stocks, usdThbRate: rate, narrowed: false }).chains.find((c) => c.title === title)!
  return { chain, stocksById: new Map(stocks.map((s) => [s.id, s])) }
}

const Where = () => <output data-testid="where">{useLocation().pathname}</output>
function mount(data: ReturnType<typeof chainOfA>, title = data.chain.title) {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Where />
      <Routes>
        <Route
          path="*"
          element={
            <div style={{ width: '1000px', height: '600px' }}>
              <ChainGraph chain={data.chain} stocksById={data.stocksById} title={title} />
            </div>
          }
        />
      </Routes>
    </MemoryRouter>,
  )
}
const draw = async (data: ReturnType<typeof chainOfA>) => {
  const out = mount(data)
  await screen.findAllByRole('heading', { level: 3 })
  return out
}
const zoomOf = (c: HTMLElement) => Number(/scale\(([\d.]+)\)/.exec(c.querySelector<HTMLElement>('.react-flow__viewport')!.style.transform)?.[1])
const reduce = () => vi.stubGlobal('matchMedia', mediaFor(1024, { reduce: true }))

describe('canvas behaviour', () => {
  it('TC-C-1121: click and Enter go through the router, Ctrl-click keeps the href, Space and the pane do nothing', async () => {
    const user = userEvent.setup()
    await draw(chainOfA('AI & Semis'))
    const tsm = screen.getByRole('link', { name: /^TSM / })
    expect(tsm).toHaveAttribute('href', '/stocks/s-TSM')
    expect(tsm.closest('.react-flow__node')).not.toHaveAttribute('onclick')
    await user.keyboard('{Control>}')
    await user.click(tsm)
    await user.keyboard('{/Control}')
    expect(screen.getByTestId('where')).toHaveTextContent('/')
    expect(screen.getByTestId('where').textContent).toBe('/')
    expect(tsm).toHaveAttribute('href', '/stocks/s-TSM')
    act(() => screen.getByRole('link', { name: /^ASML / }).focus())
    await user.keyboard(' ')
    expect(screen.getByTestId('where').textContent).toBe('/')
    const pane = document.querySelector<HTMLElement>('.react-flow__pane')!
    fireEvent.keyDown(pane, { key: 'Enter' })
    expect(screen.getByTestId('where').textContent).toBe('/')
    await user.click(tsm)
    expect(screen.getByTestId('where').textContent).toBe('/stocks/s-TSM')
  })

  it('TC-C-1122: nothing can be dragged, selected, connected or deleted', async () => {
    const { container } = await draw(chainOfA('Oil & Gas'))
    const count = () => [container.querySelectorAll('.react-flow__node').length, container.querySelectorAll('.react-flow__edge').length]
    const before = count()
    const transforms = Array.from(container.querySelectorAll<HTMLElement>('.react-flow__node')).map((n) => n.style.transform)
    const target = container.querySelector<HTMLElement>('.react-flow__node-stock')!
    const mouse = (type: string, to: Element | Window, x: number, y: number, extra: MouseEventInit = {}) => {
      const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0, ...extra })
      Object.defineProperty(e, 'view', { value: window })
      fireEvent(to, e)
    }
    mouse('mousedown', target, 20, 20)
    mouse('mousemove', window, 220, 120)
    mouse('mouseup', window, 220, 120)
    const stage = container.querySelector<HTMLElement>('.react-flow__node-stage')!
    mouse('mousedown', stage, 5, 5)
    mouse('mousemove', window, 100, 100)
    mouse('mouseup', window, 100, 100)
    const edge = container.querySelector('.react-flow__edge')!
    fireEvent.click(edge)
    for (const key of ['Delete', 'Backspace', 'Tab', 'ArrowLeft', 'ArrowDown']) fireEvent.keyDown(target, { key })
    fireEvent.keyDown(document.body, { key: 'a', ctrlKey: true })
    mouse('mousedown', container.querySelector('.react-flow__pane')!, 5, 5, { shiftKey: true })
    mouse('mousemove', window, 90, 90, { shiftKey: true })
    mouse('mouseup', window, 90, 90, { shiftKey: true })
    expect(count()).toEqual(before)
    expect(Array.from(container.querySelectorAll<HTMLElement>('.react-flow__node')).map((n) => n.style.transform)).toEqual(transforms)
    for (const cls of ['.selected', '.dragging', '.react-flow__node.selectable', '.react-flow__node.draggable', '.react-flow__nodesselection', '.react-flow__selection', '.react-flow__connectionline'])
      expect(container.querySelector(cls), cls).toBeNull()
    for (const h of Array.from(container.querySelectorAll('.react-flow__handle'))) expect(h.classList.contains('connectable')).toBe(false)
    expect(container.querySelector('[aria-describedby^="react-flow__node-desc"]')).toBeNull()
    // only links, controls and the attribution can be tabbed to
    const tabbable = Array.from(container.querySelectorAll<HTMLElement>('[tabindex]')).filter((e) => e.tabIndex >= 0)
    expect(tabbable.filter((e) => !(e.matches('a, button')))).toEqual([])
  })

  it('TC-C-1123: zoom is clamped to 0.2..1.5 and the buttons disable at the ends keeping their names', async () => {
    reduce()
    const { container } = await draw(chainOfA('AI & Semis'))
    const group = screen.getByRole('group', { name: 'Graph controls' })
    const names = within(group).getAllByRole('button').map((b) => b.getAttribute('aria-label'))
    expect(names).toEqual(['Zoom in', 'Zoom out', 'Fit to view'])
    expect(within(group).getAllByRole('button').every((b) => b.tabIndex >= 0)).toBe(true)
    const zoomIn = within(group).getByRole('button', { name: 'Zoom in' })
    const zoomOut = within(group).getByRole('button', { name: 'Zoom out' })
    for (let i = 0; i < 20; i++) {
      if (zoomIn.hasAttribute('disabled')) break
      await act(async () => fireEvent.click(zoomIn))
    }
    await waitFor(() => expect(zoomOf(container)).toBeCloseTo(1.5, 5))
    expect(zoomIn).toBeDisabled()
    expect(zoomIn).toHaveAccessibleName('Zoom in')
    for (let i = 0; i < 40; i++) {
      if (zoomOut.hasAttribute('disabled')) break
      await act(async () => fireEvent.click(zoomOut))
    }
    await waitFor(() => expect(zoomOf(container)).toBeCloseTo(0.2, 5))
    expect(zoomOut).toBeDisabled()
    expect(zoomOut).toHaveAccessibleName('Zoom out')
    expect(zoomIn).not.toBeDisabled()
    expect(screen.queryByRole('button', { name: /interactiv|lock/i })).toBeNull()
    await userEvent.click(within(group).getByRole('button', { name: 'Fit to view' }))
    expect(probe.fitView).toHaveBeenLastCalledWith({ padding: 0.15, duration: 0 })
  })

  it('TC-C-1124: the canvas is a labelled, described region and the headings run h3 under the chain', async () => {
    await draw(chainOfA('AI & Semis'))
    const region = screen.getByRole('region', { name: 'Graph of AI & Semis' })
    expect(region).toHaveAccessibleDescription('Stages from upstream to downstream. Each stock is a link to its page. The Lanes view shows the same stocks as a list.')
    expect(region.querySelector('.react-flow__pane')).not.toHaveAttribute('role')
    expect(region.querySelector('.react-flow__pane')).not.toHaveAttribute('aria-roledescription')
    expect(region.querySelectorAll('h1, h2, h4')).toHaveLength(0)
    // reading order: a stage heading, its counts, its stocks, then the next stage
    const order = Array.from(region.querySelectorAll('h3, a[href^="/stocks/"]')).map((e) => e.textContent?.split(/\s/)[0])
    expect(order.slice(0, 5)).toEqual(['Upstream', 'ASML', 'AMAT', 'Midstream', 'TSM'])
  })

  it('TC-C-1124: the description exists for a chain with no staged stock too', async () => {
    mount(chainOfA('Unplaced', vcgD()))
    await screen.findAllByRole('heading', { level: 3 })
    expect(screen.getByRole('region', { name: 'Graph of Unplaced' })).toHaveAccessibleDescription(/^Stages from upstream/)
  })

  it('TC-C-1126: the canvas pans a link into view only when it is not fully inside', async () => {
    probe.size = { w: 800, h: 400 }
    probe.viewport = { x: 0, y: 0, zoom: 0.8 }
    await draw(chainOfA('AI & Semis'))
    probe.setCenter.mockClear()
    // (a) ASML sits well inside 800 x 400 at zoom 0.8
    act(() => screen.getByRole('link', { name: /^ASML / }).focus())
    expect(probe.setCenter).not.toHaveBeenCalled()
    // (b) MSFT (Downstream) ends at x 948 * 0.8 = 758 < 800: still inside, so make the viewport push it half out
    probe.viewport = { x: 200, y: 0, zoom: 0.8 }
    act(() => screen.getByRole('link', { name: /^MSFT / }).focus())
    expect(probe.setCenter).toHaveBeenCalledTimes(1)
    const [cx, cy, opts] = probe.setCenter.mock.calls[0]!
    expect(cx).toBeCloseTo(704 + 12 + 116, 0)
    expect(cy).toBeCloseTo(100 + 32, 0)
    expect(opts).toEqual({ zoom: 0.8, duration: 200 })
    // (c) a node wholly outside
    probe.setCenter.mockClear()
    probe.viewport = { x: -5000, y: 0, zoom: 0.8 }
    act(() => screen.getByRole('link', { name: /^ASML / }).focus())
    expect(probe.setCenter).toHaveBeenCalledTimes(1)
    // (d) focusing a link that is already focused does not fire again
    probe.setCenter.mockClear()
    act(() => screen.getByRole('link', { name: /^ASML / }).focus())
    expect(probe.setCenter).not.toHaveBeenCalled()
  })

  it('TC-C-1126: with reduced motion the pan has no duration', async () => {
    reduce()
    probe.size = { w: 800, h: 400 }
    probe.viewport = { x: -5000, y: 0, zoom: 1 }
    await draw(chainOfA('AI & Semis'))
    act(() => screen.getByRole('link', { name: /^TSM / }).focus())
    expect(probe.setCenter.mock.calls[0]![2]).toEqual({ zoom: 1, duration: 0 })
  })

  it('TC-C-1128: reduced motion gives zero durations and nothing animates', async () => {
    reduce()
    const { container } = await draw(chainOfA('Oil & Gas'))
    expect(probe.fitView).toHaveBeenLastCalledWith({ padding: 0.15, duration: 0 })
    probe.size = { w: 100, h: 100 }
    act(() => screen.getByRole('link', { name: /^PTTEP / }).focus())
    await userEvent.click(screen.getByRole('button', { name: 'Fit to view' }))
    for (const call of [...probe.fitView.mock.calls.map((c) => c[0]), ...probe.setCenter.mock.calls.map((c) => c[2])]) expect(call.duration).toBe(0)
    expect(container.querySelector('.react-flow__edge.animated')).toBeNull()
    const viewport = container.querySelector<HTMLElement>('.react-flow__viewport')!
    expect(viewport.style.transition).toBe('')
    expect(viewport.style.animation).toBe('')
  })

  it('TC-C-1128: motion allowed uses 200 ms and still animates no edge', async () => {
    const { container } = await draw(chainOfA('Oil & Gas'))
    expect(probe.fitView).toHaveBeenLastCalledWith({ padding: 0.15, duration: 200 })
    await userEvent.click(screen.getByRole('button', { name: 'Fit to view' }))
    expect(probe.fitView).toHaveBeenLastCalledWith({ padding: 0.15, duration: 200 })
    expect(container.querySelector('.react-flow__edge.animated')).toBeNull()
  })
})

describe('TC-C-1127 refit rules on the page', () => {
  it('TC-C-1127: fit on first draw and on a chain change, not when a filter keeps the chain', async () => {
    const { router } = await openChains('/chains?view=graph', apiOf(vcA()))
    await canvas('AI & Semis')
    await waitFor(() => expect(probe.fitView).toHaveBeenCalledTimes(1))
    const tsm = screen.getByRole('link', { name: /^TSM / })

    // search keeps AI & Semis and drops stocks; the nodes that remain are the same elements
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search stocks' }), 'tsm')
    await waitFor(() => expect(screen.queryByRole('link', { name: /^ASML / })).toBeNull())
    expect(screen.getByRole('link', { name: /^TSM / })).toBe(tsm)
    await act(async () => {})
    expect(probe.fitView).toHaveBeenCalledTimes(1)
    expect(router.state.location.search).toContain('q=tsm')
    await userEvent.clear(screen.getByRole('searchbox', { name: 'Search stocks' }))
    await waitFor(() => expect(screen.getByRole('link', { name: /^ASML / })).toBeInTheDocument())
    expect(probe.fitView).toHaveBeenCalledTimes(1)

    await userEvent.click(linkIn(/^Oil & Gas/))
    await canvas('Oil & Gas')
    await waitFor(() => expect(probe.fitView).toHaveBeenCalledTimes(2))
    // Lanes and back is a new draw
    await userEvent.click(screen.getByRole('button', { name: 'Lanes' }))
    await waitFor(() => expect(screen.queryByRole('navigation', { name: 'Chains' })).toBeNull())
    await userEvent.click(screen.getByRole('button', { name: 'Graph' }))
    await canvas('Oil & Gas')
    await waitFor(() => expect(probe.fitView).toHaveBeenCalledTimes(3))
  })
})

describe('TC-C-1125 tab order', () => {
  it('TC-C-1125: Tab walks switch, list, header (Add stocks, Stocks, menu), stocks, Set position, controls, attribution', async () => {
    // No animation: a pan to a focused link is an arc that zooms out through the minimum, where Zoom out is disabled and Tab skips it.
    reduce()
    await openChains('/chains?view=graph', apiOf(vcgD(), RATE_SETTINGS))
    await canvas('Wide')
    // Zoom out is disabled at the minimum zoom, where the canvas sits until its first fit lands; walk the tabs after it.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Zoom out' })).toBeEnabled())
    const user = userEvent.setup()
    const group = screen.getByRole('group', { name: 'View' })
    act(() => within(group).getByRole('button', { name: 'Graph' }).focus())
    const seen: string[] = []
    const label = (el: Element | null) => (el?.getAttribute('aria-label') ?? el?.textContent ?? '').trim().replace(/\s+/g, ' ')
    for (let i = 0; i < 30; i++) {
      await user.tab()
      seen.push(label(document.activeElement))
      if (/attribution/i.test(seen.at(-1)!)) break
    }
    const short = seen.map((s) => s.split(' ')[0])
    const start = seen.findIndex((s) => s.startsWith('Wide'))
    expect(start).toBeGreaterThanOrEqual(0)
    expect(short.slice(start, start + 3)).toEqual(['Wide10', 'Unplaced2', 'Solo1'])
    const rest = short.slice(start + 3)
    expect(rest.slice(0, 3)).toEqual(['Add', 'Stocks', 'Actions'])
    const stocks = rest.slice(3)
    expect(stocks.slice(0, 8)).toEqual(['W1', 'I2', 'I1', 'I3', 'I4', 'I5', 'I6', 'I7'])
    expect(stocks.slice(8, 12)).toEqual(['N1', 'Set', 'N2', 'Set'])
    expect(seen.slice(-4)).toEqual(['Zoom in', 'Zoom out', 'Fit to view', 'React Flow attribution'])
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('[tabindex]'))) expect(el.tabIndex).toBeLessThanOrEqual(0)
    expect(stockOf).toBeDefined()
    expect(chainOf).toBeDefined()
  })
})
