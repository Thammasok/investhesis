import type { FastifyInstance } from 'fastify'
import { errors, type JWTVerifyGetKey } from 'jose'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../../app.ts'
import { supabaseIdentityResolver } from '../../auth/supabase-identity-resolver.ts'
import { loadConfig } from '../../config/env.ts'
import { createDb, type DbHandle } from '../../db/client.ts'
import { bearer, makeKeys, signTestToken, supabaseEnv, type TestKeys } from '../../../test/auth.ts'
import { testDatabaseUrl } from '../../../test/db.ts'
import { doc } from '../../../test/notes.ts'
import { seedStock } from '../../../test/seed.ts'

let app: FastifyInstance
let down: FastifyInstance
let handle: DbHandle
let keys: TestKeys
const SUB = '0192f0a0-0000-7000-8000-0000000028aa'
const ID = '0192f0a0-0000-7000-8000-0000000028cc'

const build = (getKey: JWTVerifyGetKey) => {
  const config = loadConfig({ ...supabaseEnv, DATABASE_URL: testDatabaseUrl })
  return buildApp({
    config,
    db: { ping: handle.ping, db: handle.db },
    resolveIdentity: supabaseIdentityResolver({ issuer: config.supabaseAuth?.issuer ?? '', audience: 'authenticated', keys: getKey }),
    now: () => new Date('2026-12-12T00:00:00Z'),
  })
}

beforeAll(async () => {
  keys = await makeKeys()
  handle = createDb(loadConfig({ ...supabaseEnv, DATABASE_URL: testDatabaseUrl }))
  app = await build(keys.keys)
  down = await build(async () => {
    throw new errors.JWKSTimeout()
  })
})
afterAll(async () => {
  await handle.pool.query('delete from app.stocks where user_id = $1', [SUB])
  await app.close()
  await down.close()
  await handle.close()
})

type Row = [string, string, unknown?]
const entry = { id: ID, stockId: ID, title: 'SENTINEL-2857', body: doc('SENTINEL-2857') }
const rows: Row[] = [
  ['GET', '/notes'],
  ['GET', `/stocks/${ID}/notes`],
  ['POST', `/stocks/${ID}/notes`, { title: 'SENTINEL-2857', body: doc('x') }],
  ['GET', `/notes/${ID}`],
  ['PATCH', `/notes/${ID}`, { title: 'SENTINEL-2857' }],
  ['PUT', `/notes/${ID}/pin`, { pinned: true }],
  ['DELETE', `/notes/${ID}`],
  ['POST', '/notes/restore', { entry }],
  ['GET', '/exports/backup.json'],
]
const send = (a: FastifyInstance, method: string, url: string, headers?: Record<string, string>, payload?: unknown) =>
  a.inject({ method: method as 'GET', url, ...(headers && { headers }), ...(payload !== undefined && { payload: payload as object }) })

describe('note routes need an identity (TC-A-2857)', () => {
  it.each(rows)('TC-A-2857 %s %s answers 401 for no token, a bad one, an anon one, a wrong audience and an expired one', async (method, url, payload) => {
    const now = Math.floor(Date.now() / 1000)
    const bad = [
      undefined,
      bearer('not.a.jwt'),
      bearer(await signTestToken(keys, { role: 'anon' })),
      bearer(await signTestToken(keys, { aud: 'someone-else' })),
      bearer(await signTestToken(keys, { exp: now - 3600, iat: now - 7200 })),
    ]
    for (const headers of bad) {
      const res = await send(app, method, url, headers, payload)
      expect([url, res.statusCode, res.json().code]).toEqual([url, 401, 'unauthenticated'])
      expect(res.headers['www-authenticate']).toBe('Bearer')
      expect(res.json().requestId).toBeTruthy()
      expect(res.payload).not.toContain('SENTINEL')
    }
  })

  it.each(rows)('TC-A-2857 %s %s answers 503 auth_unavailable when the key set is down', async (method, url, payload) => {
    const res = await send(down, method, url, bearer(await signTestToken(keys)), payload)
    expect([res.statusCode, res.json().code, res.headers['retry-after']]).toEqual([503, 'auth_unavailable', '5'])
  })

  it('TC-A-2857 the OpenAPI document declares bearerAuth on all eight note routes and the backup', async () => {
    const spec = (await send(app, 'GET', '/openapi.json')).json()
    const ops = [
      spec.paths['/notes'].get,
      spec.paths['/notes/restore'].post,
      spec.paths['/notes/{id}'].get,
      spec.paths['/notes/{id}'].patch,
      spec.paths['/notes/{id}'].delete,
      spec.paths['/notes/{id}/pin'].put,
      spec.paths['/stocks/{stockId}/notes'].get,
      spec.paths['/stocks/{stockId}/notes'].post,
    ]
    expect(ops).toHaveLength(8) // plus backup.json below
    for (const op of [...ops, spec.paths['/exports/backup.json'].get]) expect(JSON.stringify(op.security ?? spec.security)).toContain('bearerAuth')
  })

  it('TC-A-2857 a valid token writes and reads its own notes', async () => {
    const s = await seedStock(handle, SUB, 'SUP2857')
    const headers = bearer(await signTestToken(keys, { sub: SUB }))
    const made = await send(app, 'POST', `/stocks/${s}/notes`, headers, { title: 'mine', body: doc('x') })
    expect(made.statusCode).toBe(201)
    expect((await send(app, 'GET', '/notes', headers)).json().total).toBe(1)
    expect((await handle.pool.query('select user_id from app.notes where id = $1', [made.json().id])).rows[0].user_id).toBe(SUB)
  })
})
