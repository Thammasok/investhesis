import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { emptyApi } from '@/test/stub-api'
import { apiOf, openChains, vcA } from './cases-helpers'
import { pressed, stockOf } from './graph-cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// Nothing here may ask for the canvas chunk, so a count of 0 over the whole file proves it.
const loads = vi.hoisted(() => ({ count: 0 }))
vi.mock('./graph/load-graph', () => ({
  loadChainGraph: () => {
    loads.count += 1
    return Promise.resolve({ default: () => null })
  },
}))

describe('states that never load the canvas', () => {
  it('TC-C-1135: every empty state shows the card in place of the body, with the switch', async () => {
    const cases: Array<[() => ReturnType<typeof apiOf>, string, string]> = [
      [() => emptyApi() as never, '/chains?view=graph', 'No value chains yet'],
      [() => apiOf([stockOf('AAPL'), stockOf('KO')]), '/chains?view=graph', 'No value chains in this view'],
      [() => apiOf(vcA()), '/chains?view=graph&q=zzzz', ''],
      [() => apiOf(vcA().map((s) => ({ ...s, listIds: [] }))), '/chains?view=graph&scope=L-core', ''],
    ]
    for (const [make, path, title] of cases) {
      const { unmount } = await openChains(path, make())
      expect(screen.getByRole('group', { name: 'View' })).toBeInTheDocument()
      expect(pressed('Graph')).toBe('true')
      expect(screen.queryByRole('navigation', { name: 'Chains' })).toBeNull()
      expect(screen.queryByRole('region', { name: /^Graph of/ })).toBeNull()
      if (title) expect(screen.getByRole('heading', { level: 2, name: title })).toBeInTheDocument()
      unmount()
    }
    expect(loads.count).toBe(0)
  })

  it('TC-C-1135: pressing Lanes on an empty state writes the address and shows the same card', async () => {
    const { router } = await openChains('/chains?view=graph', apiOf([stockOf('AAPL')]))
    await userEvent.click(screen.getByRole('button', { name: 'Lanes' }))
    await vi.waitFor(() => expect(router.state.location.search).toBe(''))
    expect(screen.getByRole('heading', { level: 2, name: 'No value chains in this view' })).toBeInTheDocument()
    expect(loads.count).toBe(0)
  })

  it('TC-C-1145: the Lanes view never loads the canvas', async () => {
    await openChains('/chains', apiOf(vcA()))
    expect(screen.getAllByRole('region', { name: /AI & Semis|Oil & Gas/ })).toHaveLength(2)
    expect(loads.count).toBe(0)
  })
})
