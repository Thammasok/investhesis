import { spawnSync } from 'node:child_process'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AiCheckStatus, AiProvider } from '@investhesis/domain'
import { newUserId, type TestApp } from '../../../test/db.ts'
import { aiTestApp, KEY, SENTINEL } from '../../../test/ai.ts'
import type { AiProviderPort } from '../../integrations/ai/index.ts'

const U = newUserId()
const V = newUserId()
let t: TestApp
let appV: FastifyInstance
let clock = new Date('2026-12-14T10:00:00Z')
let verdict: AiCheckStatus | 'throw' | 'hang' = 'connected'
let release: (() => void) | undefined
const providers = (): Record<AiProvider, AiProviderPort> => {
  const port: AiProviderPort = {
    checkKey: async () => {
      if (verdict === 'throw') throw new Error('boom')
      if (verdict === 'hang') await new Promise<void>((r) => (release = r))
      return verdict === 'hang' ? 'connected' : verdict
    },
  }
  return { anthropic: port, openai: port, gemini: port }
}

beforeAll(async () => {
  t = await aiTestApp(U, { extra: { now: () => clock, aiProviders: providers() } })
  appV = await t.appFor(V)
})
afterAll(() => t.cleanup())

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE'
const call = (app: FastifyInstance, method: Method, url: string, payload?: unknown) =>
  app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const put = (provider: string, body: unknown, app: FastifyInstance = t.app) => call(app, 'PUT', `/ai/connections/${provider}`, body)
const rowsOf = async (user: string) =>
  (await t.handle.pool.query('select * from app.ai_connections where user_id = $1 order by provider', [user])).rows
const wipe = () => t.handle.pool.query('delete from app.ai_connections where user_id = any($1)', [[U, V]])
const tick = () => {
  clock = new Date(clock.getTime() + 61_000)
  verdict = 'connected'
}

describe('ai connections: more cases (TC-A-2926, 2930, 2933, 2938, 2948)', () => {
  it('TC-A-2926 a refused key is saved and flagged, then a good key repairs the same row', async () => {
    await wipe()
    tick()
    verdict = 'key_refused'
    const first = await put('openai', { apiKey: KEY('fail'), model: 'm1' })
    expect(first.statusCode).toBe(200)
    expect(first.json().check.status).toBe('key_refused')
    const [before] = await rowsOf(U)
    expect(before.check_status).toBe('key_refused')
    tick()
    const fixed = await put('openai', { apiKey: KEY('ok'), model: 'm1' })
    expect(fixed.json().check.status).toBe('connected')
    const after = await rowsOf(U)
    expect(after).toHaveLength(1)
    expect(after[0].id).toBe(before.id)
  })

  it('TC-A-2930 remove is idempotent, drops the active flag with the row and leaves other investors alone', async () => {
    await wipe()
    tick()
    await put('anthropic', { apiKey: SENTINEL, model: 'm' })
    await put('openai', { apiKey: KEY('ok'), model: 'm' })
    await put('anthropic', { apiKey: SENTINEL, model: 'm' }, appV)
    expect((await call(t.app, 'DELETE', '/ai/connections/openai')).statusCode).toBe(204)
    expect((await call(t.app, 'DELETE', '/ai/connections/openai')).statusCode).toBe(204)
    let list = (await call(t.app, 'GET', '/ai/connections')).json().connections
    expect(list.map((c: { provider: string; active: boolean }) => [c.provider, c.active])).toEqual([['anthropic', true]])
    expect((await call(t.app, 'DELETE', '/ai/connections/anthropic')).statusCode).toBe(204)
    list = (await call(t.app, 'GET', '/ai/connections')).json().connections
    expect(list).toEqual([])
    expect(await rowsOf(U)).toEqual([])
    const theirs = await rowsOf(V)
    expect(theirs).toHaveLength(1)
    expect(theirs[0].is_active).toBe(true)
  })

  it('TC-A-2933 the row is saved before the check: a hanging adapter leaves check_status and checked_at both null', async () => {
    await wipe()
    tick()
    verdict = 'hang'
    const pending = put('anthropic', { apiKey: KEY('ok'), model: 'm' })
    let rows: Awaited<ReturnType<typeof rowsOf>> = []
    for (let i = 0; i < 100 && rows.length === 0; i++) {
      await new Promise((r) => setTimeout(r, 20))
      rows = await rowsOf(U)
    }
    expect(rows).toHaveLength(1)
    expect([rows[0].check_status, rows[0].checked_at]).toEqual([null, null])
    expect((await call(t.app, 'GET', '/ai/connections')).json().connections[0].check).toBeNull()
    release?.()
    expect((await pending).json().check.status).toBe('connected')
    const [done] = await rowsOf(U)
    expect([done.check_status, done.checked_at === null]).toEqual(['connected', false])
  })

  it('TC-A-2933 a throwing adapter still fills both columns; a fault in the status update leaves both null', async () => {
    await wipe()
    tick()
    verdict = 'throw'
    expect((await put('anthropic', { apiKey: KEY('ok'), model: 'm' })).json().check.status).toBe('unavailable')
    const [row] = await rowsOf(U)
    expect([row.check_status, row.checked_at === null]).toEqual(['unavailable', false])

    await wipe()
    tick()
    const faulty = await aiTestApp(U, {
      extra: {
        now: () => clock,
        aiProviders: providers(),
        aiConnectionsRepo: {
          saveCheck: async () => {
            throw new Error('fault in update status')
          },
        },
      },
    })
    try {
      const res = await put('openai', { apiKey: KEY('ok'), model: 'm' }, faulty.app)
      expect(res.statusCode).toBe(500)
      expect(res.body).not.toContain('fault in update')
      const [saved] = await rowsOf(U)
      expect([saved.check_status, saved.checked_at]).toEqual([null, null])
      expect((await call(t.app, 'GET', '/ai/connections')).json().connections[0].check).toBeNull()
      tick()
      expect((await call(t.app, 'POST', '/ai/connections/openai/check')).json().check.status).toBe('connected')
    } finally {
      await faulty.cleanup()
    }
  })

  it('TC-A-2938 neither the key nor an 8-character slice of it is readable in any column', async () => {
    await wipe()
    tick()
    const sentinel = SENTINEL
    for (const [app, provider] of [[t.app, 'anthropic'], [t.app, 'openai'], [appV, 'anthropic'], [appV, 'gemini']] as const) {
      expect((await put(provider, { apiKey: sentinel, model: 'm' }, app)).statusCode).toBe(200)
    }
    const { rows } = await t.handle.pool.query('select c.*, c::text as whole from app.ai_connections c where user_id = any($1)', [[U, V]])
    expect(rows).toHaveLength(4)
    const slices = Array.from({ length: sentinel.length - 7 }, (_, i) => sentinel.slice(i, i + 8))
    for (const r of rows) {
      const bytes = r.key_ciphertext as Buffer
      expect(bytes).toHaveLength(sentinel.length + 16)
      expect(r.key_nonce).toHaveLength(12)
      expect(r.key_hint).toBe(sentinel.slice(-4))
      for (const s of slices) {
        expect(bytes.includes(Buffer.from(s))).toBe(false)
        expect(r.whole as string).not.toContain(s)
        expect((r.key_nonce as Buffer).includes(Buffer.from(s))).toBe(false)
      }
    }
    expect(new Set(rows.map((r) => (r.key_nonce as Buffer).toString('hex'))).size).toBe(4)
    expect(new Set(rows.map((r) => (r.key_ciphertext as Buffer).toString('hex'))).size).toBe(4)
    // A data-only dump, when the local database container can be reached; otherwise the column checks above stand.
    const dump = spawnSync(
      'docker',
      ['exec', 'supabase_db_investhesis', 'pg_dump', '-U', 'postgres', '--data-only', '--table=app.ai_connections', 'postgres'],
      { encoding: 'utf8' },
    )
    if (dump.status === 0 && dump.stdout.length > 0) {
      for (const s of slices) expect(dump.stdout).not.toContain(s)
    }
  })

  it('TC-A-2948 request shape errors answer a problem body, never 500, and write nothing', async () => {
    await wipe()
    tick()
    const send = (opts: { method: Method; url: string; payload?: string | Buffer; headers?: Record<string, string> }) =>
      t.app.inject(opts)
    const url = '/ai/connections/anthropic'
    const json = { 'content-type': 'application/json' }
    const results = [
      await send({ method: 'PUT', url }),
      await send({ method: 'PUT', url, payload: 'plain', headers: { 'content-type': 'text/plain' } }),
      await send({ method: 'PUT', url, payload: '{"apiKey":', headers: json }),
      await send({ method: 'PUT', url, payload: 'null', headers: json }),
      await send({ method: 'PUT', url, payload: JSON.stringify({ apiKey: 'a'.repeat(2 * 1024 * 1024), model: 'm' }), headers: json }),
    ]
    for (const r of results) {
      expect([400, 413, 415]).toContain(r.statusCode)
      expect(r.json().requestId).toBeTruthy()
    }
    expect(results[4]?.statusCode).toBe(413)
    expect(await rowsOf(U)).toEqual([])
    const near = await put('anthropic', { apiKey: 'k'.repeat(299), model: 'm' })
    expect(near.statusCode).toBe(200)
    const del = await send({ method: 'DELETE', url, payload: '{"x":1}', headers: json })
    expect(del.statusCode).toBeLessThan(500)
  })
})
