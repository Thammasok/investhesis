import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildApp } from '../../app.ts'
import { supabaseIdentityResolver } from '../../auth/supabase-identity-resolver.ts'
import { loadConfig } from '../../config/env.ts'
import { createDb, type DbHandle } from '../../db/client.ts'
import { bearer, makeKeys, signTestToken, supabaseEnv, type TestKeys } from '../../../test/auth.ts'
import { testDatabaseUrl } from '../../../test/db.ts'
import { INCOME, threeFiles } from '../../../test/financials.ts'
import { filePart, multipart } from '../../../test/multipart.ts'
import { seedStock } from '../../../test/seed.ts'

let app: FastifyInstance
let handle: DbHandle
let keys: TestKeys
const logs: string[] = []
const SUB = '0192f0a0-0000-7000-8000-0000000026aa'
const OTHER = '0192f0a0-0000-7000-8000-0000000026bb'
const ID = '0192f0a0-0000-7000-8000-0000000026cc'

beforeAll(async () => {
  keys = await makeKeys()
  const config = loadConfig({ ...supabaseEnv, DATABASE_URL: testDatabaseUrl, LOG_LEVEL: 'trace' })
  handle = createDb(config)
  app = await buildApp({
    config,
    db: { ping: handle.ping, db: handle.db },
    resolveIdentity: supabaseIdentityResolver({ issuer: config.supabaseAuth?.issuer ?? '', audience: 'authenticated', keys: keys.keys }),
    logStream: { write: (line: string) => void logs.push(line) },
    now: () => new Date('2026-12-11T00:00:00Z'),
  })
})
afterAll(async () => {
  await handle.pool.query('delete from app.stocks where user_id = any($1)', [[SUB, OTHER]])
  await app.close()
  await handle.close()
})

type Row = [string, string, unknown?]
const period = { statement: 'income', frequency: 'annual', ttm: false, periodEnd: '2025-11-30', values: { totalRevenue: 'SENTINEL-2693' } }
const rows: Row[] = [
  ['GET', `/stocks/${ID}/financials`],
  ['POST', `/stocks/${ID}/financials/periods`, period],
  ['PATCH', `/stocks/${ID}/financials/periods/${ID}`, { fiscalLabel: 'x' }],
  ['DELETE', `/stocks/${ID}/financials/periods/${ID}`],
  ['POST', `/stocks/${ID}/financials/periods/restore`, { entry: { id: ID, stockId: ID } }],
  ['GET', '/financials/template.json?statement=income'],
  ['GET', '/financials/template.csv?statement=income'],
]
const send = async (method: string, url: string, headers: Record<string, string> | undefined, payload?: unknown) => app.inject({ method: method as 'GET', url, ...(headers && { headers }), ...(payload !== undefined && { payload: payload as object }) })
const multi = (url: string, headers: Record<string, string> | undefined) => {
  const m = multipart([filePart(INCOME, 'i.json')])
  return app.inject({ method: 'POST', url, payload: m.payload, headers: { ...m.headers, ...headers } })
}

describe('financials routes need an identity (TC-A-2693)', () => {
  it.each(rows)('TC-A-2693 %s %s answers 401 for no token, a bad one, an anon one, a wrong audience and an expired one', async (method, url, payload) => {
    const bad = [
      undefined,
      bearer('not.a.jwt'),
      bearer(await signTestToken(keys, { role: 'anon' })),
      bearer(await signTestToken(keys, { aud: 'someone-else' })),
      bearer(await signTestToken(keys, { iss: 'http://127.0.0.1:54321/auth/v1/other' })),
      bearer(await signTestToken(keys, { exp: Math.floor(Date.now() / 1000) - 3600, iat: Math.floor(Date.now() / 1000) - 7200 })),
    ]
    for (const headers of bad) {
      const res = await send(method, url, headers, payload)
      expect([url, res.statusCode, res.json().code]).toEqual([url, 401, 'unauthenticated'])
      expect(res.headers['www-authenticate']).toBe('Bearer')
    }
    const { rows: found } = await handle.pool.query("select count(*)::int n from app.financial_values where value = 0 and source = 'x'")
    expect(found[0].n).toBe(0)
  })

  it('TC-A-2693 the two import routes answer 401 the same way', async () => {
    for (const url of [`/stocks/${ID}/financials/import/preview`, `/stocks/${ID}/financials/import`]) {
      for (const headers of [undefined, bearer('not.a.jwt'), bearer(await signTestToken(keys, { aud: 'someone-else' }))]) {
        const res = await multi(url, headers)
        expect([res.statusCode, res.json().code]).toEqual([401, 'unauthenticated'])
      }
    }
  })

  it('TC-A-2693 a valid token reads and writes its own stocks only', async () => {
    const mine = await seedStock(handle, SUB, 'ADBE')
    const theirs = await seedStock(handle, OTHER, 'ADBE')
    const headers = bearer(await signTestToken(keys, { sub: SUB }))
    const created = await send('POST', `/stocks/${mine}/financials/periods`, headers, { ...period, values: { totalRevenue: '1' } })
    expect(created.statusCode).toBe(201)
    expect((await send('GET', `/stocks/${mine}/financials`, headers)).json().statements.income.annual.periods).toHaveLength(1)
    for (const res of [await send('GET', `/stocks/${theirs}/financials`, headers), await send('POST', `/stocks/${theirs}/financials/periods`, headers, { ...period, values: { totalRevenue: '1' } })]) {
      expect([res.statusCode, res.json().code]).toEqual([404, 'not_found'])
    }
    const pv = await app.inject({ method: 'POST', url: `/stocks/${theirs}/financials/import/preview`, payload: multipart([filePart(INCOME, 'i.json')]).payload, headers: { ...multipart([]).headers, ...headers } })
    expect(pv.statusCode).toBe(404)
    expect((await handle.pool.query('select count(*)::int n from app.financial_periods where stock_id = $1', [theirs])).rows[0].n).toBe(0)
    expect((await handle.pool.query('select user_id from app.financial_periods where id = $1', [created.json().id])).rows[0].user_id).toBe(SUB)
  })
})

describe('financials make no outbound call (TC-A-2692)', () => {
  it('TC-A-2692 every route, with real tokens, calls no fetch, http, https or net.connect', async () => {
    const stock = await seedStock(handle, SUB, 'OUT2692')
    const headers = bearer(await signTestToken(keys, { sub: SUB }))
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const spies = [vi.spyOn(http, 'request'), vi.spyOn(http, 'get'), vi.spyOn(https, 'request'), vi.spyOn(https, 'get')]
    const connectSpy = vi.spyOn(net, 'connect')

    const created = await send('POST', `/stocks/${stock}/financials/periods`, headers, { ...period, values: { totalRevenue: '1' } })
    const id = created.json().id
    const results = [
      created,
      await send('GET', `/stocks/${stock}/financials`, headers),
      await send('PATCH', `/stocks/${stock}/financials/periods/${id}`, headers, { values: { totalRevenue: '2' } }),
      await send('DELETE', `/stocks/${stock}/financials/periods/${id}`, headers),
      await send('GET', '/financials/template.json', headers),
      await send('GET', '/financials/template.csv', headers),
      await send('GET', '/exports/backup.json', headers),
    ]
    const parts = threeFiles()
    const m = multipart(parts)
    const preview = await app.inject({ method: 'POST', url: `/stocks/${stock}/financials/import/preview`, payload: m.payload, headers: { ...m.headers, ...headers } })
    const bad = await send('GET', `/stocks/${stock}/financials`, undefined)

    expect(results.map((r) => r.statusCode)).toEqual([201, 200, 200, 200, 200, 200, 200])
    expect([preview.statusCode, bad.statusCode]).toEqual([200, 401])
    expect(fetchSpy).not.toHaveBeenCalled()
    for (const spy of [...spies, connectSpy]) expect(spy).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })
})
