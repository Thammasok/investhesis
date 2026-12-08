import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../../app.ts'
import { supabaseIdentityResolver } from '../../auth/supabase-identity-resolver.ts'
import { loadConfig } from '../../config/env.ts'
import { createDb, type DbHandle } from '../../db/client.ts'
import { bearer, makeKeys, signTestToken, supabaseEnv, type TestKeys } from '../../../test/auth.ts'
import { testDatabaseUrl } from '../../../test/db.ts'

// Portfolio currency v1.1 T-008: TC-A-2025, the changed routes need a signed-in user (supabase mode).
let app: FastifyInstance
let handle: DbHandle
let keys: TestKeys
const SUB = '0192f0a0-0000-7000-8000-0000000020aa'
const ID = '0192f0a0-0000-7000-8000-0000000020cc'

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
  await handle.pool.query('delete from app.stocks where user_id = $1', [SUB])
  await handle.pool.query('delete from app.portfolios where user_id = $1', [SUB])
  await app.close()
  await handle.close()
})

const trade = { type: 'buy', date: '2026-01-01', shares: '1', price: '1', portfolioId: ID }
const rows: [string, string, unknown?][] = [
  ['POST', '/portfolios', { name: 'X', currency: 'USD' }],
  ['PATCH', `/portfolios/${ID}`, { currency: 'THB' }],
  ['POST', '/portfolios/restore', { entry: { id: ID, name: 'Z', description: null, currency: null, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' } }],
  ['POST', `/stocks/${ID}/transactions`, trade],
  ['POST', '/stocks', { ticker: 'AAA', market: 'US', exchange: 'NASDAQ', name: 'A', firstBuy: trade }],
]

describe('currency routes need an identity', () => {
  it.each(rows)('TC-A-2025 %s %s answers 401 with no token, a bad token and an anonymous-role token', async (method, url, payload) => {
    const anon = await signTestToken(keys, { sub: SUB, role: 'anon' })
    for (const headers of [undefined, bearer('not.a.jwt'), bearer(anon)]) {
      const res = await app.inject({ method: method as 'POST', url, ...(headers && { headers }), payload: payload as object })
      expect(res.statusCode).toBe(401)
      expect(res.json().code).toBe('unauthenticated')
      expect(res.headers['www-authenticate']).toBe('Bearer')
    }
    const { rows: found } = await handle.pool.query('select (select count(*) from app.portfolios where user_id = $1)::int p, (select count(*) from app.stocks where user_id = $1)::int s', [SUB])
    expect(found[0]).toEqual({ p: 0, s: 0 })
  })
})
