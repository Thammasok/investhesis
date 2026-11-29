import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiOf, openChains, vcA } from './cases-helpers'
import { canvas, pressed } from './graph-cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
const loads = vi.hoisted(() => ({ count: 0 }))
vi.mock('./graph/load-graph', async (importOriginal) => {
  const real = await importOriginal<typeof import('./graph/load-graph')>()
  return { loadChainGraph: () => ((loads.count += 1), real.loadChainGraph()) }
})

const realMatchMedia = window.matchMedia
afterEach(() => vi.stubGlobal('matchMedia', realMatchMedia))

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

describe('width rules', () => {
  it('TC-C-1136: 767 shows Lanes with a note, 768 the Graph, and back; the chunk loads only for the Graph', async () => {
    const setWidth = widthControl(767)
    const { router, stub } = await openChains('/chains?view=graph&chain=oil%20%26%20gas', apiOf(vcA()))
    const note = 'The graph needs a wider screen. Showing lanes.'
    expect(screen.getByText(note)).toBeInTheDocument()
    expect(pressed('Graph')).toBe('true')
    expect(screen.queryByRole('navigation', { name: 'Chains' })).toBeNull()
    expect(router.state.location.search).toBe('?view=graph&chain=oil%20%26%20gas')
    expect(loads.count).toBe(0)
    const calls = stub.calls.length

    await setWidth(768)
    await canvas('Oil & Gas')
    expect(screen.queryByText(note)).toBeNull()
    expect(loads.count).toBe(1)
    expect(stub.calls.length).toBe(calls)

    await setWidth(767)
    await waitFor(() => expect(screen.getByText(note)).toBeInTheDocument(), { timeout: 8000 })
    expect(screen.queryByRole('region', { name: /^Graph of/ })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Lanes' }))
    await waitFor(() => expect(router.state.location.search).toBe('?chain=oil%20%26%20gas'), { timeout: 8000 })
    // the address changes before the page is rendered from it, so wait for the note too
    await waitFor(() => expect(screen.queryByText(note)).toBeNull(), { timeout: 8000 })
    await userEvent.click(screen.getByRole('button', { name: 'Graph' }))
    await waitFor(() => expect(router.state.location.search).toBe('?chain=oil%20%26%20gas&view=graph'), { timeout: 8000 })
    await waitFor(() => expect(screen.getByText(note)).toBeInTheDocument(), { timeout: 8000 })
  }, 30_000)
})
