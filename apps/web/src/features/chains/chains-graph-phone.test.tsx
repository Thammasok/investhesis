import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { apiOf, openChains, vcA } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// The loader is the only way to the chunk, so a count of 0 proves nobody asked for it.
const loads = vi.hoisted(() => ({ count: 0 }))
vi.mock('./graph/load-graph', () => ({
  loadChainGraph: () => {
    loads.count += 1
    return Promise.resolve({ default: () => null })
  },
}))

describe('graph view below md', () => {
  it('TC-U-1137: phone width shows lanes with a note and does not load the graph', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width: 767px'),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }))
    const { router } = await openChains('/chains?view=graph', apiOf(vcA()))
    expect(screen.getByRole('region', { name: 'AI & Semis' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Chains' })).toBeNull()
    expect(screen.getByText('The graph needs a wider screen. Showing lanes.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Graph' })).toHaveAttribute('aria-pressed', 'true')
    expect(router.state.location.search).toBe('?view=graph')
    expect(loads.count).toBe(0)
  })
})
