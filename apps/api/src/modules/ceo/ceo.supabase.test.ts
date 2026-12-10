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
import { seedStock } from '../../../test/seed.ts'

let app: FastifyInstance
let handle: DbHandle
let keys: TestKeys
const logs: string[] = []
const SUB = '0192f0a0-0000-7000-8000-0000000024aa'
const OTHER = '0192f0a0-0000-7000-8000-0000000024bb'
const ID = '0192f0a0-0000-7000-8000-0000000024cc'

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
  await handle.pool.query('delete from app.stocks where user_id = any($1)', [[SUB, OTHER]])
  await app.close()
  await handle.close()
})

const entry = { year: 2024, ceoName: 'TC-A-24xx must not exist', style: 'operator' }
const rows: [string, string, unknown?][] = [
  ['GET', `/stocks/${ID}/ceo-years`],
  ['POST', `/stocks/${ID}/ceo-years`, entry],
  ['PATCH', `/stocks/${ID}/ceo-years/${ID}`, { ceoName: 'x' }],
  ['DELETE', `/stocks/${ID}/ceo-years/${ID}`],
  ['POST', `/stocks/${ID}/ceo-years/restore`, { entry: { ...entry, id: ID, stockId: ID } }],
]

describe('ceo routes need an identity', () => {
  it.each(rows)('TC-U-2417 %s %s answers 401 without a token, with a bad one and with an anon one', async (method, url, payload) => {
    for (const headers of [undefined, bearer('not.a.jwt'), bearer(await signTestToken(keys, { aud: 'anon' }))]) {
      const res = await app.inject({ method: method as 'GET', url, ...(headers && { headers }), ...(payload !== undefined && { payload: payload as object }) })
      expect(res.statusCode).toBe(401)
      expect(res.headers['www-authenticate']).toBe('Bearer')
      expect(res.json().code).toBe('unauthenticated')
    }
    const { rows: found } = await handle.pool.query("select count(*)::int n from app.ceo_years where ceo_name = 'TC-A-24xx must not exist'")
    expect(found[0].n).toBe(0)
  })

  it('TC-U-2418 a valid token scopes by its subject and no sentinel reaches a log line', async () => {
    const stockId = await seedStock(handle, SUB, 'CY2418S')
    const headers = bearer(await signTestToken(keys, { sub: SUB }))
    const sentinels = ['SENTINEL-NAME-2418', 'SENTINEL-NOTE-2418']
    logs.length = 0
    const created = await app.inject({ method: 'POST', url: `/stocks/${stockId}/ceo-years`, headers, payload: { ...entry, ceoName: sentinels[0], note: sentinels[1] } })
    const patched = await app.inject({ method: 'PATCH', url: `/stocks/${stockId}/ceo-years/${created.json().id}`, headers, payload: { note: `${sentinels[1]}!` } })
    expect([created.statusCode, patched.statusCode]).toEqual([201, 200])
    expect((await handle.pool.query('select user_id from app.ceo_years where id = $1', [created.json().id])).rows[0].user_id).toBe(SUB)
    const text = logs.join('\n')
    for (const s of sentinels) expect(text).not.toContain(s)
    expect(text).not.toMatch(/Bearer [A-Za-z0-9_-]{10,}/)
  })

  it('TC-A-2482 real tokens: U cannot read V\'s rows (404), anon and unsigned tokens are 401, and no outbound call or sentinel appears', async () => {
    const vStock = await seedStock(handle, OTHER, 'CY2482V')
    const uStock = await seedStock(handle, SUB, 'CY2482U')
    const vHeaders = bearer(await signTestToken(keys, { sub: OTHER }))
    const uHeaders = bearer(await signTestToken(keys, { sub: SUB }))
    const send = (method: 'GET' | 'POST', url: string, headers: Record<string, string> | undefined, payload?: unknown) =>
      app.inject({ method, url, ...(headers && { headers }), ...(payload !== undefined && { payload: payload as object }) })
    const vRow = await send('POST', `/stocks/${vStock}/ceo-years`, vHeaders, { year: 2024, ceoName: 'SENTINEL-V-2482', style: 'other' })
    expect(vRow.statusCode).toBe(201)
    logs.length = 0
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const spies = [vi.spyOn(http, 'request'), vi.spyOn(http, 'get'), vi.spyOn(https, 'request'), vi.spyOn(https, 'get')]
    const connectSpy = vi.spyOn(net, 'connect')

    const read = await send('GET', `/stocks/${vStock}/ceo-years`, uHeaders)
    const write = await send('POST', `/stocks/${vStock}/ceo-years`, uHeaders, { year: 2023, ceoName: 'SENTINEL-U-2482', style: 'other' })
    const patch = await app.inject({ method: 'PATCH', url: `/stocks/${uStock}/ceo-years/${vRow.json().id}`, headers: uHeaders, payload: { ceoName: 'x' } })
    const own = await send('POST', `/stocks/${uStock}/ceo-years`, uHeaders, { year: 2023, ceoName: 'SENTINEL-U-OWN', style: 'other' })
    const anon = await send('GET', `/stocks/${uStock}/ceo-years`, bearer(await signTestToken(keys, { sub: SUB, role: 'anon' })))
    const none = await send('GET', `/stocks/${uStock}/ceo-years`, undefined)
    const unknownUser = await send('GET', `/stocks/${vStock}/ceo-years`, bearer(await signTestToken(keys, { sub: '0192f0a0-0000-7000-8000-0000000024dd' })))

    expect([read, write, patch, unknownUser].map((r) => [r.statusCode, r.json().code])).toEqual(Array(4).fill([404, 'not_found']))
    expect(own.statusCode).toBe(201)
    expect([anon.statusCode, none.statusCode]).toEqual([401, 401])
    expect(read.payload).not.toContain('SENTINEL')
    expect(fetchSpy).not.toHaveBeenCalled()
    for (const spy of [...spies, connectSpy]) expect(spy).not.toHaveBeenCalled()
    expect(logs.join('\n')).not.toContain('SENTINEL')
    vi.restoreAllMocks()
  })
})
