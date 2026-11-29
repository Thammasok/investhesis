import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { apiOf, openChains, vcA } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

vi.mock('./graph/load-graph', () => ({ loadChainGraph: () => Promise.reject(new Error('Failed to fetch dynamically imported module')) }))

describe('graph chunk loading', () => {
  it('TC-U-1139: Show lanes from the failure alert removes the view', async () => {
    const { router } = await openChains('/chains?view=graph&chain=oil%20%26%20gas', apiOf(vcA()))
    await userEvent.click(await screen.findByRole('button', { name: 'Show lanes' }))
    await waitFor(() => expect(router.state.location.search).toBe('?chain=oil%20%26%20gas'))
    // The address changes before the page is rendered, so wait for the lanes.
    await waitFor(() => expect(screen.queryByRole('navigation', { name: 'Chains' })).toBeNull())
    expect(screen.getByRole('button', { name: 'Lanes' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('region', { name: 'Oil & Gas' })).toBeInTheDocument()
  })
})
