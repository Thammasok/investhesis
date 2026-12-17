import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import { OV_A, ovAStocks } from './overview-fixtures'

// Its own file: the lazy component caches its first load for the whole file.
const load = vi.hoisted(() => ({ fn: vi.fn() }))
vi.mock('../components/ring/load-ring', () => ({ loadRing: () => load.fn() }))

describe('overview rings', () => {
  it('TC-U-3114 a failed ring chunk keeps both tables and each box offers Try again', async () => {
    load.fn.mockRejectedValue(new Error('chunk'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderApp('/portfolios', new StubApi({ 'GET /portfolios': { items: OV_A }, 'GET /stocks': { items: ovAStocks() }, 'GET /settings': { ...DEFAULT_SETTINGS, usdThbRate: '35' } }))
    const ov = within(await screen.findByRole('region', { name: 'Overview' }))
    expect(await ov.findAllByText('The chart could not load.')).toHaveLength(2)
    // The two split tables and the combined holdings table (T-003).
    expect(ov.getAllByRole('table')).toHaveLength(3)
    expect(ov.getAllByRole('button', { name: 'Try again' })).toHaveLength(2)
    const before = load.fn.mock.calls.length
    load.fn.mockImplementation(() => import('../components/ring/portfolio-ring'))
    await userEvent.click(ov.getAllByRole('button', { name: 'Try again' })[0]!)
    await waitFor(() => expect(load.fn.mock.calls.length).toBeGreaterThan(before))
  })
})
