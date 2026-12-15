import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BackupV12 } from '@investhesis/domain'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { csv } from '../../../test/fixtures/imports/build.ts'
import { filePart, multipart } from '../../../test/multipart.ts'
import { joinChain } from '../../../test/chains.ts'
import { seedStock } from '../../../test/seed.ts'

let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

const cols = ['ticker', 'market', 'exchange', 'name', 'value_chain', 'value_chains']
const preview = (a: FastifyInstance, file: string | Buffer) => a.inject({ method: 'POST', url: '/imports/preview', ...multipart([filePart(file, 'f.csv')]) })
const confirm = (a: FastifyInstance, file: string | Buffer, mode: 'skip' | 'update' = 'skip') =>
  a.inject({ method: 'POST', url: '/imports', ...multipart([{ name: 'duplicateMode', value: mode }, { name: 'newListName', value: `L ${Math.random()}` }, filePart(file, 'f.csv')]) })
const q = async <T = Record<string, unknown>>(sql: string, args: unknown[]) => (await t.handle.pool.query(sql, args)).rows as T[]

/** `ticker -> "chain:position; ..."` as stored, in chain order. */
const setsOf = async (userId: string) => {
  const rows = await q<{ ticker: string; name: string; position: string | null }>(
    `select s.ticker, c.name, cs.position from app.chain_stocks cs join app.stocks s on s.id = cs.stock_id join app.chains c on c.id = cs.chain_id
     where cs.user_id = $1 order by s.ticker, c.sort_order`,
    [userId],
  )
  const out: Record<string, string[]> = {}
  for (const r of rows) (out[r.ticker] ??= []).push(`${r.name}:${r.position ?? ''}`)
  return out
}

describe('imports with many chains', () => {
  it('TC-U-1353 the preview names the chains an import would create', async () => {
    const userId = newUserId()
    const u = await t.appFor(userId)
    const id = await seedStock(t.handle, userId, 'SEED1353')
    await joinChain(t.handle, userId, id, 'AI & Semis', null)
    const file = csv(cols, [
      ['A1', 'US', 'NASDAQ', 'A', 'ai & semis', 'EV; Gaming > Upstream'],
      ['A2', 'US', 'NASDAQ', 'B', 'ev', ''],
      ['A3', 'US', 'NASDAQ', 'C', '', 'Chips > Sideways'],
    ])
    const res = await preview(u, file)
    expect(res.statusCode).toBe(200)
    expect(res.json().newChains).toEqual(['EV', 'Gaming'])
    expect(await q('select 1 from app.chains where user_id = $1', [userId])).toHaveLength(1) // reads only
  })

  it('TC-U-1353 a row naming one chain twice with two positions carries the conflict warning', async () => {
    const u = await t.appFor(newUserId())
    const res = await preview(u, csv([...cols, 'value_chain_position'], [['W1', 'US', 'NASDAQ', 'W', 'AI', 'ai > Downstream', 'Upstream']]))
    expect(res.json().rows[0]).toMatchObject({ status: 'new', warnings: [expect.stringContaining('two different positions')] })
  })

  it('TC-U-1354 update mode replaces chains only for rows with chain cells', async () => {
    const userId = newUserId()
    const u = await t.appFor(userId)
    const x = await seedStock(t.handle, userId, 'X1354')
    const y = await seedStock(t.handle, userId, 'Y1354')
    await joinChain(t.handle, userId, x, 'a', null)
    await joinChain(t.handle, userId, x, 'b', 'Midstream')
    await joinChain(t.handle, userId, y, 'a', null)
    const res = await confirm(
      u,
      csv(cols, [['X1354', 'US', 'NASDAQ', 'X', '', 'c > Upstream'], ['Y1354', 'US', 'NASDAQ', 'Y', '', '']]),
      'update',
    )
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ updated: 2, chainsCreated: 1 })
    expect(await setsOf(userId)).toEqual({ X1354: ['c:Upstream'], Y1354: ['a:'] })
  })

  it('TC-U-1355 an import that would pass 200 chains writes nothing', async () => {
    const userId = newUserId()
    const u = await t.appFor(userId)
    await t.handle.pool.query(
      "insert into app.chains (id, user_id, name, name_key, sort_order) select gen_random_uuid(), $1, 'c' || g, 'c' || g, g from generate_series(0, 198) g",
      [userId],
    )
    const res = await confirm(u, csv(cols, [['N1', 'US', 'NASDAQ', 'N', '', 'New one; New two']]))
    expect(res.statusCode).toBe(409)
    expect(res.json().code).toBe('chain_limit')
    expect(await q('select 1 from app.chains where user_id = $1', [userId])).toHaveLength(199)
    expect(await q('select 1 from app.stocks where user_id = $1', [userId])).toHaveLength(0)
    expect(await q('select 1 from app.chain_stocks where user_id = $1', [userId])).toHaveLength(0)
    expect(await q('select 1 from app.lists where user_id = $1', [userId])).toHaveLength(0)
  })

  it('TC-U-1355 an import that reaches exactly 200 chains succeeds and answers chainsCreated', async () => {
    const userId = newUserId()
    const u = await t.appFor(userId)
    await t.handle.pool.query(
      "insert into app.chains (id, user_id, name, name_key, sort_order) select gen_random_uuid(), $1, 'c' || g, 'c' || g, g from generate_series(0, 198) g",
      [userId],
    )
    const res = await confirm(u, csv(cols, [['N1', 'US', 'NASDAQ', 'N', 'c1', 'Only new; c2']]))
    expect(res.statusCode).toBe(200)
    expect(res.json().chainsCreated).toBe(1)
    expect((await setsOf(userId)).N1).toEqual(['c1:', 'c2:', 'Only new:'])
  })

  it('TC-U-1356 backup.json is BackupV11 in chain order and an export imports back to the same memberships', async () => {
    const userId = newUserId()
    const u = await t.appFor(userId)
    const s = await seedStock(t.handle, userId, 'S1356')
    const lone = await seedStock(t.handle, userId, 'LONE1356')
    const b = await joinChain(t.handle, userId, s, 'b', 'Upstream')
    const a = await joinChain(t.handle, userId, s, 'a', null)
    const res = await u.inject({ method: 'GET', url: '/exports/backup.json' })
    expect(res.statusCode).toBe(200)
    const body = BackupV12.parse(res.json())
    expect(body.formatVersion).toBe(12)
    expect(body.chains.map((c) => c.id)).toEqual([b, a])
    const stock = body.stocks.find((x) => x.id === s)
    expect(stock?.chains.map((c) => c.chainId)).toEqual([b, a])
    expect(stock?.chains[0]?.position).toBe('Upstream')
    expect(body.stocks.find((x) => x.id === lone)?.chains).toEqual([])
    expect(Object.keys(stock ?? {})).not.toContain('valueChain')
    expect(Object.keys(stock ?? {})).not.toContain('valueChainPosition')

    // Round trip: the CSV backup, imported (update mode) into a second user who has the stocks but no chains.
    const csvRes = await u.inject({ method: 'GET', url: '/exports/backup.csv' })
    const other = newUserId()
    const o = await t.appFor(other)
    await seedStock(t.handle, other, 'S1356')
    const back = await confirm(o, csvRes.payload.replace(/^﻿/, ''), 'update')
    expect(back.statusCode).toBe(200)
    expect(back.json()).toMatchObject({ chainsCreated: 2 })
    expect(await setsOf(other)).toEqual({ S1356: ['b:Upstream', 'a:'] })
  })
})
