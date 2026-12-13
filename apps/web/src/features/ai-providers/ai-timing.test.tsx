import { cleanup, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { aiServer, open } from './cases-helpers'

describe('AI providers page timing', () => {
  it('TC-C-2943: first cards visible with p95 under 500 ms (20 renders, jsdom)', async () => {
    await open(aiServer())
    cleanup()
    const times: number[] = []
    for (let i = 0; i < 20; i++) {
      const start = performance.now()
      const { renderApp } = await import('@/test/render-app')
      renderApp('/settings/ai', aiServer())
      await screen.findByRole('region', { name: 'Claude · Anthropic' })
      times.push(performance.now() - start)
      cleanup()
    }
    times.sort((a, b) => a - b)
    const p95 = times[Math.ceil(times.length * 0.95) - 1]!
    process.stderr.write(`TC-C-2943 p95 ${p95.toFixed(0)} ms\n`)
    expect(p95).toBeLessThan(500)
  }, 60000)
})
