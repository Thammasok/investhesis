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

// TC-A-1006 and TC-A-1014 (i18n v2.0 T-008): the language routes in supabase mode.
const SUB = '0192f0a0-0000-7000-8000-000000001006'
let app: FastifyInstance
let handle: DbHandle
let keys: TestKeys
const cap = capturingStream()
const fault = { on: false }

beforeAll(async () => {
  keys = await makeKeys()
  const config = loadConfig({ ...supabaseEnv, DATABASE_URL: testDatabaseUrl, LOG_LEVEL: 'trace' })
  handle = createDb(config)
  const failing = new Proxy(handle.db, {
    get(target, prop, receiver) {
      if (fault.on && prop === 'insert') throw new Error('forced failure in settings')
      return Reflect.get(target, prop, receiver)
    },
  })
  app = await buildApp({
    config,
    db: { ping: handle.ping, db: failing },
    resolveIdentity: supabaseIdentityResolver({ issuer: config.supabaseAuth?.issuer ?? '', audience: 'authenticated', keys: keys.keys }),
    logStream: cap.stream,
  })
})
afterAll(async () => {
  await handle.pool.query('delete from app.user_settings where user_id = $1', [SUB])
  await app.close()
  await handle.close()
})

const rowCount = async () => Number((await handle.pool.query('select count(*) n from app.user_settings where user_id = $1', [SUB])).rows[0].n)
const call = (method: 'GET' | 'PATCH', headers?: Record<string, string>) =>
  app.inject({ method, url: '/settings', ...(headers && { headers }), ...(method === 'PATCH' && { payload: { language: 'th' } }) })

describe('language routes with supabase tokens', () => {
  it('TC-A-1006 every bad token is 401 with WWW-Authenticate and writes nothing; a valid token works', async () => {
    const bad: (Record<string, string> | undefined)[] = [
      undefined,
      bearer('not.a.jwt'),
      bearer(await signTestToken(keys, { sub: SUB, exp: Math.floor(Date.now() / 1000) - 3600 })),
      bearer(await signTestToken(keys, { sub: SUB, aud: 'other' })),
      bearer(await signTestToken(keys, { sub: SUB, role: 'anon', aud: 'anon' })),
    ]
    for (const method of ['GET', 'PATCH'] as const) {
      for (const headers of bad) {
        const res = await call(method, headers)
        expect([res.statusCode, res.json().code, res.headers['www-authenticate']]).toEqual([401, 'unauthenticated', 'Bearer'])
      }
    }
    expect(await rowCount()).toBe(0)

    const good = bearer(await signTestToken(keys, { sub: SUB }))
    const saved = await call('PATCH', good)
    const read = await call('GET', good)

    expect([saved.statusCode, read.statusCode, read.json().language]).toEqual([200, 200, 'th'])
  })

  it('TC-A-1014 no outbound call, no credential in the log, and a failed save keeps pg detail out of the log and the answer', async () => {
    const good = bearer(await signTestToken(keys, { sub: SUB }))
    await call('GET', good)
    cap.lines.length = 0
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const httpSpies = [vi.spyOn(http, 'request'), vi.spyOn(http, 'get'), vi.spyOn(https, 'request'), vi.spyOn(https, 'get')]
    const connectSpy = vi.spyOn(net, 'connect')

    const ok = await call('PATCH', good)
    const read = await call('GET', good)
    fault.on = true
    const failed = await call('PATCH', good)
    fault.on = false

    expect([ok.statusCode, read.statusCode, failed.statusCode]).toEqual([200, 200, 500])
    expect(fetchSpy).not.toHaveBeenCalled()
    for (const spy of httpSpies) expect(spy).not.toHaveBeenCalled()
    for (const c of connectSpy.mock.calls) expect(JSON.stringify(c[0])).toMatch(/54322/)
    vi.restoreAllMocks()
    const text = cap.lines.join('\n')
    expect(text).not.toContain(good.authorization.slice(7))
    expect(text).not.toMatch(/cookie":"[^[]/)
    expect(failed.payload).not.toMatch(/forced failure/)
  })
})
