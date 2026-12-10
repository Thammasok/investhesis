import { CEO_STYLES } from '@investhesis/domain'
import { act, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'
import { makeList, makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// CEO Style T-007, TC-C-2486 (a TIMING_FILES file: wall-clock thresholds): 1,000 stocks, 20 toggles each, zero requests.
const many = Array.from({ length: 1000 }, (_, i) => makeStock({ ticker: `K${i}`, ceoStyle: i % 8 === 7 ? null : CEO_STYLES[i % 7] ?? null, market: i % 2 === 0 ? 'US' : 'TH', ...(i % 2 === 0 ? {} : { exchange: 'SET', currency: 'THB' }) }))
const apiFor = () => new StubApi({ 'GET /stocks': { items: many }, 'GET /lists': { items: [makeList('core', 'Core', 0)] }, 'GET /settings': DEFAULT_SETTINGS, 'GET /portfolios': { items: [] } })
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] as number

describe('NFR-001 CEO style regroup and filter in the browser', () => {
  it('TC-C-2486 toggling the CEO style filter and the Group by lens 20 times sends no request and takes under 200 ms (median)', async () => {
    const turnaround = many.filter((s) => s.ceoStyle === 'turnaround').length
    const stub = apiFor()
    const { router } = renderApp('/stocks', stub)
    await screen.findByRole('table', {}, { timeout: 8000 })
    const reads = stub.calls.length
    const measure = async (address: string, done: () => boolean) => {
      const t0 = performance.now()
      await act(async () => {
        await router.navigate(address, { replace: true })
      })
      await waitFor(() => expect(done()).toBe(true))
      return performance.now() - t0
    }
    const result = () => document.querySelector('[role="status"]')?.textContent ?? ''
    const filter: number[] = []
    for (let i = 0; i < 20; i++) {
      filter.push(await measure('/stocks?ceoStyle=turnaround', () => new RegExp(`${turnaround} of 1,?000 stocks`).test(result())))
      await measure('/stocks', () => !/ of 1,?000 stocks/.test(result()))
    }
    expect(stub.calls.length).toBe(reads)

    await act(async () => {
      await router.navigate('/concentration?lens=ceoStyle', { replace: true })
    })
    await screen.findByRole('heading', { level: 1, name: 'Concentration' }, { timeout: 8000 })
    const afterPage = stub.calls.length
    const lens: number[] = []
    for (let i = 0; i < 20; i++) {
      lens.push(await measure('/concentration?lens=market', () => screen.queryByRole('button', { name: 'Show stocks in US' }) !== null))
      await measure('/concentration?lens=ceoStyle', () => screen.queryByRole('button', { name: 'Show stocks in Founder-led' }) !== null)
    }
    expect(stub.calls.length).toBe(afterPage)
    console.info(`TC-C-2486 (jsdom, 1,000 stocks): filter median ${median(filter).toFixed(1)} ms, Group by median ${median(lens).toFixed(1)} ms`)
    expect(median(filter)).toBeLessThan(200)
    expect(median(lens)).toBeLessThan(200)
  }, 60_000)
})
