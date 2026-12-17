import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'
import { ovApi, section } from './overview-case-helpers'

// Its own file: the lazy ring caches its first load for the whole file.
const load = vi.hoisted(() => ({ fn: vi.fn() }))
vi.mock('../components/ring/load-ring', () => ({ loadRing: () => load.fn() }))

// portfolio-overview T-005: TC-C-3152 (the ring chunk pending, failing, failing again, then loading).
describe('TC-C-3152 the ring chunk', () => {
  it('TC-C-3152 pending shows a skeleton per box with the tables there; a failure keeps both tables and offers Try again; each press loads once; success replaces the alert', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let fail!: (e: Error) => void
    load.fn.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)))
    renderApp('/portfolios', ovApi())
    const ov = await section()
    // Pending: a loading status in each box and the figures already on the page.
    await waitFor(() => expect(ov.getAllByRole('status', { name: 'Loading the chart' })).toHaveLength(2))
    expect(ov.getByRole('table', { name: 'Split of the total by portfolio' })).toBeInTheDocument()
    expect(ov.getByRole('table', { name: 'Split of the total by currency and market' })).toBeInTheDocument()
    expect(load.fn).toHaveBeenCalledTimes(1)

    load.fn.mockRejectedValueOnce(new Error('chunk again'))
    await act(async () => fail(new Error('chunk')))
    expect(await ov.findAllByText('The chart could not load.')).toHaveLength(2)
    expect(ov.getAllByRole('table')).toHaveLength(3)

    // One press, one load; a second failure keeps the alert.
    await userEvent.click(ov.getAllByRole('button', { name: 'Try again' })[0]!)
    await waitFor(() => expect(load.fn).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(ov.getAllByText('The chart could not load.')).toHaveLength(2))

    // The next press loads for real: that box draws the ring, the other box keeps its own alert and its table.
    load.fn.mockImplementation(() => import('../components/ring/portfolio-ring'))
    await userEvent.click(ov.getAllByRole('button', { name: 'Try again' })[0]!)
    await waitFor(() => expect(load.fn).toHaveBeenCalledTimes(3))
    await waitFor(() => expect(ov.getAllByText('The chart could not load.')).toHaveLength(1))
    expect(ov.getAllByRole('figure')).toHaveLength(2)
    expect(within(ov.getAllByRole('figure')[0]!).queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    expect(ov.getAllByRole('table')).toHaveLength(3)
    void screen
  })
})
