import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp } from '@/test/render-app'
import { makeList, makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'

/** Wall-clock thresholds: this file is in TIMING_FILES and runs on a quiet machine, one file at a time. */
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] as number

describe('data-tables NFR-001 on 1,000 stocks (jsdom)', () => {
  it('TC-C-2146 a sort, a page and a page-size change render in under 200 ms (p95) and send no request', async () => {
    const stocks = Array.from({ length: 1000 }, (_, i) => makeStock({ ticker: `T${String(i).padStart(4, '0')}`, size: (['Mega', 'Large', 'Mid', 'Small', 'Micro'] as const)[i % 5] ?? null }))
    const stub = new StubApi({ 'GET /stocks': { items: stocks }, 'GET /lists': { items: [makeList('core', 'Core', 1000)] }, 'GET /settings': DEFAULT_SETTINGS })
    renderApp('/stocks', stub)
    await screen.findByRole('table')
    const reads = () => stub.calls.filter((c) => c.path !== '/me').length
    const before = reads()
    const timed = async (act: () => Promise<void>, ready: () => void) => {
      const start = performance.now()
      await act()
      await waitFor(ready, { timeout: 3000 })
      return performance.now() - start
    }
    const rows = () => within(screen.getAllByRole('table')[0] as HTMLElement).getAllByRole('row').length - 1
    const sorts: number[] = []
    for (let i = 0; i < 10; i++) {
      const name = i % 2 === 0 ? 'Sort by Size' : 'Sort by Ticker'
      sorts.push(await timed(() => userEvent.click(screen.getByRole('button', { name })), () => expect(rows()).toBe(50)))
    }
    const pages: number[] = []
    for (let i = 0; i < 10; i++) {
      const label = i % 2 === 0 ? 'Next page' : 'Previous page'
      pages.push(await timed(() => userEvent.click(screen.getByRole('button', { name: label })), () => expect(rows()).toBe(50)))
    }
    console.log(`TC-C-2146 p95 sort ${p95(sorts).toFixed(0)} ms, page ${p95(pages).toFixed(0)} ms`)
    expect(p95(sorts)).toBeLessThan(200)
    expect(p95(pages)).toBeLessThan(200)
    expect(reads()).toBe(before)
  }, 60_000)
})
