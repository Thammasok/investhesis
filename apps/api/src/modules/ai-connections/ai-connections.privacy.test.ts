import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { TestApp } from '../../../test/db.ts'
import { aiTestApp, KEY, SECRET_A, SENTINEL, statusProvider } from '../../../test/ai.ts'
import { aiProvidersFor } from '../../integrations/ai/index.ts'

const logs: string[] = []
const requests: { url: string; headers: Record<string, string>; body: unknown }[] = []
let t: TestApp
let nextStatus = 200
const spy = (async (url: string | URL | Request, init?: RequestInit) => {
  requests.push({ url: String(url), headers: Object.fromEntries(new Headers(init?.headers).entries()), body: init?.body ?? null })
  return new Response(`provider echoes ${SENTINEL} invalid x-api-key`, { status: nextStatus })
}) as typeof fetch

beforeAll(async () => {
  t = await aiTestApp(undefined, {
    extra: { logStream: { write: (line: string) => void logs.push(line) }, aiProviders: aiProvidersFor({ aiProviders: 'real' }, spy) },
  })
})
afterAll(() => t.cleanup())

const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
  t.app.inject({ method, url, headers: { authorization: 'Bearer BEARER-SENTINEL' }, ...(payload !== undefined && { payload: payload as object }) })

describe('ai connections: nothing secret leaves', () => {
  it('TC-A-2910 TC-A-2942 TC-A-2943 no log line or problem body holds the key, a slice, provider text or the token', async () => {
    logs.length = 0
    const out = [
      await call('PUT', '/ai/connections/anthropic', { apiKey: SENTINEL, model: 'claude-sonnet-5-5' }),
      await call('POST', '/ai/connections/anthropic/check'),
      await call('PUT', '/ai/connections/openai', { apiKey: 'bad key with spaces inside', model: 'm' }),
      await call('PUT', '/ai/connections/azure', { apiKey: SENTINEL, model: 'm' }),
      await call('DELETE', '/ai/connections/anthropic'),
    ]
    nextStatus = 401
    out.push(await call('PUT', '/ai/connections/gemini', { apiKey: SENTINEL, model: 'gemini-x' }))
    nextStatus = 200
    expect(out.map((r) => r.statusCode)).toEqual([200, 200, 400, 400, 204, 200])
    const text = logs.join('\n')
    for (const bad of [SENTINEL, SENTINEL.slice(0, 10), 'bad key', 'echoes', 'BEARER-SENTINEL', 'invalid x-api-key']) expect(text).not.toContain(bad)
    for (const r of out) {
      expect(r.body).not.toContain(SENTINEL)
      expect(r.body).not.toContain('echoes')
    }
    expect(out[2]?.json().errors.map((e: { path: string }) => e.path)).toContain('apiKey')
    expect(out[2]?.body).not.toContain('bad key')
    expect(logs.filter((l) => l.includes('"statusCode"')).length).toBeGreaterThanOrEqual(5)
  })

  it('TC-A-2945 TC-A-2946 one request per accepted save or check, to the provider host, key in one header only', async () => {
    requests.length = 0
    await call('PUT', '/ai/connections/anthropic', { apiKey: SENTINEL, model: 'm1' })
    await call('PUT', '/ai/connections/openai', { apiKey: SENTINEL, model: 'm1' })
    await call('PUT', '/ai/connections/gemini', { apiKey: SENTINEL, model: 'm1' })
    await call('POST', '/ai/connections/gemini/check')
    expect(requests).toHaveLength(4)
    const hosts = requests.map((r) => new URL(r.url).host)
    expect(hosts).toEqual(['api.anthropic.com', 'api.openai.com', 'generativelanguage.googleapis.com', 'generativelanguage.googleapis.com'])
    for (const r of requests) {
      expect(r.url.startsWith('https://')).toBe(true)
      expect(r.url).not.toContain(SENTINEL)
      expect(r.body).toBeNull()
      expect(Object.entries(r.headers).filter(([, v]) => v.includes(SENTINEL))).toHaveLength(1)
    }
    requests.length = 0
    await call('GET', '/ai/connections')
    await call('PUT', '/ai/active', { provider: 'openai' })
    await call('PUT', '/ai/connections/openai', { apiKey: 'x', model: 'm' })
    await call('DELETE', '/ai/connections/openai')
    expect(requests).toHaveLength(0)
  })

  it('TC-A-2944 the backup carries nothing of the connections', async () => {
    await call('PUT', '/ai/connections/anthropic', { apiKey: KEY('ok'), model: 'm' }).catch(() => undefined)
    const json = (await call('GET', '/exports/backup.json')).body
    const csv = (await call('GET', '/exports/backup.csv')).body
    for (const text of [json, csv]) for (const word of ['apiKey', 'ciphertext', 'nonce', 'keyHint', 'sk-test', SENTINEL]) expect(text).not.toContain(word)
  })

  it('TC-A-2932 a provider that throws never surfaces its message', async () => {
    const res = await aiTestApp(undefined, { extra: { aiProviders: statusProvider('throw') } })
    try {
      const r = await res.app.inject({ method: 'PUT', url: '/ai/connections/openai', payload: { apiKey: SENTINEL, model: 'm' } })
      expect([r.statusCode, r.json().check.status]).toEqual([200, 'unavailable'])
      expect(r.body).not.toContain('boom')
    } finally {
      await res.cleanup()
    }
    expect(SECRET_A.length).toBe(32)
  })
})
