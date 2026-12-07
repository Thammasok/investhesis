import { act, render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { toast } from 'sonner'
import { describe, expect, it } from 'vitest'
import { CHAIN_AREAS, type Chain } from '@investhesis/domain'
import { Toaster } from '@/components/ui/sonner'
import ChainGraph from '@/features/chains/graph/chain-graph'
import { setTheme } from './theme'

// TC-C-1860 (ui-theme v1.0 T-005): the real sonner and the real React Flow, nothing mocked.
const chain: Chain = {
  id: 'c', key: 'c', title: 'AI', description: null, order: 0, count: 0, held: 0, value: '0.00', leftOut: { noAmount: 0, needsRate: 0 },
  areas: CHAIN_AREAS.filter((a) => ['Upstream', 'Midstream', 'Downstream'].includes(a)).map((position) => ({ position, stocks: [], count: 0, held: 0, value: '0.00', valueShare: null })),
}

describe('TC-C-1860 the real Toaster and graph follow the scheme', () => {
  it('sonner carries data-sonner-theme dark then light, never system', async () => {
    act(() => setTheme('dark'))
    render(<Toaster />)
    act(() => void toast('hello'))
    const root = () => document.querySelector('[data-sonner-toaster]')
    await waitFor(() => expect(root()).not.toBeNull())
    expect(root()?.getAttribute('data-sonner-theme')).toBe('dark')
    act(() => setTheme('light'))
    expect(root()?.getAttribute('data-sonner-theme')).toBe('light')
    act(() => setTheme('system'))
    expect(['light', 'dark']).toContain(root()?.getAttribute('data-sonner-theme'))
  })

  it('the React Flow wrapper has the dark class, then the light one', () => {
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
