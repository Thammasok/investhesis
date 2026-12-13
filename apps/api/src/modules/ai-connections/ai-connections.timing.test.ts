import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { TestApp } from '../../../test/db.ts'
import { aiTestApp, KEY } from '../../../test/ai.ts'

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
})
