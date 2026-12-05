import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { apiOf, openChains } from './cases-helpers'
import { canvas, chainOf } from './graph-cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const STAMP = '2026-12-04T00:00:00.000Z'
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] as number

describe('drawing the relations of a big chain', () => {
  it('TC-C-1545 drawing 300 relations among 60 stocks takes under 300 ms in jsdom (median of 5, logged)', async () => {
    const rows = Array.from({ length: 60 }, (_, i): [string, string] => [`K${String(i).padStart(2, '0')}`, (['Upstream', 'Midstream', 'Downstream'] as const)[i % 3] as string])
    const relations = Array.from({ length: 300 }, (_, i) => ({
      id: `r${i}`, kind: 'supplies', fromId: `s-K${String(i % 60).padStart(2, '0')}`, toId: `s-K${String((i * 7 + 1) % 60).padStart(2, '0')}`,
      role: null, criticality: i % 3 === 0 ? 'high' : null, segment: null, note: null, createdAt: STAMP, updatedAt: STAMP,
    })).filter((r) => r.fromId !== r.toId)
    const times: number[] = []
    for (let run = 0; run < 5; run++) {
      const api = apiOf(chainOf('Big', rows))
      api.on('GET /relations', { relations, outsideCounts: {} })
      const view = await openChains('/chains?view=graph', api)
      await canvas('Big')
      const start = performance.now()
      await userEvent.click(screen.getByRole('switch', { name: 'Show relations' }))
      await waitFor(() => expect(document.querySelectorAll('.react-flow__edge').length).toBe(relations.length), { timeout: 5000 })
      times.push(performance.now() - start)
      view.unmount()
    }
    console.log(`NFR-302 jsdom: ${relations.length} arrows drawn in ${times.map((t) => t.toFixed(0)).join(', ')} ms (median ${median(times).toFixed(0)} ms)`)
    expect(median(times) < 300, `median ${median(times).toFixed(0)} ms`).toBe(true)
  })
})
