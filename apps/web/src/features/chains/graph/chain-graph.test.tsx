import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Chain, ChainArea } from '@investhesis/domain'
import { CHAIN_AREAS } from '@investhesis/domain'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Stock } from '@/features/stocks/types'
import { makeStock } from '@/test/stock-fixtures'
import ChainGraph from './chain-graph'

const spies = vi.hoisted(() => ({ fitView: vi.fn(), setCenter: vi.fn() }))
vi.mock('@xyflow/react', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@xyflow/react')>()
  return {
    ...mod,
    useReactFlow: () => {
      const flow = mod.useReactFlow()
      return {
        ...flow,
        fitView: (o?: Parameters<typeof flow.fitView>[0]) => (spies.fitView(o), flow.fitView(o)),
        setCenter: (...a: Parameters<typeof flow.setCenter>) => (spies.setCenter(...a), flow.setCenter(...a)),
      }
    },
  }
})

const realMatchMedia = window.matchMedia
afterEach(() => {
  // not unstubAllGlobals: that would also drop the shims of test/setup.ts
  vi.stubGlobal('matchMedia', realMatchMedia)
  spies.fitView.mockClear()
  spies.setCenter.mockClear()
})

type Entry = string | { t: string; name?: string; held?: boolean; value?: string | null; market?: 'US' | 'TH' }
type Spec = Partial<Record<ChainArea, Entry[]>>
type Setup = { chain: Chain; stocksById: Map<string, Stock> }

function setup(spec: Spec, key = 'ai'): Setup {
  const stocksById = new Map<string, Stock>()
  const areas = CHAIN_AREAS.filter((a) => ['Upstream', 'Midstream', 'Downstream'].includes(a) || (spec[a]?.length ?? 0) > 0).map((position) => {
    const stocks = (spec[position] ?? []).map((e) => {
      const o = typeof e === 'string' ? { t: e } : e
      const stock = makeStock({ ticker: o.t, name: o.name ?? `${o.t} Inc.`, market: o.market ?? 'US' })
      stocksById.set(stock.id, stock)
      return { id: stock.id, held: o.held ?? false, value: o.value ?? null }
    })
    return { position, stocks, count: stocks.length, held: stocks.filter((s) => s.held).length, value: '0.00', valueShare: null }
  })
  const chain: Chain = { id: key, key, title: 'AI & Semis', description: null, order: 0, count: 0, held: 0, value: '0.00', leftOut: { noAmount: 0, needsRate: 0 }, areas }
  return { chain, stocksById }
}

const Where = () => <output data-testid="where">{useLocation().pathname}</output>
const view = (s: Setup, title = 'AI & Semis') => (
  <MemoryRouter initialEntries={['/']}>
    <Where />
    <Routes>
      <Route
        path="*"
        element={
          <div style={{ width: '1000px', height: '600px' }}>
            <ChainGraph chain={s.chain} stocksById={s.stocksById} title={title} />
          </div>
        }
      />
    </Routes>
  </MemoryRouter>
)
const draw = async (s: Setup, title?: string) => {
  const out = render(view(s, title))
  await screen.findAllByRole('heading', { level: 3 })
  return out
}
const reduceMotion = (on: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: on && query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} }))

describe('ChainGraph', () => {
  it('TC-U-1122 stage groups and stock links render with their text', async () => {
    const s = setup({
      Upstream: [{ t: 'ASML', name: 'ASML Holding', held: true, value: '441234.00' }],
      Midstream: [{ t: 'TSM', name: 'Taiwan Semiconductor' }],
    })
    await draw(s)
    const heads = screen.getAllByRole('heading', { level: 3 })
    expect(heads.map((h) => h.textContent)).toEqual(['Upstream', 'Midstream', 'Downstream'])
    expect(screen.getByText('No stocks')).toBeInTheDocument()
    const asml = screen.getByRole('link', { name: 'ASML Held ASML Holding US ฿441,234.00, Upstream' })
    expect(asml).toHaveAttribute('href', '/stocks/s-ASML')
    expect(screen.getByRole('link', { name: 'TSM Taiwan Semiconductor US, Midstream' })).toHaveAttribute('href', '/stocks/s-TSM')
    expect(screen.getAllByRole('link').filter((l) => l.getAttribute('href')?.startsWith('/stocks/'))).toHaveLength(2)
  })

  it('TC-U-1123 the canvas is labelled and described', async () => {
    await draw(setup({ Upstream: ['ASML'] }))
    const region = screen.getByRole('region', { name: 'Graph of AI & Semis' })
    expect(region).toHaveAccessibleDescription(/Lanes view/)
  })

  it('TC-U-1124 the canvas is read-only', async () => {
    const { container } = await draw(setup({ Upstream: ['ASML', 'AMAT'], Midstream: ['TSM'] }))
    const wrappers = [...container.querySelectorAll<HTMLElement>('.react-flow__node')]
    expect(wrappers).toHaveLength(6)
    for (const w of wrappers) {
      expect(w).not.toHaveAttribute('tabindex')
      expect(w.classList.contains('selectable')).toBe(false)
      expect(w.classList.contains('draggable')).toBe(false)
      expect(w).not.toHaveAttribute('aria-describedby')
    }
    const before = wrappers.map((w) => w.style.transform)
    const target = wrappers.find((w) => w.dataset.id === 'stock:s-ASML')!
    fireEvent.keyDown(target, { key: 'Delete' })
    fireEvent.keyDown(target, { key: 'Backspace' })
    // jsdom leaves `view` null on synthetic mouse events, which d3-zoom (the pane's drag) reads
    const mouse = (type: string, to: Element | Window, x: number, y: number) => {
      const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 })
      Object.defineProperty(e, 'view', { value: window })
      fireEvent(to, e)
    }
    mouse('mousedown', target, 20, 20)
    mouse('mousemove', window, 220, 120)
    mouse('mouseup', window, 220, 120)
    const after = [...container.querySelectorAll<HTMLElement>('.react-flow__node')]
    expect(after).toHaveLength(6)
    expect(after.map((w) => w.style.transform)).toEqual(before)
    expect(container.textContent).not.toMatch(/to remove it/)
    await waitFor(() => expect(container.querySelectorAll('.react-flow__edge[aria-hidden="true"]')).toHaveLength(2))
  })

  it('TC-U-1125 activating a stock link navigates', async () => {
    const user = userEvent.setup()
    await draw(setup({ Upstream: ['ASML'], Midstream: ['TSM'] }))
    await user.click(screen.getByRole('link', { name: /^TSM / }))
    expect(screen.getByTestId('where')).toHaveTextContent('/stocks/s-TSM')
    act(() => screen.getByRole('link', { name: /^ASML / }).focus())
    await user.keyboard('{Enter}')
    expect(screen.getByTestId('where')).toHaveTextContent('/stocks/s-ASML')
  })

  it('TC-U-1126 No position node has a Set position link', async () => {
    const { container } = await draw(setup({ Upstream: ['ASML'], NoPosition: [{ t: 'BCP', name: 'Bangchak Corporation', market: 'TH' }] }))
    const stock = screen.getByRole('link', { name: /^BCP Bangchak Corporation TH, No position$/ })
    const setPos = screen.getByRole('link', { name: 'Set position of BCP' })
    expect(setPos).toHaveAttribute('href', '/stocks/s-BCP/edit')
    expect(stock.contains(setPos)).toBe(false)
    expect(setPos.contains(stock)).toBe(false)
    expect(stock.compareDocumentPosition(setPos) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // only a No position node carries the second link
    expect(container.querySelectorAll('a[aria-label^="Set position"]')).toHaveLength(1)
  })

  it('TC-U-1127 controls are named and the interactivity toggle is absent', async () => {
    await draw(setup({ Upstream: ['ASML'] }))
    const group = screen.getByRole('group', { name: 'Graph controls' })
    expect(within(group).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Zoom in', 'Zoom out', 'Fit to view'])
    expect(screen.queryByRole('button', { name: /interactiv/i })).toBeNull()
    expect(screen.getByRole('link', { name: 'React Flow attribution' })).toHaveAttribute('href', expect.stringContaining('reactflow.dev'))
  })

  it('TC-U-1128 a new chain refits the view', async () => {
    const out = await draw(setup({ Upstream: ['ASML'] }, 'a'))
    expect(spies.fitView).toHaveBeenCalledTimes(1)
    expect(spies.fitView).toHaveBeenLastCalledWith({ padding: 0.15, duration: 200 })
    const b = setup({ Upstream: ['AMAT'] }, 'b')
    out.rerender(view(b))
    await screen.findByRole('link', { name: /^AMAT / })
    expect(spies.fitView).toHaveBeenCalledTimes(2)
    out.rerender(view({ chain: b.chain, stocksById: new Map(b.stocksById) }))
    await act(async () => {})
    expect(spies.fitView).toHaveBeenCalledTimes(2)
  })

  it('TC-U-1129 reduced motion turns animation off', async () => {
    reduceMotion(true)
    await draw(setup({ Upstream: ['ASML'], Midstream: ['TSM'] }))
    expect(spies.fitView).toHaveBeenLastCalledWith({ padding: 0.15, duration: 0 })
    act(() => screen.getByRole('link', { name: /^TSM / }).focus())
    await waitFor(() => expect(spies.setCenter).toHaveBeenCalled())
    expect(spies.setCenter.mock.calls[0][2]).toEqual({ zoom: expect.any(Number), duration: 0 })
  })

  it('TC-U-1129 motion keeps the 200 ms animation otherwise', async () => {
    await draw(setup({ Upstream: ['ASML'] }))
    act(() => screen.getByRole('link', { name: /^ASML / }).focus())
    await waitFor(() => expect(spies.setCenter).toHaveBeenCalled())
    expect(spies.setCenter.mock.calls[0][2]).toEqual({ zoom: expect.any(Number), duration: 200 })
  })

  it('TC-U-1130 Held is text and value is exact', async () => {
    await draw(setup({ Midstream: [{ t: 'TSM', held: true, value: '1020000.00' }, 'AMD'] }))
    const tsm = screen.getByRole('link', { name: /^TSM / })
    expect(tsm).toHaveTextContent('Held')
    expect(tsm).toHaveTextContent('฿1,020,000.00')
    const amd = screen.getByRole('link', { name: /^AMD / })
    expect(amd).not.toHaveTextContent('Held')
    expect(amd).not.toHaveTextContent('฿')
  })
})
