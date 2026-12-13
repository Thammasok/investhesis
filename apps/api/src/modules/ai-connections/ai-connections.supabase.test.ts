import type { FastifyInstance } from 'fastify'
import { errors, type JWTVerifyGetKey } from 'jose'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../../app.ts'
import { supabaseIdentityResolver } from '../../auth/supabase-identity-resolver.ts'
import { loadConfig } from '../../config/env.ts'
import { createDb, type DbHandle } from '../../db/client.ts'
import { SECRET_A, SENTINEL, fakeProviders } from '../../../test/ai.ts'
import { bearer, makeKeys, signTestToken, supabaseEnv, type TestKeys } from '../../../test/auth.ts'
import { testDatabaseUrl } from '../../../test/db.ts'

let app: FastifyInstance
let down: FastifyInstance
let handle: DbHandle
let keys: TestKeys
const SUB = '0192f0a0-0000-7000-8000-0000000029aa'
const OTHER = '0192f0a0-0000-7000-8000-0000000029bb'
let adapterCalls = 0

const env = { ...supabaseEnv, DATABASE_URL: testDatabaseUrl, AI_KEY_SECRET: SECRET_A.toString('base64'), AI_PROVIDERS: 'fake' }
const countingProviders = () => {
  const fake = fakeProviders()
  return Object.fromEntries(
    Object.entries(fake).map(([id, port]) => [id, { checkKey: async (i: Parameters<typeof port.checkKey>[0]) => (adapterCalls++, port.checkKey(i)) }]),
  ) as typeof fake
}
const build = (getKey: JWTVerifyGetKey) => {
  const config = loadConfig(env)
  return buildApp({
    config,
    db: { ping: handle.ping, db: handle.db },
    resolveIdentity: supabaseIdentityResolver({ issuer: config.supabaseAuth?.issuer ?? '', audience: 'authenticated', keys: getKey }),
    aiProviders: countingProviders(),
    logStream: { write() {} },
    now: () => new Date('2026-12-14T00:00:00Z'),
  })
}

beforeAll(async () => {
  keys = await makeKeys()
  handle = createDb(loadConfig(env))
  app = await build(keys.keys)
  down = await build(async () => {
    throw new errors.JWKSTimeout()
  })
})
afterAll(async () => {
  await handle.pool.query('delete from app.ai_connections where user_id = any($1)', [[SUB, OTHER]])
  await app.close()
  await down.close()
  await handle.close()
})

type Row = [string, string, unknown?]
const rows: Row[] = [
  ['GET', '/ai/connections'],
  ['PUT', '/ai/connections/anthropic', { apiKey: SENTINEL, model: 'claude-sonnet-5-5' }],
  ['POST', '/ai/connections/anthropic/check'],
  ['PUT', '/ai/active', { provider: 'anthropic' }],
  ['DELETE', '/ai/connections/anthropic'],
  ['GET', '/exports/backup.json'],
]
const send = (a: FastifyInstance, method: string, url: string, headers?: Record<string, string>, payload?: unknown) =>
  a.inject({ method: method as 'GET', url, ...(headers && { headers }), ...(payload !== undefined && { payload: payload as object }) })

describe('ai routes need an identity (TC-A-2928, TC-A-2935)', () => {
  it.each(rows)('TC-A-2935 %s %s answers 401 for no token, a bad one, an anon one, a wrong audience and an expired one', async (method, url, payload) => {
    const now = Math.floor(Date.now() / 1000)
    const bad = [
      undefined,
      bearer('not.a.jwt'),
      bearer(await signTestToken(keys, { role: 'anon' })),
      bearer(await signTestToken(keys, { aud: 'someone-else' })),
      bearer(await signTestToken(keys, { exp: now - 3600, iat: now - 7200 })),
    ]
    const before = adapterCalls
    for (const headers of bad) {
      const res = await send(app, method, url, headers, payload)
      expect([url, res.statusCode, res.json().code]).toEqual([url, 401, 'unauthenticated'])
      expect(res.headers['www-authenticate']).toBe('Bearer')
      expect(res.json().requestId).toBeTruthy()
      expect(res.payload).not.toContain(SENTINEL)
    }
    expect(adapterCalls).toBe(before)
  })

  it.each(rows)('TC-A-2935 %s %s answers 503 auth_unavailable when the key set is down', async (method, url, payload) => {
    const res = await send(down, method, url, bearer(await signTestToken(keys)), payload)
    expect([res.statusCode, res.json().code, res.headers['retry-after']]).toEqual([503, 'auth_unavailable', '5'])
  })

  it('TC-A-2935 the OpenAPI document declares bearerAuth on all five routes', async () => {
    const spec = (await send(app, 'GET', '/openapi.json')).json()
    const ops = [
      spec.paths['/ai/connections'].get,
      spec.paths['/ai/connections/{provider}'].put,
      spec.paths['/ai/connections/{provider}'].delete,
      spec.paths['/ai/connections/{provider}/check'].post,
      spec.paths['/ai/active'].put,
    ]
    expect(ops).toHaveLength(5)
    for (const op of ops) expect(JSON.stringify(op.security ?? spec.security)).toContain('bearerAuth')
  })

  it('TC-A-2928 PUT /ai/active with no token is 401 and changes nothing', async () => {
    const mine = bearer(await signTestToken(keys, { sub: SUB }))
    expect((await send(app, 'PUT', '/ai/connections/anthropic', mine, { apiKey: SENTINEL, model: 'm' })).statusCode).toBe(200)
    expect((await send(app, 'PUT', '/ai/connections/openai', mine, { apiKey: SENTINEL, model: 'm' })).statusCode).toBe(200)
    expect((await send(app, 'PUT', '/ai/active', undefined, { provider: 'openai' })).statusCode).toBe(401)
    const { rows: active } = await handle.pool.query('select provider from app.ai_connections where user_id = $1 and is_active', [SUB])
    expect(active).toEqual([{ provider: 'anthropic' }])
  })

  it('TC-A-2935 a valid token reads and writes only its own rows', async () => {
    const mine = bearer(await signTestToken(keys, { sub: SUB }))
    const theirs = bearer(await signTestToken(keys, { sub: OTHER }))
    const own = await send(app, 'GET', '/ai/connections', mine)
    expect(own.statusCode).toBe(200)
    expect(own.json().connections.map((c: { provider: string }) => c.provider)).toEqual(['anthropic', 'openai'])
    expect((await send(app, 'GET', '/ai/connections', theirs)).json()).toEqual({ available: true, connections: [] })
    expect((await send(app, 'POST', '/ai/connections/anthropic/check', theirs)).statusCode).toBe(404)
  })
})
