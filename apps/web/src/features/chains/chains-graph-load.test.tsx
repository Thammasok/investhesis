import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { apiOf, openChains, vcA } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// The factory fails while `chunk.fail` is set, like a dynamic import whose file cannot be fetched.
const chunk = vi.hoisted(() => ({ fail: true, tries: 0 }))
vi.mock('./graph/load-graph', () => ({
  loadChainGraph: () => {
    chunk.tries += 1
    if (chunk.fail) return Promise.reject(new Error('Failed to fetch dynamically imported module'))
    return Promise.resolve({ default: ({ title }: { title: string }) => <section aria-label={`Graph of ${title}`} /> })
  },
}))

const FAILED = 'The graph could not load. Check your connection and try again, or use the Lanes view.'

describe('graph chunk loading', () => {
  it('TC-U-1138: a failed load shows a local alert, and Try again imports again', async () => {
    const { router } = await openChains('/chains?view=graph', apiOf(vcA()))
    expect(await screen.findByText(FAILED)).toBeInTheDocument()
    // The page stays: list and header are up, and the route error page is not.
    expect(screen.getByRole('navigation', { name: 'Chains' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'AI & Semis' })).toBeInTheDocument()
    expect(screen.queryByText(/Something went wrong/i)).toBeNull()
    const tries = chunk.tries

    // Still failing: the alert comes back.
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(FAILED)).toBeInTheDocument()
    expect(chunk.tries).toBe(tries + 1)

    chunk.fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('region', { name: 'Graph of AI & Semis' })).toBeInTheDocument()
    expect(screen.queryByText(FAILED)).toBeNull()
    expect(router.state.location.search).toBe('?view=graph')
  })
})
