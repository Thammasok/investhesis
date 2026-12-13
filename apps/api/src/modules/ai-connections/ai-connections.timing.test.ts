import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { TestApp } from '../../../test/db.ts'
import { aiTestApp, KEY } from '../../../test/ai.ts'
import { aiProvidersFor } from '../../integrations/ai/index.ts'

let t: TestApp
let clock = new Date('2026-12-14T00:00:00Z')
beforeAll(async () => {
  t = await aiTestApp(undefined, { extra: { now: () => clock } })
  for (const p of ['anthropic', 'openai', 'gemini']) await t.app.inject({ method: 'PUT', url: `/ai/connections/${p}`, payload: { apiKey: KEY('ok'), model: 'm' } })
})
afterAll(() => t.cleanup())

const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] ?? Infinity

describe('ai connections timing', () => {
  it('TC-A-2951 GET p95 under 100 ms and PUT with an instant provider under 150 ms', async () => {
    const gets: number[] = []
    const puts: number[] = []
    for (let i = 0; i < 30; i++) {
      let s = performance.now()
      expect((await t.app.inject({ method: 'GET', url: '/ai/connections' })).statusCode).toBe(200)
      gets.push(performance.now() - s)
      clock = new Date(clock.getTime() + 61_000)
      s = performance.now()
      expect((await t.app.inject({ method: 'PUT', url: '/ai/connections/openai', payload: { model: `m${i}` } })).statusCode).toBe(200)
      puts.push(performance.now() - s)
    }
    console.log(`ai-connections p95 GET ${p95(gets).toFixed(1)} ms, PUT ${p95(puts).toFixed(1)} ms`)
    expect(p95(gets)).toBeLessThan(100)
    expect(p95(puts)).toBeLessThan(150)
  })

  it('TC-A-2951 a provider that hangs answers unavailable within 10.5 s while GET /stocks stays quick', async () => {
    const hang = (async (_url: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))))) as typeof fetch
    const slow = await aiTestApp(undefined, { extra: { now: () => clock, aiProviders: aiProvidersFor({ aiProviders: 'real' }, hang) } })
    try {
      const started = performance.now()
      const pending = slow.app.inject({ method: 'PUT', url: '/ai/connections/anthropic', payload: { apiKey: KEY('ok'), model: 'm' } })
      const stocks: number[] = []
      for (let i = 0; i < 10; i++) {
        const s = performance.now()
        expect((await slow.app.inject({ method: 'GET', url: '/stocks' })).statusCode).toBe(200)
        stocks.push(performance.now() - s)
        await new Promise((r) => setTimeout(r, 100))
      }
      const res = await pending
      const took = performance.now() - started
      console.log(`ai-connections hanging provider answered in ${took.toFixed(0)} ms, GET /stocks p95 ${p95(stocks).toFixed(1)} ms`)
      expect(res.json().check.status).toBe('unavailable')
      expect(took).toBeGreaterThanOrEqual(9_900)
      expect(took).toBeLessThan(10_500)
      expect(p95(stocks)).toBeLessThan(200)
    } finally {
      await slow.cleanup()
    }
  }, 20_000)
})
