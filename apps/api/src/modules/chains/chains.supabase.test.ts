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

describe('chains routes need an identity', () => {
  it('TC-U-921 the chain routes answer 401 without a token and with a bad one', async () => {
    for (const headers of [undefined, bearer('not.a.jwt'), bearer(await signTestToken(keys, { aud: 'anon' }))]) {
      const res = await app.inject({ method: 'PATCH', url: '/chains/0192f0a0-0000-7000-8000-000000000001', ...(headers && { headers }), payload: { name: 'B' } })
      expect(res.statusCode).toBe(401)
      expect(res.headers['www-authenticate']).toBe('Bearer')
      expect(res.json().code).toBe('unauthenticated')
    }
  })
})

const ID = '0192f0a0-0000-7000-8000-000000000001'
const ROUTES: [string, string, unknown][] = [
  ['GET', '/chains', undefined],
  ['POST', '/chains', { name: 'TC1326 NOWRITE' }],
  ['PATCH', `/chains/${ID}`, { name: 'TC1326 NOWRITE' }],
  ['DELETE', `/chains/${ID}`, undefined],
  ['POST', `/chains/${ID}/move`, { direction: 'up' }],
  ['POST', '/chains/restore', {}],
  ['POST', `/chains/${ID}/stocks`, { stockIds: [ID], position: null }],
  ['POST', `/chains/${ID}/stocks/remove`, { stockIds: [ID] }],
  ['PATCH', `/chains/${ID}/stocks/${ID}`, { position: null }],
  ['DELETE', `/chains/${ID}/stocks/${ID}`, undefined],
  ['POST', '/stocks', { ticker: 'TC1326', market: 'US', exchange: 'NYSE', name: 'x', chains: [{ name: 'TC1326 NOWRITE', position: null }] }],
  ['PATCH', `/stocks/${ID}`, { chains: [] }],
]

describe('TC-A-1326 every route of the slice needs an identity', () => {
  it.each(ROUTES)('TC-A-1326 %s %s answers 401 for every bad credential and writes nothing', async (method, url, payload) => {
    const expired = await signTestToken(keys, { exp: Math.floor(Date.now() / 1000) - 3600 })
    const wrongAudience = await signTestToken(keys, { aud: 'someone-else' })
    const anonymous = await signTestToken(keys, { aud: 'anon' })
    const written = () => handle.pool.query("select (select count(*) from app.chains where name like 'TC1326%') + (select count(*) from app.stocks where ticker like 'TC1326%') as n").then((r) => r.rows[0].n)
    const before = await written()

    for (const headers of [undefined, bearer('not.a.jwt'), bearer(expired), bearer(wrongAudience), bearer(anonymous)]) {
      const res = await app.inject({ method: method as 'GET', url, ...(headers && { headers }), ...(payload !== undefined && { payload: payload as object }) })
      expect(res.statusCode).toBe(401)
      expect(res.headers['www-authenticate']).toBe('Bearer')
      expect(res.json().code).toBe('unauthenticated')
    }

    expect(await written()).toBe(before)
  })

  it('TC-A-1326 a valid token passes authentication on every route', async () => {
    const token = await signTestToken(keys, { sub: '0192f0a0-0000-7000-8000-0000000012b1' })
    for (const [method, url, payload] of ROUTES) {
      const res = await app.inject({ method: method as 'GET', url, headers: bearer(token), ...(payload !== undefined && { payload: payload as object }) })
      expect(res.statusCode, `${method} ${url}`).not.toBe(401)
    }
    await handle.pool.query('delete from app.chains where user_id = $1', ['0192f0a0-0000-7000-8000-0000000012b1'])
    await handle.pool.query('delete from app.stocks where user_id = $1', ['0192f0a0-0000-7000-8000-0000000012b1'])
  })
})
