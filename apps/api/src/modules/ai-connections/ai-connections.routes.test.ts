import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newUserId, type TestApp } from '../../../test/db.ts'
import { aiTestApp, KEY, recordingProviders, SECRET_A, SECRET_B, SENTINEL, statusProvider } from '../../../test/ai.ts'
import { aiKeyAad, open } from '../../lib/secret-box.ts'
import { getActiveConnection } from './index.ts'

const U = newUserId()
const V = newUserId()
let t: TestApp
let appV: FastifyInstance
let clock = new Date('2026-12-14T10:00:00Z')
const rec = recordingProviders()

beforeAll(async () => {
  t = await aiTestApp(U, { extra: { now: () => clock, aiProviders: rec.providers } })
  appV = await t.appFor(V)
})
afterAll(() => t.cleanup())

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE'
const call = (app: FastifyInstance, method: Method, url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const put = (provider: string, body: unknown, app = t.app) => call(app, 'PUT', `/ai/connections/${provider}`, body)
const list = async (app = t.app) => (await call(app, 'GET', '/ai/connections')).json() as { available: boolean; connections: { provider: string; active: boolean }[] }
const wipe = () => t.handle.pool.query('delete from app.ai_connections where user_id = any($1)', [[U, V]])
const resetClock = () => {
  clock = new Date(clock.getTime() + 10 * 60_000)
}

describe('ai connections routes', () => {
  it('TC-A-2900 TC-A-2901 first save connects, activates and stores only sealed bytes', async () => {
    await wipe()
    const key = KEY('ok')
    const res = await put('anthropic', { apiKey: key, model: 'claude-sonnet-5-5' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({
      provider: 'anthropic',
      model: 'claude-sonnet-5-5',
      keyHint: '0-ok',
      active: true,
      check: { status: 'connected', checkedAt: clock.toISOString() },
    })
    expect(res.body).not.toContain('sk-test')
    const { rows } = await t.handle.pool.query('select * from app.ai_connections where user_id = $1', [U])
    const row = rows[0]
    expect(row.key_ciphertext.includes(Buffer.from(key))).toBe(false)
    expect(row.key_nonce).toHaveLength(12)
    expect(row.key_ciphertext).toHaveLength(key.length + 16)
    expect(row.key_hint).toBe(key.slice(-4))
    expect(open(SECRET_A, { ciphertext: row.key_ciphertext, nonce: row.key_nonce }, aiKeyAad(U, 'anthropic'))).toBe(key)
  })

  it('TC-A-2902 a failed check keeps the row and the active provider', async () => {
    resetClock()
    await put('openai', { apiKey: KEY('fail'), model: 'gpt-6.2-astra' }).then((r) => expect(r.json().check.status).toBe('key_refused'))
    resetClock()
    const down = await put('openai', { apiKey: KEY('down'), model: 'gpt-6.2-astra' })
    expect(down.json().check.status).toBe('unavailable')
    const { connections } = await list()
    expect(connections.map((c) => [c.provider, c.active])).toEqual([['anthropic', true], ['openai', false]])
  })

  it('TC-A-2903 TC-A-2924 model-only change keeps key bytes and re-checks with the old key', async () => {
    resetClock()
    const before = (await t.handle.pool.query('select key_ciphertext, key_nonce, key_hint from app.ai_connections where user_id = $1 and provider = $2', [U, 'anthropic'])).rows[0]
    const calls = rec.calls.length
    const res = await put('anthropic', { model: 'claude-opus-5-5' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ model: 'claude-opus-5-5', keyHint: '0-ok', active: true, check: { status: 'connected' } })
    const after = (await t.handle.pool.query('select key_ciphertext, key_nonce, key_hint from app.ai_connections where user_id = $1 and provider = $2', [U, 'anthropic'])).rows[0]
    expect(after).toEqual(before)
    expect(rec.calls.slice(calls)).toEqual([{ provider: 'anthropic', apiKey: KEY('ok'), model: 'claude-opus-5-5' }])
    const missing = await put('gemini', { model: 'gemini-3.8-flash' })
    expect(missing.statusCode).toBe(400)
    expect(missing.json()).toMatchObject({ code: 'api_key_required' })
    const next = await put('anthropic', { apiKey: KEY('limit'), model: 'claude-opus-5-5' })
    expect(next.json()).toMatchObject({ keyHint: '0000'.slice(0, 0) + KEY('limit').slice(-4), check: { status: 'rate_limited' } })
    const changed = (await t.handle.pool.query('select key_ciphertext, key_nonce from app.ai_connections where user_id = $1 and provider = $2', [U, 'anthropic'])).rows[0]
    expect(changed.key_nonce.equals(before.key_nonce)).toBe(false)
    expect(changed.key_ciphertext.equals(before.key_ciphertext)).toBe(false)
  })

  it('TC-A-2904 TC-A-2928 active switch and removal', async () => {
    resetClock()
    const sw = await call(t.app, 'PUT', '/ai/active', { provider: 'openai' })
    expect(sw.statusCode).toBe(200)
    expect(sw.json().connections.filter((c: { active: boolean }) => c.active).map((c: { provider: string }) => c.provider)).toEqual(['openai'])
    expect((await call(t.app, 'PUT', '/ai/active', { provider: 'openai' })).statusCode).toBe(200)
    for (const body of [{}, { provider: 'azure' }, { provider: 'openai', x: 1 }]) expect((await call(t.app, 'PUT', '/ai/active', body)).statusCode).toBe(400)
    expect((await call(t.app, 'DELETE', '/ai/connections/openai')).statusCode).toBe(204)
    expect((await list()).connections.some((c) => c.active)).toBe(false)
    expect((await call(t.app, 'DELETE', '/ai/connections/openai')).statusCode).toBe(204)
    const gem = await call(t.app, 'PUT', '/ai/active', { provider: 'gemini' })
    expect(gem.statusCode).toBe(404)
    expect(gem.json().code).toBe('not_found')
  })

  it('TC-A-2927 a new save is active only when the investor has no other connection', async () => {
    resetClock()
    await wipe()
    await put('openai', { apiKey: KEY('ok'), model: 'm1' })
    await put('anthropic', { apiKey: KEY('ok'), model: 'm1' })
    expect((await list()).connections.map((c) => [c.provider, c.active])).toEqual([['anthropic', false], ['openai', true]])
    await call(t.app, 'DELETE', '/ai/connections/openai')
    await put('gemini', { apiKey: KEY('ok'), model: 'm1' })
    expect((await list()).connections.map((c) => [c.provider, c.active])).toEqual([['anthropic', false], ['gemini', false]])
    await call(t.app, 'DELETE', '/ai/connections/anthropic')
    await call(t.app, 'DELETE', '/ai/connections/gemini')
    await put('gemini', { apiKey: KEY('ok'), model: 'm1' })
    expect((await list()).connections).toMatchObject([{ provider: 'gemini', active: true }])
  })

  it('TC-A-2925 replacing a key or model keeps position and creation time', async () => {
    resetClock()
    await wipe()
    await put('anthropic', { apiKey: KEY('fail'), model: 'm1' })
    await put('openai', { apiKey: KEY('ok'), model: 'm1' })
    const [a0] = (await call(t.app, 'GET', '/ai/connections')).json().connections
    await new Promise((r) => setTimeout(r, 5))
    const fixed = await put('anthropic', { apiKey: KEY('ok', 12), model: 'm1' })
    expect(fixed.json()).toMatchObject({ active: true, createdAt: a0.createdAt, check: { status: 'connected' } })
    expect(fixed.json().updatedAt > a0.updatedAt).toBe(true)
    await put('openai', { model: 'm2' })
    expect((await list()).connections.map((c) => [c.provider, c.active])).toEqual([['anthropic', true], ['openai', false]])
  })

  it('TC-A-2923 TC-A-2931 each status is saved with the clock and a check does not move createdAt', async () => {
    await wipe()
    const first = await put('anthropic', { apiKey: KEY('ok'), model: 'm' })
    for (const word of ['nomodel', 'fail', 'limit', 'down', 'ok']) {
      resetClock()
      const want = { nomodel: 'model_not_found', fail: 'key_refused', limit: 'rate_limited', down: 'unavailable', ok: 'connected' }[word]
      await put('anthropic', { apiKey: KEY(word), model: 'm' })
      const status = await call(t.app, 'POST', '/ai/connections/anthropic/check')
      expect(status.json().check).toEqual({ status: want, checkedAt: clock.toISOString() })
      expect(status.json().createdAt).toBe(first.json().createdAt)
    }
    expect((await call(t.app, 'POST', '/ai/connections/openai/check')).statusCode).toBe(404)
    expect((await call(t.app, 'POST', '/ai/connections/azure/check')).statusCode).toBe(400)
  })

  it('TC-A-2922 trims the key and strips models/ before saving and checking', async () => {
    await wipe()
    const calls = rec.calls.length
    const res = await put('gemini', { apiKey: `  ${SENTINEL}  `, model: 'models/gemini-x' })
    expect(res.json()).toMatchObject({ model: 'gemini-x', keyHint: SENTINEL.slice(-4) })
    expect(rec.calls.slice(calls)).toEqual([{ provider: 'gemini', apiKey: SENTINEL, model: 'gemini-x' }])
    const { rows } = await t.handle.pool.query('select model, key_version from app.ai_connections where user_id = $1', [U])
    expect(rows).toEqual([{ model: 'gemini-x', key_version: 1 }])
  })

  it('TC-A-2921 validation answers 400 with paths, uses no limiter token and calls no adapter', async () => {
    await wipe()
    const calls = rec.calls.length
    const bad: [unknown, string][] = [
      [{ apiKey: 'a'.repeat(19), model: 'm' }, 'apiKey'],
      [{ apiKey: 'a'.repeat(301), model: 'm' }, 'apiKey'],
      [{ apiKey: 'has space in the key 12345', model: 'm' }, 'apiKey'],
      [{ apiKey: null, model: 'm' }, 'apiKey'],
      [{ apiKey: KEY('ok'), model: 'has space' }, 'model'],
      [{ apiKey: KEY('ok'), model: '' }, 'model'],
      [{ apiKey: KEY('ok'), model: 'm', baseUrl: 'x' }, 'baseUrl'],
    ]
    for (let i = 0; i < 12; i++) {
      for (const [body, path] of bad) {
        const res = await put('anthropic', body)
        expect(res.statusCode).toBe(400)
        expect(res.json().errors.map((e: { path: string }) => e.path)).toContain(path)
      }
    }
    expect((await put('azure', { apiKey: KEY('ok'), model: 'm' })).json().errors[0].path).toBe('provider')
    expect((await put('anthropic', { apiKey: 'a'.repeat(20), model: 'm' })).statusCode).toBe(200)
    expect((await put('openai', { apiKey: 'b'.repeat(300), model: 'm' })).statusCode).toBe(200)
    expect(rec.calls.length - calls).toBe(2)
  })

  it('TC-A-2906 TC-A-2936 another investor sees and changes nothing of mine', async () => {
    await wipe()
    resetClock()
    await put('anthropic', { apiKey: KEY('ok'), model: 'm' })
    expect((await list(appV)).connections).toEqual([])
    expect((await call(appV, 'POST', '/ai/connections/anthropic/check')).statusCode).toBe(404)
    expect((await call(appV, 'PUT', '/ai/active', { provider: 'anthropic' })).statusCode).toBe(404)
    expect((await put('anthropic', { apiKey: KEY('fail'), model: 'mv' }, appV)).json()).toMatchObject({ active: true, check: { status: 'key_refused' } })
    expect((await call(appV, 'DELETE', '/ai/connections/anthropic')).statusCode).toBe(204)
    expect((await list()).connections).toMatchObject([{ provider: 'anthropic', model: 'm', active: true, check: { status: 'connected' } }])
  })

  it('TC-A-2937 a ciphertext copied to another investor or provider does not open', async () => {
    await wipe()
    await put('anthropic', { apiKey: KEY('ok'), model: 'm' })
    await put('openai', { apiKey: KEY('ok'), model: 'm' })
    const a = (await t.handle.pool.query("select key_ciphertext, key_nonce from app.ai_connections where user_id = $1 and provider = 'anthropic'", [U])).rows[0]
    await t.handle.pool.query("update app.ai_connections set key_ciphertext = $2, key_nonce = $3 where user_id = $1 and provider = 'openai'", [U, a.key_ciphertext, a.key_nonce])
    await t.handle.pool.query(
      "insert into app.ai_connections (user_id, provider, model, key_ciphertext, key_nonce, key_hint) values ($1, 'anthropic', 'm', $2, $3, 'abcd')",
      [V, a.key_ciphertext, a.key_nonce],
    )
    const calls = rec.calls.length
    for (const [app, p] of [[t.app, 'openai'], [appV, 'anthropic']] as const) {
      const res = await call(app, 'POST', `/ai/connections/${p}/check`)
      expect(res.statusCode).toBe(500)
      expect(res.json().code).toBe('ai_key_unreadable')
    }
    expect(rec.calls.length).toBe(calls)
  })

  it('TC-A-2909 TC-A-2941 getActiveConnection returns the key of the active row or null', async () => {
    await wipe()
    const deps = { db: t.handle.db, config: { aiKeySecret: SECRET_A } }
    expect(await getActiveConnection(deps, U)).toBeNull()
    await put('anthropic', { apiKey: KEY('ok'), model: 'm1' })
    expect(await getActiveConnection(deps, U)).toEqual({ provider: 'anthropic', model: 'm1', apiKey: KEY('ok') })
    expect(await getActiveConnection(deps, V)).toBeNull()
    await call(t.app, 'DELETE', '/ai/connections/anthropic')
    expect(await getActiveConnection(deps, U)).toBeNull()
  })

  it('TC-A-2908 TC-A-2940 a key sealed under another secret is unreadable, and re-entering it repairs the row', async () => {
    await wipe()
    await put('anthropic', { apiKey: KEY('ok'), model: 'm' })
    const other = await aiTestApp(U, { secret: SECRET_B })
    try {
      const res = await call(other.app, 'POST', '/ai/connections/anthropic/check')
      expect(res.statusCode).toBe(500)
      expect(res.json()).toMatchObject({ code: 'ai_key_unreadable' })
      expect(Object.keys(res.json()).sort()).toEqual(['code', 'detail', 'requestId', 'status', 'title', 'type'])
      expect((await put('anthropic', { model: 'm2' }, other.app)).statusCode).toBe(500)
      expect((await list(other.app)).connections).toMatchObject([{ keyHint: '0-ok' }])
      await expect(getActiveConnection({ db: other.handle.db, config: { aiKeySecret: SECRET_B } }, U)).rejects.toMatchObject({ code: 'ai_key_unreadable' })
      expect((await put('anthropic', { apiKey: KEY('ok', 11), model: 'm' }, other.app)).json().check.status).toBe('connected')
    } finally {
      await other.cleanup()
    }
  })

  it('TC-A-2907 TC-A-2939 without a server secret GET is unavailable, writes are 503, delete still works', async () => {
    await wipe()
    await put('anthropic', { apiKey: KEY('ok'), model: 'm' })
    const bare = await aiTestApp(U, { secret: null })
    try {
      const got = await call(bare.app, 'GET', '/ai/connections')
      expect(got.statusCode).toBe(200)
      expect(got.json()).toEqual({ available: false, connections: [] })
      for (const [m, url, body] of [['PUT', '/ai/connections/anthropic', { apiKey: KEY('ok'), model: 'm' }], ['POST', '/ai/connections/anthropic/check'], ['PUT', '/ai/active', { provider: 'anthropic' }]] as const) {
        const res = await call(bare.app, m, url, body)
        expect([res.statusCode, res.json().code]).toEqual([503, 'ai_unavailable'])
      }
      // R-3: nothing is decrypted to remove a row, so DELETE is allowed without the secret.
      expect((await call(bare.app, 'DELETE', '/ai/connections/anthropic')).statusCode).toBe(204)
      expect((await call(bare.app, 'GET', '/stocks')).statusCode).toBe(200)
    } finally {
      await bare.cleanup()
    }
  })

  it('TC-A-2932 a throwing adapter is an unavailable check, the key stays saved, nothing leaks', async () => {
    await wipe()
    const bad = await aiTestApp(U, { extra: { aiProviders: statusProvider('throw'), now: () => clock } })
    try {
      const res = await put('anthropic', { apiKey: SENTINEL, model: 'm' }, bad.app)
      expect(res.statusCode).toBe(200)
      expect(res.json().check.status).toBe('unavailable')
      expect(res.body).not.toContain('boom')
      expect((await call(bad.app, 'POST', '/ai/connections/anthropic/check')).json().check.status).toBe('unavailable')
    } finally {
      await bad.cleanup()
    }
  })

  it('TC-A-2929 a fault between clear and set leaves the previous active provider', async () => {
    await wipe()
    await put('anthropic', { apiKey: KEY('ok'), model: 'm' })
    await put('openai', { apiKey: KEY('ok'), model: 'm' })
    const faulty = await aiTestApp(U, {
      extra: {
        aiConnectionsRepo: {
          setActive: async (tx, userId, provider) => {
            const { setActive } = await import('./ai-connections.repository.ts')
            await setActive(tx, userId, provider)
            throw new Error('fault after set')
          },
        },
      },
    })
    try {
      expect((await call(faulty.app, 'PUT', '/ai/active', { provider: 'openai' })).statusCode).toBe(500)
      expect((await list()).connections.filter((c) => c.active).map((c) => c.provider)).toEqual(['anthropic'])
    } finally {
      await faulty.cleanup()
    }
    resetClock()
    await put('anthropic', { apiKey: KEY('ok'), model: 'm' })
    await put('openai', { apiKey: KEY('ok'), model: 'm' })
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => call(t.app, 'PUT', '/ai/active', { provider: i % 2 ? 'openai' : 'anthropic' })))
    expect(results.map((r) => r.statusCode)).toEqual(Array(10).fill(200))
    expect((await list()).connections.filter((c) => c.active)).toHaveLength(1)
  })

  it('TC-A-2947 parallel first saves leave one row and one active connection', async () => {
    await wipe()
    resetClock()
    const res = await Promise.all(Array.from({ length: 5 }, (_, i) => put('anthropic', { apiKey: KEY('ok', 10 + i), model: `m${i}` })))
    expect(res.map((r) => r.statusCode)).toEqual(Array(5).fill(200))
    const { rows } = await t.handle.pool.query('select is_active from app.ai_connections where user_id = $1', [U])
    expect(rows).toEqual([{ is_active: true }])
  })

  it('TC-A-2905 TC-A-2934 saves and re-checks both use the limiter; 400s, reads and deletes do not', async () => {
    await wipe()
    const other = await aiTestApp(newUserId(), { extra: { now: () => clock, aiProviders: rec.providers } })
    try {
      clock = new Date('2027-01-01T00:00:00Z')
      const start = clock
      await put('anthropic', { apiKey: KEY('ok'), model: 'm' }, other.app)
      for (let i = 1; i < 10; i++) {
        clock = new Date(start.getTime() + i * 3_000)
        const res = i % 2 ? await call(other.app, 'POST', '/ai/connections/anthropic/check') : await put('anthropic', { model: 'm' }, other.app)
        expect(res.statusCode).toBe(200)
      }
      await put('anthropic', { apiKey: 'short', model: 'm' }, other.app)
      await call(other.app, 'GET', '/ai/connections')
      await call(other.app, 'PUT', '/ai/active', { provider: 'anthropic' })
      const limited = await call(other.app, 'POST', '/ai/connections/anthropic/check')
      expect(limited.statusCode).toBe(429)
      expect(limited.json()).toMatchObject({ code: 'too_many_checks', requestId: expect.any(String) })
      expect(Number(limited.headers['retry-after'])).toBeGreaterThanOrEqual(1)
      expect(Number(limited.headers['retry-after'])).toBeLessThanOrEqual(60)
      expect((await call(other.app, 'DELETE', '/ai/connections/anthropic')).statusCode).toBe(204)
      clock = new Date(start.getTime() + 61_000)
      expect((await put('anthropic', { apiKey: KEY('ok'), model: 'm' }, other.app)).statusCode).toBe(200)
    } finally {
      await other.cleanup()
    }
  })

  it('TC-A-2920 the list is in card order and has exactly the documented fields', async () => {
    await wipe()
    resetClock()
    await put('gemini', { apiKey: KEY('ok'), model: 'g' })
    await put('anthropic', { apiKey: KEY('ok'), model: 'a' })
    const body = await list()
    expect(body.available).toBe(true)
    expect(body.connections.map((c) => c.provider)).toEqual(['anthropic', 'gemini'])
    expect(Object.keys(body.connections[0] as object).sort()).toEqual(['active', 'check', 'createdAt', 'keyHint', 'model', 'provider', 'updatedAt'])
  })

  it('TC-A-2935 every route needs a token (OpenAPI declares bearerAuth)', async () => {
    const spec = (await call(t.app, 'GET', '/openapi.json')).json()
    const ops = [['/ai/connections', 'get'], ['/ai/connections/{provider}', 'put'], ['/ai/connections/{provider}/check', 'post'], ['/ai/active', 'put'], ['/ai/connections/{provider}', 'delete']] as const
    for (const [path, method] of ops) expect(spec.paths[path][method].security).toEqual([{ bearerAuth: [] }])
  })
})
