import { act, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CHAIN_AREAS, type Chain } from '@investhesis/domain'
import { Toaster } from '@/components/ui/sonner'
import ChainGraph from '@/features/chains/graph/chain-graph'
import { initTheme, setTheme, THEME_STORAGE_KEY } from './theme'

const sonner = vi.hoisted(() => vi.fn((_props: { theme?: string }) => null))
vi.mock('sonner', () => ({ Toaster: (props: { theme?: string }) => sonner(props), toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

const realMatchMedia = window.matchMedia
afterEach(() => {
  vi.stubGlobal('matchMedia', realMatchMedia)
  sonner.mockClear()
})

describe('theme consumers', () => {
  it('TC-U-1819 the Toaster receives the resolved scheme, never system', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
    localStorage.removeItem(THEME_STORAGE_KEY)
    act(() => initTheme())
    render(<Toaster />)
    expect(sonner.mock.lastCall?.[0].theme).toBe('dark')
    act(() => setTheme('light'))
    expect(sonner.mock.lastCall?.[0].theme).toBe('light')
  })

  it('TC-U-1820 the graph receives the resolved scheme', () => {
    const chain: Chain = {
      id: 'c', key: 'c', title: 'AI', description: null, order: 0, count: 0, held: 0, value: '0.00', leftOut: { noAmount: 0, needsRate: 0 },
      areas: CHAIN_AREAS.filter((a) => ['Upstream', 'Midstream', 'Downstream'].includes(a)).map((position) => ({ position, stocks: [], count: 0, held: 0, value: '0.00', valueShare: null })),
    }
    act(() => setTheme('dark'))
    const { container } = render(
      <MemoryRouter>
        <ChainGraph chain={chain} stocksById={new Map()} title="AI" />
      </MemoryRouter>,
    )
    const flow = () => container.querySelector('.react-flow')
    expect(flow()?.classList.contains('dark')).toBe(true)
    act(() => setTheme('light'))
    expect(flow()?.classList.contains('dark')).toBe(false)
    expect(flow()?.classList.contains('light')).toBe(true)
  })
})
