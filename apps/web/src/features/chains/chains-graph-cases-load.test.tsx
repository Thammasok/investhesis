import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { deferred } from '@/test/stub-api'
import { chainIdFor } from '@/test/stock-fixtures'
import { apiOf, openChains, vcA } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// The next call of the loader settles through `gate`, so a case controls pending, rejected and resolved.
const chunk = vi.hoisted(() => ({ calls: 0, next: null as null | { promise: Promise<unknown> } }))
vi.mock('./graph/load-graph', () => ({
  loadChainGraph: () => {
    chunk.calls += 1
    return chunk.next!.promise
  },
}))

const FAILED = 'The graph could not load. Check your connection and try again, or use the Lanes view.'
const Stub = ({ title }: { title: string }) => <section aria-label={`Graph of ${title}`} />

describe('TC-C-1138 the canvas chunk as a state machine', () => {
  it('TC-C-1138: pending shows a skeleton in the canvas box, a failure stays local, Try again imports again, a pick during the wait is honoured', async () => {
    const first = deferred<unknown>()
    chunk.next = first
    const { router } = await openChains('/chains?view=graph', apiOf(vcA()))
    // pending: the list and header are up, the box holds a skeleton
    expect(screen.getByRole('navigation', { name: 'Chains' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'AI & Semis' })).toBeInTheDocument()
    const skeleton = await screen.findByRole('status', { name: 'Loading the graph' })
    const box = skeleton.parentElement as HTMLElement
    expect(box.className).toContain('h-[min(70vh,720px)]')
    expect(box.className).toContain('min-h-[420px]')

    // a pick while pending writes the address
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Chains' })).getByRole('link', { name: /^Oil & Gas/ }))
    await waitFor(() => expect(router.state.location.search).toBe(`?view=graph&chain=${chainIdFor('Oil & Gas')}`))

    first.reject(new Error('Failed to fetch dynamically imported module'))
    expect(await screen.findByText(FAILED)).toBeInTheDocument()
    expect(screen.queryByText(/Something went wrong/i)).toBeNull()
    expect(screen.getByRole('navigation', { name: 'Chains' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Oil & Gas' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show lanes' })).toBeInTheDocument()

    // still failing
    const calls = chunk.calls
    const second = deferred<unknown>()
    chunk.next = second
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    second.reject(new Error('still down'))
    expect(await screen.findByText(FAILED)).toBeInTheDocument()
    expect(chunk.calls).toBe(calls + 1)

    // Show lanes leaves the address with the pick only; Graph again meets the failure again
    await userEvent.click(screen.getByRole('button', { name: 'Show lanes' }))
    await waitFor(() => expect(router.state.location.search).toBe(`?chain=${chainIdFor('Oil & Gas')}`))
    await waitFor(() => expect(screen.queryByRole('navigation', { name: 'Chains' })).toBeNull())
    await userEvent.click(screen.getByRole('button', { name: 'Graph' }))
    expect(await screen.findByText(FAILED)).toBeInTheDocument()

    // recovered: the canvas draws the picked chain
    const third = deferred<unknown>()
    chunk.next = third
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    third.resolve({ default: Stub })
    expect(await screen.findByRole('region', { name: 'Graph of Oil & Gas' })).toBeInTheDocument()
    expect(screen.queryByText(FAILED)).toBeNull()
    expect(chunk.calls).toBe(calls + 2)
  })
})
