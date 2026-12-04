import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildApp } from '../../app.ts'
import { loadConfig } from '../../config/env.ts'
import { createDb, type DbHandle } from '../../db/client.ts'
import { capturingStream } from '../../../test/auth.ts'
import { seedManagedChain, seedMembership } from '../../../test/chains.ts'
import { baseEnv } from '../../../test/env.ts'
import { testDatabaseUrl } from '../../../test/db.ts'
import { csv } from '../../../test/fixtures/imports/build.ts'
import { filePart, multipart } from '../../../test/multipart.ts'
import { seedStock } from '../../../test/seed.ts'
import { REDACT_PATHS } from '../../lib/logger.ts'
import * as real from './chains.repository.ts'

// Value chains v2.0 T-012: TC-A-1348 (no name or description in a log), TC-A-1349 (no outbound call).
const USER = '0192f0a0-0000-7000-8000-0000000012a1'
const NAME = 'SENT-CHAIN-NAME-7f3'
const DESC = 'SENT-DESC-9c1-private-words'
const cap = capturingStream()
const fault = { on: false }
let app: FastifyInstance
let handle: DbHandle

beforeAll(async () => {
  const config = loadConfig({ ...baseEnv, DATABASE_URL: testDatabaseUrl, LOG_LEVEL: 'trace', MOCK_USER_ID: USER })
  handle = createDb(config)
  app = await buildApp({
    config,
    db: { ping: handle.ping, db: handle.db },
    resolveIdentity: async () => ({ userId: USER, email: undefined, displayName: undefined }),
    logStream: cap.stream,
    chainsRepo: {
      updateChain: async (...args: Parameters<typeof real.updateChain>) => {
        if (fault.on) throw new Error('forced failure')
        return real.updateChain(...args)
      },
    },
  })
})
afterAll(async () => {
  await handle.pool.query('delete from app.chains where user_id = $1', [USER])
  await handle.pool.query('delete from app.stocks where user_id = $1', [USER])
  await app.close()
  await handle.close()
})

const send = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) => app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })

/** Every route of the slice once, on success and on its failure paths. */
async function runAllPaths() {
  await handle.pool.query('delete from app.chains where user_id = $1', [USER])
  await handle.pool.query('delete from app.stocks where user_id = $1', [USER])
  const s = await seedStock(handle, USER, 'SENT1')
  const other = await seedManagedChain(handle, USER, `${NAME}-other`, 0, DESC)
  const out: Record<string, { statusCode: number; payload: string; headers: Record<string, unknown> }> = {}
  const created = await send('POST', '/chains', { name: NAME, description: DESC })
  out.created = created
  out.badName = await send('POST', '/chains', { name: 'x'.repeat(61) + NAME, description: DESC })
  out.taken = await send('POST', '/chains', { name: NAME.toLowerCase() })
  const id = created.json().id
  out.list = await send('GET', '/chains')
  out.edit = await send('PATCH', `/chains/${id}`, { description: `${DESC} edited` })
  out.clash = await send('PATCH', `/chains/${id}`, { name: `${NAME}-other` })
  out.merge = await send('PATCH', `/chains/${id}`, { name: `${NAME}-other`, merge: true })
  out.add = await send('POST', `/chains/${other}/stocks`, { stockIds: [s], position: 'Upstream' })
  out.move = await send('PATCH', `/chains/${other}/stocks/${s}`, { position: 'Downstream' })
  out.remove = await send('DELETE', `/chains/${other}/stocks/${s}`)
  out.stockCreate = await send('POST', '/stocks', { ticker: 'SENT2', market: 'US', exchange: 'NYSE', name: 'n', chains: [{ name: `${NAME}-new`, position: null }] })
  out.stockBad = await send('POST', '/stocks', { ticker: 'SENT3', market: 'US', exchange: 'NYSE', name: 'n', chains: [{ name: '', position: null }] })
  out.stockPatch = await send('PATCH', `/stocks/${s}`, { chains: [{ name: NAME, position: null }] })
  const file = csv(['ticker', 'market', 'exchange', 'name', 'value_chains'], [{ ticker: 'SENT4', market: 'US', exchange: 'NYSE', name: 'n', value_chains: `${NAME}-import > Upstream` }])
  out.import = await app.inject({ method: 'POST', url: '/imports', ...multipart([{ name: 'duplicateMode', value: 'skip' }, { name: 'newListName', value: 'L' }, filePart(file, 'f.csv')]) })
  out.restoreBad = await send('POST', '/chains/restore', { chain: { id: id }, members: [] })
  fault.on = true
  out.failure = await send('PATCH', `/chains/${other}`, { description: `${DESC} fail` })
  fault.on = false
  out.delete = await send('DELETE', `/chains/${other}`)
  return out
}

describe('TC-A-1348 no chain name or description in a log, a header or a pg error', () => {
  it('TC-A-1348 the sentinels reach no log line on success, 400, 404, 409 and 500, and no header', async () => {
    cap.lines.length = 0

    const out = await runAllPaths()

    const codes = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.statusCode]))
    expect(codes).toMatchObject({ created: 201, badName: 400, taken: 409, clash: 409, merge: 200, failure: 500, stockBad: 400 })
    const text = cap.lines.join('\n')
    expect(cap.lines.filter((l) => l.includes('"statusCode"')).length).toBeGreaterThanOrEqual(15)
    expect(text).not.toMatch(/SENT-CHAIN-NAME|SENT-DESC/)
    for (const res of Object.values(out)) expect(JSON.stringify(res.headers)).not.toMatch(/SENT-/)
    expect(out.failure?.payload).not.toMatch(/SENT-|forced/)
  })

  it('TC-A-1348 the redaction list covers description and chain names, and amounts keep their redaction', () => {
    expect(REDACT_PATHS).toContain('description')
    expect(REDACT_PATHS).toContain('*.chains[*].name')
    for (const key of ['shares', 'averageCost', 'usdThbRate']) expect(REDACT_PATHS).toContain(key)
  })

  it('TC-A-1348 a duplicate name violating the key logs the constraint, not the name', async () => {
    cap.lines.length = 0
    await handle.pool.query('delete from app.chains where user_id = $1', [USER])
    await seedManagedChain(handle, USER, NAME, 0)
    await handle.pool.query('insert into app.chains (id, user_id, name, name_key, sort_order) values (gen_random_uuid(), $1, $2, $3, 1)', [USER, 'x', 'x'])

    const res = await send('POST', '/chains', { name: NAME.toUpperCase() })

    expect(res.statusCode).toBe(409)
    expect(cap.lines.join('\n')).not.toContain('SENT-CHAIN')
  })
})

describe('TC-A-1349 no outbound call', () => {
  it('TC-A-1349 no route of the slice calls out besides the database', async () => {
    await runAllPaths() // warms the pool
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const httpSpies = [vi.spyOn(http, 'request'), vi.spyOn(http, 'get'), vi.spyOn(https, 'request'), vi.spyOn(https, 'get')]
    const connectSpy = vi.spyOn(net, 'connect')
    const socketConnect = vi.spyOn(net.Socket.prototype, 'connect')

    await runAllPaths()

    expect(fetchSpy).not.toHaveBeenCalled()
    for (const spy of httpSpies) expect(spy).not.toHaveBeenCalled()
    for (const target of [...connectSpy.mock.calls, ...socketConnect.mock.calls].map((c) => JSON.stringify(c[0]))) expect(target).toMatch(/54322/)
    vi.restoreAllMocks()
    const s = await seedStock(handle, USER, 'SENT9')
    await seedMembership(handle, USER, await seedManagedChain(handle, USER, 'Z', 5), s, null)
  })
})
