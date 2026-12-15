import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../../app.ts'
import { supabaseIdentityResolver } from '../../auth/supabase-identity-resolver.ts'
import { loadConfig } from '../../config/env.ts'
import { createDb, type DbHandle } from '../../db/client.ts'
import { bearer, makeKeys, signTestToken, supabaseEnv, type TestKeys } from '../../../test/auth.ts'
import { mainPortfolio, testDatabaseUrl } from '../../../test/db.ts'
import { fundFor, seedStock } from '../../../test/seed.ts'

// TC-A-1600 and TC-A-1649: the transaction routes need a signed-in user; TC-A-1646: no value reaches a log line.
let app: FastifyInstance
let handle: DbHandle
let keys: TestKeys
const logs: string[] = []
const SUB = '0192f0a0-0000-7000-8000-0000000016aa'
const ID = '0192f0a0-0000-7000-8000-0000000016cc'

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
  await handle.pool.query('delete from app.stocks where user_id = $1', [SUB])
  await handle.pool.query('delete from app.cash_entries where user_id = $1', [SUB])
  await handle.pool.query('delete from app.portfolios where user_id = $1', [SUB])
  await app.close()
  await handle.close()
})

const entry = { type: 'buy', date: '2026-01-10', shares: '1', price: '1' }
const rows: [string, string, unknown?][] = [
  ['GET', `/stocks/${ID}/transactions`],
  ['POST', `/stocks/${ID}/transactions`, entry],
  ['PATCH', `/stocks/${ID}/transactions/${ID}`, { shares: '2' }],
  ['DELETE', `/stocks/${ID}/transactions/${ID}`],
  ['POST', `/stocks/${ID}/transactions/restore`, { entry: { ...entry, id: ID } }],
]

describe('transaction routes need an identity', () => {
  it.each(rows)('TC-A-1600 %s %s answers 401 without a token, with a bad one and with an anonymous one', async (method, url, payload) => {
    const expired = await signTestToken(keys, { sub: SUB, exp: Math.floor(Date.now() / 1000) - 3600 })
    const wrongAud = await signTestToken(keys, { sub: SUB, aud: 'other' })
    for (const headers of [undefined, bearer('not.a.jwt'), bearer(expired), bearer(wrongAud), bearer(await signTestToken(keys, { aud: 'anon' }))]) {
      const res = await app.inject({ method: method as 'GET', url, ...(headers && { headers }), ...(payload !== undefined && { payload: payload as object }) })
      expect(res.statusCode).toBe(401)
      expect(res.headers['www-authenticate']).toBe('Bearer')
      expect(res.json().code).toBe('unauthenticated')
    }
    const { rows: found } = await handle.pool.query('select count(*)::int n from app.share_transactions where user_id = $1', [SUB])
    expect(found[0].n).toBe(0)
  })

  it('TC-A-1649 a valid token scopes by its subject, and no sentinel reaches a log line', async () => {
    const stockId = await seedStock(handle, SUB, 'SS1649')
    const headers = bearer(await signTestToken(keys, { sub: SUB }))
    const sentinels = ['777123.5', '888456.25', '999789.75', 'SENTINEL-NOTE-1649']
    logs.length = 0
    const portfolioId = await mainPortfolio(handle.pool, SUB)
    await fundFor(handle, SUB, portfolioId, 'USD', '1000000000000')
    const body = { ...entry, portfolioId, shares: sentinels[0], price: sentinels[1], fee: sentinels[2], note: sentinels[3] }
    const created = await app.inject({ method: 'POST', url: `/stocks/${stockId}/transactions`, headers, payload: body })
    const bad = await app.inject({ method: 'POST', url: `/stocks/${stockId}/transactions`, headers, payload: { ...body, date: '2999-01-01' } })
    const refused = await app.inject({ method: 'POST', url: `/stocks/${stockId}/transactions`, headers, payload: { ...body, type: 'sell', shares: '999999' } })
    const noAuth = await app.inject({ method: 'POST', url: `/stocks/${stockId}/transactions`, headers: bearer('not.a.jwt'), payload: body })
    expect([created.statusCode, bad.statusCode, refused.statusCode, noAuth.statusCode]).toEqual([201, 400, 409, 401])
    expect((await handle.pool.query('select user_id from app.share_transactions where id = $1', [created.json().transaction.id])).rows[0].user_id).toBe(SUB)
    const text = logs.join('\n')
    for (const s of sentinels) expect(text).not.toContain(s)
    expect(text).not.toMatch(/Bearer [A-Za-z0-9_-]{10,}/)
    expect(refused.json().detail ?? '').not.toMatch(/\d{3}/)
  })
})
