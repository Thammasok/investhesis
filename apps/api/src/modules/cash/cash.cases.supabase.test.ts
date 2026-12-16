import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../../app.ts'
import { supabaseIdentityResolver } from '../../auth/supabase-identity-resolver.ts'
import { loadConfig } from '../../config/env.ts'
import { createDb, type DbHandle } from '../../db/client.ts'
import { bearer, makeKeys, signTestToken, supabaseEnv, type TestKeys } from '../../../test/auth.ts'
import { testDatabaseUrl } from '../../../test/db.ts'

// Portfolio Cash v1.0 T-008: TC-A-3286, the five cash routes need a signed-in user (supabase mode, signed test tokens).
let app: FastifyInstance
let handle: DbHandle
let keys: TestKeys
const SUB = '0192f0a0-0000-7000-8000-0000000032aa'
const ID = '0192f0a0-0000-7000-8000-0000000032cc'
let portfolio = ''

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
  portfolio = (await handle.pool.query("insert into app.portfolios (user_id, name, name_key, currency) values ($1,'Auth','auth','USD') returning id", [SUB])).rows[0].id
})
afterAll(async () => {
  await handle.pool.query('delete from app.cash_entries where user_id = $1', [SUB])
  await handle.pool.query('delete from app.portfolios where user_id = $1', [SUB])
  await app.close()
  await handle.close()
})

describe('TC-A-3286 unauthenticated and bad tokens', () => {
  const deposit = { kind: 'deposit', date: '2026-01-01', currency: 'USD', amount: '10' }
  const rows = (): [string, string, unknown?][] => [
    ['GET', `/portfolios/${portfolio}/cash`],
    ['POST', `/portfolios/${portfolio}/cash`, deposit],
    ['PATCH', `/portfolios/${portfolio}/cash/${ID}`, { note: 'x' }],
    ['DELETE', `/portfolios/${portfolio}/cash/${ID}`],
    ['POST', `/portfolios/${portfolio}/cash/restore`, { entry: { ...deposit, id: ID } }],
  ]

  it('TC-A-3286 each of the five routes answers 401 with no token, a malformed token and an expired token', async () => {
    const expired = await signTestToken(keys, { sub: SUB, exp: Math.floor(Date.now() / 1000) - 3600 })
    for (const [method, url, payload] of rows()) {
      for (const [label, headers] of [['none', undefined], ['malformed', bearer('not.a.jwt')], ['expired', bearer(expired)]] as const) {
        const res = await app.inject({ method: method as 'GET', url, ...(headers && { headers }), ...(payload !== undefined && { payload: payload as object }) })
        expect([method, url, label, res.statusCode, res.headers['www-authenticate'], res.json().code, typeof res.json().requestId]).toEqual([method, url, label, 401, 'Bearer', 'unauthenticated', 'string'])
      }
    }
    expect((await handle.pool.query('select count(*)::int n from app.cash_entries where user_id = $1', [SUB])).rows[0].n).toBe(0)
  })

  it('TC-A-3286 a valid token reaches the route (the control for the refusals above)', async () => {
    const res = await app.inject({ method: 'GET', url: `/portfolios/${portfolio}/cash`, headers: bearer(await signTestToken(keys, { sub: SUB })) })

    expect(res.statusCode).toBe(200)
  })
})
