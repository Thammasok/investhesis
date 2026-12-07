import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildApp } from '../../app.ts'
import { supabaseIdentityResolver } from '../../auth/supabase-identity-resolver.ts'
import { loadConfig } from '../../config/env.ts'
import { createDb, type DbHandle } from '../../db/client.ts'
import { bearer, capturingStream, makeKeys, signTestToken, supabaseEnv, type TestKeys } from '../../../test/auth.ts'
import { testDatabaseUrl } from '../../../test/db.ts'

// TC-A-1850 and TC-A-1857 (ui-theme v1.0 T-005): the theme routes in supabase mode, and what reaches the log.
const SUB = '0192f0a0-0000-7000-8000-000000001850'
const OTHER = '0192f0a0-0000-7000-8000-000000001851'
const SENTINEL = 'sentinel-theme-xq7'
let app: FastifyInstance
let handle: DbHandle
let keys: TestKeys
const cap = capturingStream()

beforeAll(async () => {
  keys = await makeKeys()
  const config = loadConfig({ ...supabaseEnv, DATABASE_URL: testDatabaseUrl, LOG_LEVEL: 'trace' })
  handle = createDb(config)
  app = await buildApp({
    config,
    db: { ping: handle.ping, db: handle.db },
    resolveIdentity: supabaseIdentityResolver({ issuer: config.supabaseAuth?.issuer ?? '', audience: 'authenticated', keys: keys.keys }),
    logStream: cap.stream,
  })
})
afterAll(async () => {
  await handle.pool.query('delete from app.user_settings where user_id = any($1)', [[SUB, OTHER]])
  await app.close()
  await handle.close()
})

const rowCount = async () => Number((await handle.pool.query('select count(*) n from app.user_settings where user_id = any($1)', [[SUB, OTHER]])).rows[0].n)
const call = (method: 'GET' | 'PATCH', headers?: Record<string, string>, payload: unknown = { theme: 'dark' }) =>
  app.inject({ method, url: '/settings', ...(headers && { headers }), ...(method === 'PATCH' && { payload: payload as object }) })

describe('theme routes with supabase tokens', () => {
  it('TC-A-1850 every bad token is 401 with WWW-Authenticate and writes nothing; a valid token reads null then dark', async () => {
    const bad: (Record<string, string> | undefined)[] = [
      undefined,
      bearer('not.a.jwt'),
      bearer(await signTestToken(keys, { sub: SUB, exp: Math.floor(Date.now() / 1000) - 3600 })),
      bearer(await signTestToken(keys, { sub: SUB, aud: 'other' })),
    ]
    for (const method of ['GET', 'PATCH'] as const) {
      for (const headers of bad) {
        const res = await call(method, headers)
        expect([res.statusCode, res.json().code, res.headers['www-authenticate']]).toEqual([401, 'unauthenticated', 'Bearer'])
      }
    }
    expect(await rowCount()).toBe(0)

    const good = bearer(await signTestToken(keys, { sub: SUB }))
    const before = await call('GET', good)
    const saved = await call('PATCH', good)
    const after = await call('GET', good)

    expect([before.json().theme, saved.statusCode, after.json().theme]).toEqual([null, 200, 'dark'])
  })

  it('TC-A-1857 a theme save and a refused one log no body, value or token, and call nothing outside', async () => {
    const good = bearer(await signTestToken(keys, { sub: SUB }))
    const other = bearer(await signTestToken(keys, { sub: OTHER }))
    cap.lines.length = 0
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const httpSpies = [vi.spyOn(http, 'request'), vi.spyOn(http, 'get'), vi.spyOn(https, 'request'), vi.spyOn(https, 'get')]
    const connectSpy = vi.spyOn(net, 'connect')

    const ok = await call('PATCH', good, { theme: 'dark' })
    const bad = await call('PATCH', good, { theme: SENTINEL })
    const read = await call('GET', other)

    expect([ok.statusCode, bad.statusCode, read.statusCode]).toEqual([200, 400, 200])
    expect(fetchSpy).not.toHaveBeenCalled()
    for (const spy of httpSpies) expect(spy).not.toHaveBeenCalled()
    for (const c of connectSpy.mock.calls) expect(JSON.stringify(c[0])).toMatch(/54322/)
    vi.restoreAllMocks()
    const text = cap.lines.join('\n')
    expect(text).not.toContain(SENTINEL)
    expect(text).not.toMatch(/"theme"\s*:\s*"(light|dark|system)"/)
    expect(text).not.toContain(good.authorization.slice(7))
    expect(bad.json().requestId).toBeTruthy()
  })
})
