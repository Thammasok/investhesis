import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'

// TC-U-1802..1805, 1807 (ui-theme v1.0 T-001). TC-U-1806 is in db/user-settings.theme.constraints.test.ts.
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(newUserId())
})
afterAll(() => t.cleanup())

const get = (a: FastifyInstance) => a.inject({ method: 'GET', url: '/settings' })
const patch = (a: FastifyInstance, payload: unknown) => a.inject({ method: 'PATCH', url: '/settings', payload: payload as object })
const rows = async (id: string) =>
  Number((await t.handle.pool.query('select count(*) n from app.user_settings where user_id = $1', [id])).rows[0].n)

describe('theme setting', () => {
  it('TC-U-1802 PATCH sets the theme and GET reads it back, other fields keep their defaults', async () => {
    const a = await t.appFor(newUserId())

    const res = await patch(a, { theme: 'dark' })
    const read = await get(a)

    const expected = { concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null, language: null, theme: 'dark' }
    expect([res.statusCode, res.json()]).toEqual([200, expected])
    expect(read.json()).toEqual(expected)
  })

  it('TC-U-1803 absent keeps the theme and null clears it', async () => {
    const u = newUserId()
    const a = await t.appFor(u)
    await patch(a, { theme: 'dark' })

    const kept = await patch(a, { concentrationThreshold: 30 })
    const cleared = await patch(a, { theme: null })

    expect(kept.json()).toMatchObject({ theme: 'dark', concentrationThreshold: 30 })
    expect(cleared.json().theme).toBeNull()
    const sql = await t.handle.pool.query('select theme is null as n from app.user_settings where user_id = $1', [u])
    expect(sql.rows[0].n).toBe(true)
  })

  it('TC-U-1804 an invalid theme is a 400 on path theme and nothing else changes', async () => {
    const a = await t.appFor(newUserId())
    await patch(a, { theme: 'light' })

    const res = await patch(a, { concentrationThreshold: 25, theme: 'sepia' })

    expect(res.statusCode).toBe(400)
    expect(res.json().code).toBe('validation_failed')
    expect(res.json().errors[0].path).toBe('theme')
    expect((await get(a)).json()).toMatchObject({ concentrationThreshold: 40, theme: 'light' })
  })

  it('TC-U-1805 GET never creates a row and {} changes nothing', async () => {
    const u = newUserId()
    const a = await t.appFor(u)

    const res = await get(a)
    const empty = await patch(a, {})

    expect(res.json().theme).toBeNull()
    expect(empty.json().theme).toBeNull()
    expect(await rows(u)).toBe(0)
  })

  it('TC-U-1807 one user theme never touches another', async () => {
    const a = await t.appFor(newUserId())
    const b = await t.appFor(newUserId())

    await patch(a, { theme: 'dark' })

    expect((await get(b)).json().theme).toBeNull()
    expect((await get(a)).json().theme).toBe('dark')
  })
})
