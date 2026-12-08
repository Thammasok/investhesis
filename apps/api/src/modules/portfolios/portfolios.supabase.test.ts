import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../../app.ts'
import { supabaseIdentityResolver } from '../../auth/supabase-identity-resolver.ts'
import { loadConfig } from '../../config/env.ts'
import { createDb, type DbHandle } from '../../db/client.ts'
import { bearer, makeKeys, signTestToken, supabaseEnv, type TestKeys } from '../../../test/auth.ts'
import { testDatabaseUrl } from '../../../test/db.ts'

// Portfolios v1.0 T-004: every route needs a signed-in user.
let app: FastifyInstance
let handle: DbHandle
let keys: TestKeys
const SUB = '0192f0a0-0000-7000-8000-0000000019aa'
const ID = '0192f0a0-0000-7000-8000-0000000019cc'

beforeAll(async () => {
  keys = await makeKeys()
  const config = loadConfig({ ...supabaseEnv, DATABASE_URL: testDatabaseUrl, LOG_LEVEL: 'silent' })
  handle = createDb(config)
  app = await buildApp({
    config,
    db: { ping: handle.ping, db: handle.db },
    resolveIdentity: supabaseIdentityResolver({ issuer: config.supabaseAuth?.issuer ?? '', audience: 'authenticated', keys: keys.keys }),
  })
})
afterAll(async () => {
  await handle.pool.query('delete from app.portfolios where user_id = $1', [SUB])
  await app.close()
  await handle.close()
})

const rows: [string, string, unknown?][] = [
  ['GET', '/portfolios'],
  ['POST', '/portfolios', { currency: 'THB', name: 'X' }],
  ['PATCH', `/portfolios/${ID}`, { name: 'Y' }],
  ['DELETE', `/portfolios/${ID}`],
  ['POST', '/portfolios/restore', { entry: { id: ID, name: 'Z', description: null, currency: 'THB', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' } }],
  ['POST', `/portfolios/${ID}/move`, { to: SUB }],
]

describe('changed transaction routes need an identity', () => {
  it.each([
    ['GET', `/stocks/${ID}/transactions`],
    ['POST', `/stocks/${ID}/transactions`, { type: 'buy', date: '2026-01-01', shares: '1', price: '1', portfolioId: ID }],
    ['PATCH', `/stocks/${ID}/transactions/${ID}`, { portfolioId: ID }],
    ['DELETE', `/stocks/${ID}/transactions/${ID}`],
    ['POST', `/stocks/${ID}/transactions/restore`, { entry: {} }],
  ] as [string, string, unknown?][])('TC-A-1922 %s %s answers 401 without a token and with a bad one', async (method, url, payload) => {
    for (const headers of [undefined, bearer('not.a.jwt')]) {
      const res = await app.inject({ method: method as 'GET', url, ...(headers && { headers }), ...(payload !== undefined && { payload: payload as object }) })
      expect(res.statusCode).toBe(401)
      expect(res.headers['www-authenticate']).toBe('Bearer')
    }
  })
})

describe('portfolio routes need an identity', () => {
  it.each(rows)('TC-A-1964 %s %s answers 401 without a token and with a bad one', async (method, url, payload) => {
    const expired = await signTestToken(keys, { sub: SUB, exp: Math.floor(Date.now() / 1000) - 3600 })
    for (const headers of [undefined, bearer('not.a.jwt'), bearer(expired)]) {
      const res = await app.inject({ method: method as 'GET', url, ...(headers && { headers }), ...(payload !== undefined && { payload: payload as object }) })
      expect(res.statusCode).toBe(401)
      expect(res.json().code).toBe('unauthenticated')
    }
    const { rows: found } = await handle.pool.query('select count(*)::int n from app.portfolios where user_id = $1', [SUB])
    expect(found[0].n).toBe(0)
  })

  it('TC-A-1964 a valid token scopes by its subject', async () => {
    const headers = bearer(await signTestToken(keys, { sub: SUB }))
    const made = await app.inject({ method: 'POST', url: '/portfolios', headers, payload: { currency: 'THB', name: 'Mine' } })
    expect(made.statusCode).toBe(201)
    const list = await app.inject({ method: 'GET', url: '/portfolios', headers })
    expect(list.json().items.map((p: { name: string }) => p.name)).toEqual(['Mine'])
  })
})
