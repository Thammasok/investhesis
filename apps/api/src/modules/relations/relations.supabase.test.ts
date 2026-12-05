import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../../app.ts'
import { supabaseIdentityResolver } from '../../auth/supabase-identity-resolver.ts'
import { loadConfig } from '../../config/env.ts'
import { createDb, type DbHandle } from '../../db/client.ts'
import { bearer, makeKeys, signTestToken, supabaseEnv, type TestKeys } from '../../../test/auth.ts'
import { testDatabaseUrl } from '../../../test/db.ts'

let app: FastifyInstance
let handle: DbHandle
let keys: TestKeys

beforeAll(async () => {
  keys = await makeKeys()
  const config = loadConfig({ ...supabaseEnv, DATABASE_URL: testDatabaseUrl })
  handle = createDb(config)
  app = await buildApp({
    config,
    db: { ping: handle.ping, db: handle.db },
    resolveIdentity: supabaseIdentityResolver({ issuer: config.supabaseAuth?.issuer ?? '', audience: 'authenticated', keys: keys.keys }),
    logStream: { write() {} },
  })
})
afterAll(async () => {
  await app.close()
  await handle.close()
})

const ID = '0192f0a0-0000-7000-8000-000000000001'
const ROUTES: [string, string, unknown][] = [
  ['GET', `/stocks/${ID}/relations`, undefined],
  ['GET', '/relations', undefined],
  ['GET', '/outside-companies', undefined],
  ['POST', '/relations', { kind: 'supplies', from: { newCompany: { name: 'TC-SR-NOWRITE' } }, to: { stockId: ID } }],
  ['PATCH', `/relations/${ID}`, { note: 'x' }],
  ['DELETE', `/relations/${ID}`, undefined],
  ['POST', '/relations/restore', { snapshot: { relations: [], companies: [] } }],
  ['PATCH', `/outside-companies/${ID}`, { note: 'x' }],
  ['POST', `/outside-companies/${ID}/link`, { stockId: ID }],
]

describe('every relations route needs an identity', () => {
  it.each(ROUTES)('TC-A-1500 %s %s answers 401 for every bad credential and writes nothing', async (method, url, payload) => {
    const expired = await signTestToken(keys, { exp: Math.floor(Date.now() / 1000) - 3600 })
    const wrongAudience = await signTestToken(keys, { aud: 'someone-else' })
    const anonymous = await signTestToken(keys, { aud: 'anon' })
    for (const headers of [undefined, bearer('not.a.jwt'), bearer(expired), bearer(wrongAudience), bearer(anonymous)]) {
      const res = await app.inject({ method: method as 'GET', url, ...(headers && { headers }), ...(payload !== undefined && { payload: payload as object }) })
      expect(res.statusCode).toBe(401)
      expect(res.headers['www-authenticate']).toBe('Bearer')
      expect(res.json().code).toBe('unauthenticated')
    }
    expect((await handle.pool.query("select count(*)::int n from app.outside_companies where name = 'TC-SR-NOWRITE'")).rows[0].n).toBe(0)
  })

  it('TC-A-1500 a valid token passes authentication on every route', async () => {
    const token = await signTestToken(keys, { sub: '0192f0a0-0000-7000-8000-0000000015b1' })
    for (const [method, url, payload] of ROUTES) {
      const res = await app.inject({ method: method as 'GET', url, headers: bearer(token), ...(payload !== undefined && { payload: payload as object }) })
      expect(res.statusCode, `${method} ${url}`).not.toBe(401)
    }
  })
})
