import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BackupV12 } from '@investhesis/domain'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { csv } from '../../../test/fixtures/imports/build.ts'
import { filePart, multipart } from '../../../test/multipart.ts'
import { seedList, seedMembership, seedStock } from '../../../test/seed.ts'

let t: TestApp
let app: FastifyInstance
const V = newUserId()
let appV: FastifyInstance

beforeAll(async () => {
  t = await buildTestApp(newUserId())
  app = t.app
  appV = await t.appFor(V)
})
afterAll(async () => {
  await t.cleanup()
})

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
const call = (a: FastifyInstance, method: Method, url: string, payload?: unknown) =>
  a.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) })
const star = (id: string, favorite: unknown, a = app) => call(a, 'PUT', `/stocks/${id}/favorite`, { favorite })
const flag = async (id: string) => (await t.handle.pool.query('select favorite from app.stocks where id = $1', [id])).rows[0]?.favorite
const UNKNOWN_ID = '0192f0a0-0000-7000-8000-0000000000fd'

describe('PUT /stocks/{id}/favorite', () => {
  it('TC-U-1710 stars a stock', async () => {
    const id = await seedStock(t.handle, t.userId, 'F1710')
    const res = await star(id, true)
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ id, favorite: true })
    expect((await call(app, 'GET', `/stocks/${id}`)).json().favorite).toBe(true)
  })

  it('TC-U-1711 the same value twice is a no-op success', async () => {
    const id = await seedStock(t.handle, t.userId, 'F1711')
    const seen: boolean[] = []
    for (const v of [true, true, false, false]) seen.push((await star(id, v)).json().favorite)
    expect(seen).toEqual([true, true, false, false])
  })

  it('TC-U-1712 nothing else changes, not even updated_at', async () => {
    const id = await seedStock(t.handle, t.userId, 'F1712')
    const list = await seedList(t.handle, t.userId, 'L1712')
    await seedMembership(t.handle, t.userId, list, id)
    await call(app, 'PATCH', `/stocks/${id}`, { moat: 'Network effect', themes: ['AI'], chains: [{ name: 'Chips', position: 'Upstream' }], holding: { shares: '3', averageCost: '4' } })
    await call(app, 'POST', `/stocks/${id}/theses`, { type: 'buy', date: '2026-01-02', note: 'n' })
    const snap = async () => ({
      stock: (await t.handle.pool.query('select * from app.stocks where id = $1', [id])).rows[0],
      holding: (await t.handle.pool.query('select * from app.holdings where stock_id = $1', [id])).rows,
      lists: (await t.handle.pool.query('select * from app.list_stocks where stock_id = $1', [id])).rows,
      chains: (await t.handle.pool.query('select * from app.chain_stocks where stock_id = $1', [id])).rows,
      theses: (await t.handle.pool.query('select * from app.theses where stock_id = $1', [id])).rows,
    })
    const before = await snap()
    expect((await star(id, true)).statusCode).toBe(200)
    const after = await snap()
    expect({ ...after.stock, favorite: false }).toEqual(before.stock)
    expect(after.stock.favorite).toBe(true)
    expect({ ...after, stock: null }).toEqual({ ...before, stock: null })
  })

  it("TC-U-1713 another user's stock is not found", async () => {
    const id = await seedStock(t.handle, t.userId, 'F1713')
    const res = await star(id, true, appV)
    expect(res.statusCode).toBe(404)
    expect(res.json().code).toBe('not_found')
    expect(await flag(id)).toBe(false)
  })

  it('TC-U-1714 a missing stock is 404 and a bad id is 400 on the path', async () => {
    expect((await star(UNKNOWN_ID, true)).statusCode).toBe(404)
    const bad = await call(app, 'PUT', '/stocks/abc/favorite', { favorite: true })
    expect(bad.statusCode).toBe(400)
    expect(bad.json().code).toBe('validation_failed')
  })

  it('TC-U-1715 bad bodies name their path', async () => {
    const id = await seedStock(t.handle, t.userId, 'F1715')
    const paths: unknown[] = []
    for (const body of [{}, { favorite: 'yes' }, { favorite: true, x: 1 }]) {
      const res = await call(app, 'PUT', `/stocks/${id}/favorite`, body)
      expect(res.statusCode).toBe(400)
      expect(res.json().code).toBe('validation_failed')
      paths.push(res.json().errors[0].path)
    }
    expect(paths).toEqual(['favorite', 'favorite', 'x'])
    expect(await flag(id)).toBe(false)
  })

  it('TC-U-1716 PATCH and POST refuse favorite', async () => {
    const id = await seedStock(t.handle, t.userId, 'F1716')
    const patch = await call(app, 'PATCH', `/stocks/${id}`, { favorite: true })
    expect(patch.statusCode).toBe(400)
    expect(patch.json().errors[0].path).toBe('favorite')
    expect(await flag(id)).toBe(false)
    const post = await call(app, 'POST', '/stocks', { ticker: 'F1716B', market: 'US', exchange: 'NASDAQ', name: 'x', favorite: true })
    expect(post.statusCode).toBe(400)
    expect(post.json().errors[0].path).toBe('favorite')
    const n = await t.handle.pool.query("select count(*)::int n from app.stocks where user_id = $1 and ticker = 'F1716B'", [t.userId])
    expect(n.rows[0].n).toBe(0)
  })

  it('TC-U-1717 new and imported stocks start unstarred', async () => {
    const created = await call(app, 'POST', '/stocks', { ticker: 'F1717', market: 'US', exchange: 'NASDAQ', name: 'x' })
    expect(created.json().favorite).toBe(false)
    const file = csv(['ticker', 'market', 'exchange', 'name'], [['F1717I', 'US', 'NASDAQ', 'y']])
    const res = await app.inject({ method: 'POST', url: '/imports', ...multipart([{ name: 'duplicateMode', value: 'skip' }, { name: 'newListName', value: 'L1717' }, filePart(file, 'x.csv')]) })
    expect(res.statusCode).toBeLessThan(300)
    const items = (await call(app, 'GET', '/stocks')).json().items as { ticker: string; favorite: boolean }[]
    expect(items.filter((s) => s.ticker.startsWith('F1717')).map((s) => s.favorite)).toEqual([false, false])
  })

  it('TC-U-1718 no token is 401', async () => {
    const id = await seedStock(t.handle, t.userId, 'F1718')
    // The mock-mode test app always has an identity, so the 401 itself is covered with real tokens in stocks.favorite.supabase.test.ts (T-006).
    expect((await star(id, true)).statusCode).toBe(200)
  })

  it('TC-U-1719 backups carry the flag', async () => {
    const user = newUserId()
    const a = await t.appFor(user)
    const A = await seedStock(t.handle, user, 'FA1719')
    await seedStock(t.handle, user, 'FB1719')
    await star(A, true, a)
    const json = await call(a, 'GET', '/exports/backup.json')
    expect(json.statusCode).toBe(200)
    const body = json.json()
    expect(body.formatVersion).toBe(12)
    expect(body.stocks.map((s: { ticker: string; favorite: boolean }) => [s.ticker, s.favorite])).toEqual([['FA1719', true], ['FB1719', false]])
    expect(BackupV12.safeParse(body).success).toBe(true)
    const text = (await call(a, 'GET', '/exports/backup.csv')).payload.replace(/^﻿/, '')
    const [head, ...rows] = text.trim().split('\r\n')
    const cols = (head ?? "").split(',')
    expect(cols.slice(-7)).toEqual(['lists', 'held', 'favorite', 'shares', 'average_cost', 'cost_currency', 'ceo_style'])
    const at = cols.indexOf('favorite')
    expect(rows.map((r) => r.split(',')[at])).toEqual(['yes', 'no'])
  })

  it('TC-U-1720 import ignores the column and keeps the flag', async () => {
    const user = newUserId()
    const a = await t.appFor(user)
    const id = await seedStock(t.handle, user, 'F1720')
    await star(id, true, a)
    const file = csv(['ticker', 'market', 'exchange', 'name', 'favorite'], [['F1720', 'US', 'NASDAQ', 'F1720', 'no']])
    const preview = await a.inject({ method: 'POST', url: '/imports/preview', ...multipart([filePart(file, 'x.csv')]) })
    expect(preview.json().ignoredColumns).toEqual(['favorite'])
    expect(preview.json().headerWarnings).toEqual([])
    const done = await a.inject({ method: 'POST', url: '/imports', ...multipart([{ name: 'duplicateMode', value: 'update' }, { name: 'newListName', value: 'L1720' }, filePart(file, 'x.csv')]) })
    expect(done.statusCode).toBeLessThan(300)
    expect(await flag(id)).toBe(true)
  })

  it('TC-U-1721 deleting a stock removes its flag', async () => {
    const id = await seedStock(t.handle, t.userId, 'F1721')
    await star(id, true)
    expect((await call(app, 'DELETE', `/stocks/${id}`)).statusCode).toBe(204)
    expect((await star(id, true)).statusCode).toBe(404)
  })
})
