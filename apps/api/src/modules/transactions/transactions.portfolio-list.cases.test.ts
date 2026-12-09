import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../../app.ts'
import { supabaseIdentityResolver } from '../../auth/supabase-identity-resolver.ts'
import { loadConfig } from '../../config/env.ts'
import { createDb, type DbHandle } from '../../db/client.ts'
import { bearer, makeKeys, signTestToken, supabaseEnv, type TestKeys } from '../../../test/auth.ts'
import { buildTestApp, newUserId, testDatabaseUrl, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

// TC-A-2200 (401 in supabase mode), TC-A-2201 (no database) and TC-A-2202 (portfolios of one user stay apart).
const ID = '0192f0a0-0000-7000-8000-0000000022cc'
const SUB = '0192f0a0-0000-7000-8000-0000000022aa'

describe('GET /portfolios/{id}/transactions needs an identity', () => {
  let app: FastifyInstance
  let handle: DbHandle
  let keys: TestKeys
  const logs: string[] = []
  beforeAll(async () => {
    keys = await makeKeys()
    const config = loadConfig({ ...supabaseEnv, DATABASE_URL: testDatabaseUrl, LOG_LEVEL: 'trace' })
    handle = createDb(config)
    app = await buildApp({
      config,
      db: { ping: handle.ping, db: handle.db },
      resolveIdentity: supabaseIdentityResolver({ issuer: config.supabaseAuth?.issuer ?? '', audience: 'authenticated', keys: keys.keys }),
      logStream: { write: (line: string) => void logs.push(line) },
    })
  })
  afterAll(async () => {
    await app.close()
    await handle.close()
  })

  it('TC-A-2200 answers 401 without a token, with a bad one, an expired one, a wrong audience and an anonymous one', async () => {
    const expired = await signTestToken(keys, { sub: SUB, exp: Math.floor(Date.now() / 1000) - 3600 })
    const wrongAud = await signTestToken(keys, { sub: SUB, aud: 'other' })
    for (const headers of [undefined, bearer('not.a.jwt'), bearer(expired), bearer(wrongAud), bearer(await signTestToken(keys, { aud: 'anon' }))]) {
      const res = await app.inject({ method: 'GET', url: `/portfolios/${ID}/transactions`, ...(headers && { headers }) })
      expect(res.statusCode).toBe(401)
      expect(res.headers['www-authenticate']).toBe('Bearer')
      expect(res.json().code).toBe('unauthenticated')
      expect(res.json().requestId).toBeTruthy()
    }
  })
})

describe('GET /portfolios/{id}/transactions without a database', () => {
  it('TC-A-2201 answers 503 db_unavailable with a request id', async () => {
    const config = loadConfig({ ...supabaseEnv, AUTH_MODE: 'mock', MOCK_USER_ID: SUB, DATABASE_URL: testDatabaseUrl })
    const app = await buildApp({ config, resolveIdentity: async () => ({ userId: SUB, email: undefined, displayName: undefined }), logStream: { write: () => {} } })
    const res = await app.inject({ method: 'GET', url: `/portfolios/${ID}/transactions` })
    expect(res.statusCode).toBe(503)
    expect(res.json().code).toBe('db_unavailable')
    expect(res.json().requestId).toBeTruthy()
    await app.close()
  })
})

describe('GET /portfolios/{id}/transactions with two portfolios of one user', () => {
  let t: TestApp
  const U = newUserId()
  beforeAll(async () => {
    t = await buildTestApp(U)
  })
  afterAll(() => t.cleanup())

  it('TC-A-2202 each list holds its own trades and the counts add up', async () => {
    const pool = t.handle.pool
    const pf = async (name: string) =>
      (await pool.query("insert into app.portfolios (user_id, name, name_key, currency) values ($1,$2,$3,'USD') returning id", [U, name, name.toLowerCase()])).rows[0].id as string
    const a = await pf('A2202')
    const b = await pf('B2202')
    const s1 = await seedStock(t.handle, U, 'S1X2202')
    const s2 = await seedStock(t.handle, U, 'S2X2202')
    const put = (stock: string, portfolio: string, day: string) =>
      pool.query(
        `insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency)
         values ($1,$2,$3,'buy',$4,'1','1','USD')`,
        [U, stock, portfolio, day],
      )
    for (const [stock, portfolio, day] of [[s1, a, '2026-01-01'], [s2, a, '2026-01-02'], [s1, b, '2026-01-03'], [s2, b, '2026-01-04'], [s2, b, '2026-01-05']] as const) await put(stock, portfolio, day)
    const [ra, rb] = await Promise.all([a, b].map((id) => t.app.inject({ method: 'GET', url: `/portfolios/${id}/transactions` })))
    const la = ra!.json().transactions as { portfolioId?: string; date: string }[]
    const lb = rb!.json().transactions as { date: string }[]
    expect(la.map((x) => x.date)).toEqual(['2026-01-02', '2026-01-01'])
    expect(lb.map((x) => x.date)).toEqual(['2026-01-05', '2026-01-04', '2026-01-03'])
    expect(la.length + lb.length).toBe(5)
  })
})
