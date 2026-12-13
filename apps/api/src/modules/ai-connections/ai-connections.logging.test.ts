import { afterAll, describe, expect, it } from 'vitest'
import { aiProvidersFor } from '../../integrations/ai/index.ts'
import { newUserId } from '../../../test/db.ts'
import { aiTestApp, KEY, SECRET_B, SENTINEL, statusProvider } from '../../../test/ai.ts'

const logs: string[] = []
const stream = { write: (line: string) => void logs.push(line) }
const U = newUserId()
const apps: Awaited<ReturnType<typeof aiTestApp>>[] = []
afterAll(async () => {
  for (const a of apps) await a.cleanup()
})
const make = async (extra: Parameters<typeof aiTestApp>[1] = {}) => {
  const a = await aiTestApp(U, { ...extra, extra: { logStream: stream, ...extra.extra } })
  apps.push(a)
  return a
}
const body = { apiKey: SENTINEL, model: 'claude-sonnet-5-5' }

describe('ai connections: logs hold no secret on any path (TC-A-2942)', () => {
  it('TC-A-2942 save, check, 400, 429, unreadable key (500), throwing adapter and remove leave no sentinel', async () => {
    logs.length = 0
    let now = new Date('2026-12-14T10:00:00Z')
    const echo = (async () => new Response(`provider body ${SENTINEL} invalid x-api-key`, { status: 401 })) as typeof fetch
    const real = await make({ extra: { now: () => now, aiProviders: aiProvidersFor({ aiProviders: 'real' }, echo, { info: (o, m) => stream.write(JSON.stringify({ ...o, msg: m })) }) } })
    const headers = { authorization: 'Bearer BEARER-SENTINEL-2942' }
    const send = (app: typeof real.app, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
      app.inject({ method, url, headers, ...(payload !== undefined && { payload: payload as object }) })
    const out = [
      await send(real.app, 'PUT', '/ai/connections/anthropic', body),
      await send(real.app, 'POST', '/ai/connections/anthropic/check'),
      await send(real.app, 'PUT', '/ai/connections/openai', { apiKey: 'bad key with spaces', model: 'm' }),
    ]
    for (let i = 0; i < 12; i++) out.push(await send(real.app, 'POST', '/ai/connections/anthropic/check'))
    expect(out.some((r) => r.statusCode === 429)).toBe(true)
    now = new Date(now.getTime() + 120_000)
    // A row sealed under another secret is unreadable (500 ai_key_unreadable).
    const other = await make({ secret: SECRET_B, extra: { now: () => now, aiProviders: statusProvider('connected') } })
    await send(other.app, 'PUT', '/ai/connections/gemini', { apiKey: KEY('ok'), model: 'gemini-x' })
    out.push(await send(real.app, 'POST', '/ai/connections/gemini/check'))
    expect(out.at(-1)?.statusCode).toBe(500)
    const throwing = await make({ extra: { now: () => now, aiProviders: statusProvider('throw') } })
    out.push(await send(throwing.app, 'PUT', '/ai/connections/openai', body))
    out.push(await send(real.app, 'DELETE', '/ai/connections/anthropic'))

    const text = logs.join('\n')
    for (const bad of [SENTINEL, SENTINEL.slice(0, 10), SENTINEL.slice(8), 'provider body', 'invalid x-api-key', 'BEARER-SENTINEL-2942', 'bad key', 'boom']) {
      expect(text).not.toContain(bad)
    }
    for (const r of out) expect(r.body).not.toContain(SENTINEL)
    expect(out.filter((r) => r.statusCode >= 400).every((r) => Boolean(r.json().requestId))).toBe(true)
    const outbound = logs.filter((l) => l.includes('ai key check')).map((l) => JSON.parse(l) as Record<string, unknown>)
    expect(outbound.length).toBeGreaterThan(0)
    for (const line of outbound) {
      expect(Object.keys(line).filter((k) => !['level', 'time', 'pid', 'hostname', 'reqId', 'msg'].includes(k)).sort()).toEqual(['durationMs', 'provider', 'statusClass'])
    }
    expect(text).not.toContain('"where"')
  })
})
