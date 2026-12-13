import { describe, expect, it, vi } from 'vitest'
import { fakeAdapter } from './fake.adapter.ts'
import { aiProvidersFor } from './index.ts'
import { loadConfig } from '../../config/env.ts'
import { baseEnv } from '../../../test/env.ts'

describe('fake ai adapter', () => {
  it('TC-U-2912 the last word of the key chooses the status, without fetch', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const port = fakeAdapter()
    const cases = [['ok', 'connected'], ['nomodel', 'model_not_found'], ['fail', 'key_refused'], ['limit', 'rate_limited'], ['down', 'unavailable']] as const
    for (const [word, status] of cases) expect(await port.checkKey({ apiKey: `fake-key-for-tests-${word}`, model: 'any' })).toBe(status)
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })

  it('TC-U-2938 case-insensitive, unknown word is connected, deterministic', async () => {
    const port = fakeAdapter()
    expect(await port.checkKey({ apiKey: 'fake-key-for-tests-OK', model: 'm' })).toBe('connected')
    expect(await port.checkKey({ apiKey: 'fake-key-for-tests-DOWN', model: 'm' })).toBe('unavailable')
    expect(await port.checkKey({ apiKey: 'fake-key-for-tests-banana', model: 'm' })).toBe('connected')
    expect(await port.checkKey({ apiKey: 'singleword-with-no-dash-ok'.replace(/-/g, ''), model: 'm' })).toBe('connected')
    expect(await port.checkKey({ apiKey: 'fake-key-for-tests-fail', model: 'm' })).toBe('key_refused')
  })
})

describe('aiProvidersFor', () => {
  it('TC-U-2912 config fake gives fakes for all three, with no fetch', async () => {
    const ports = aiProvidersFor(loadConfig({ ...baseEnv, AI_PROVIDERS: 'fake' }), (() => {
      throw new Error('fetch must not be called')
    }) as typeof fetch)
    expect(Object.keys(ports)).toEqual(['anthropic', 'openai', 'gemini'])
    for (const p of Object.values(ports)) expect(await p.checkKey({ apiKey: 'fake-key-for-tests-limit', model: 'm' })).toBe('rate_limited')
  })

  it('TC-U-2908 config real uses the injected fetch', async () => {
    const urls: string[] = []
    const fetchImpl = (async (u: string | URL | Request) => {
      urls.push(String(u))
      return new Response('{}', { status: 200 })
    }) as typeof fetch
    const ports = aiProvidersFor(loadConfig(baseEnv), fetchImpl)
    for (const p of Object.values(ports)) expect(await p.checkKey({ apiKey: 'K'.repeat(24), model: 'm' })).toBe('connected')
    expect(urls.map((u) => new URL(u).host)).toEqual(['api.anthropic.com', 'api.openai.com', 'generativelanguage.googleapis.com'])
  })
})
