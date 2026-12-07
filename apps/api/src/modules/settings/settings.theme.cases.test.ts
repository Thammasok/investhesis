import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'

// TC-A-1851..1856 (ui-theme v1.0 T-005). TC-A-1850 and TC-A-1857 are in settings.theme.supabase.test.ts.
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(newUserId())
})
afterAll(() => t.cleanup())

const get = (a: FastifyInstance) => a.inject({ method: 'GET', url: '/settings' })
const patch = (a: FastifyInstance, payload: unknown, url = '/settings') => a.inject({ method: 'PATCH', url, payload: payload as object })
const row = async (id: string) =>
  (await t.handle.pool.query('select theme, language, concentration_threshold as th, usd_thb_rate::text as rate from app.user_settings where user_id = $1', [id])).rows

describe('theme setting, cases', () => {
  it('TC-A-1851 two users never see each other, and a userId in the body or query changes nothing', async () => {
    const [u, v] = [newUserId(), newUserId()]
    const [au, av] = [await t.appFor(u), await t.appFor(v)]

    await patch(au, { theme: 'dark' })
    expect((await get(av)).json().theme).toBeNull()
    await patch(av, { theme: 'light' })
    expect((await get(au)).json().theme).toBe('dark')
    const withId = await patch(au, { userId: v, theme: 'system' })
    const query = await get(au).then(() => au.inject({ method: 'GET', url: `/settings?userId=${v}` }))

    expect(withId.statusCode).toBe(400)
    expect(withId.json().errors.map((e: { path: string }) => e.path)).toContain('userId')
    expect(query.json().theme).toBe('dark')
    expect((await row(u)).length + (await row(v)).length).toBe(2)
    expect((await row(v))[0].theme).toBe('light')
  })

  it.each(['Dark', 'LIGHT', ' dark', 'system ', 'auto', 'sepia', '', 0, 1, true, false, ['dark'], {}])('TC-A-1852 %j is refused on path theme and nothing changes', async (value) => {
    const u = newUserId()
    const a = await t.appFor(u)
    await patch(a, { theme: 'dark' })

    const res = await patch(a, { theme: value })

    expect(res.statusCode).toBe(400)
    expect(res.json().code).toBe('validation_failed')
    expect(res.json().errors.map((e: { path: string }) => e.path)).toEqual(['theme'])
    expect(res.json().errors[0].message).toBe(typeof value === 'string' ? 'must be one of: light, dark, system' : res.json().errors[0].message)
    expect(res.payload).not.toContain('sepia')
    expect((await row(u))[0].theme).toBe('dark')
  })

  it('TC-A-1853 clearing the theme or the language leaves the other fields alone, and {} writes nothing', async () => {
    const u = newUserId()
    const a = await t.appFor(u)
    await patch(a, { theme: 'dark', language: 'th', concentrationThreshold: 55, usdThbRate: '35.12' })
    const stamp = (await get(a)).json().usdThbRateUpdatedAt

    await patch(a, { theme: null })
    expect((await row(u))[0]).toMatchObject({ theme: null, language: 'th', th: 55, rate: '35.120000' })
    await patch(a, { theme: 'dark' })
    await patch(a, { language: null })
    expect((await row(u))[0]).toMatchObject({ theme: 'dark', language: null, th: 55 })
    await patch(a, { concentrationThreshold: 60 })
    const empty = await patch(a, {})

    expect((await row(u))[0]).toMatchObject({ theme: 'dark', th: 60, rate: '35.120000' })
    expect(empty.json()).toMatchObject({ theme: 'dark', concentrationThreshold: 60 })
    expect((await get(a)).json().usdThbRateUpdatedAt).toBe(stamp)
  })

  it('TC-A-1854 twenty concurrent saves and five first-time saves leave one row each', async () => {
    const u = newUserId()
    const a = await t.appFor(u)
    const fresh = await Promise.all(Array.from({ length: 5 }, async () => ({ id: newUserId() })))
    const apps = await Promise.all(fresh.map((f) => t.appFor(f.id)))

    const all = await Promise.all([
      ...Array.from({ length: 20 }, (_, i) => patch(a, { theme: i % 2 ? 'light' : 'dark' })),
      ...apps.map((app) => patch(app, { theme: 'system' })),
    ])

    expect(all.map((r) => r.statusCode)).toEqual(Array(25).fill(200))
    const mine = await row(u)
    expect(mine).toHaveLength(1)
    expect(['dark', 'light']).toContain(mine[0].theme)
    for (const f of fresh) expect((await row(f.id)).map((r) => r.theme)).toEqual(['system'])
  })

  it('TC-A-1855 the backup does not carry the theme, in JSON or CSV', async () => {
    const u = newUserId()
    const a = await t.appFor(u)
    await a.inject({ method: 'POST', url: '/stocks', payload: { ticker: 'AAA', name: 'AAA Inc', market: 'US', exchange: 'NASDAQ' } })
    await patch(a, { theme: 'dark', language: 'th' })

    const json = (await a.inject({ method: 'GET', url: '/exports/backup.json' })).json()
    const csv = (await a.inject({ method: 'GET', url: '/exports/backup.csv' })).payload
    await patch(a, { theme: null, language: null })
    const jsonAfter = (await a.inject({ method: 'GET', url: '/exports/backup.json' })).json()
    const csvAfter = (await a.inject({ method: 'GET', url: '/exports/backup.csv' })).payload

    expect(Object.keys(json.settings)).not.toContain('theme')
    expect(Object.keys(json.settings)).not.toContain('language')
    expect(JSON.stringify(json)).not.toMatch(/"theme"/)
    expect(csvAfter).toBe(csv)
    expect(jsonAfter.settings).toEqual(json.settings)
    expect(jsonAfter.stocks).toEqual(json.stocks)
  })

  it('TC-A-1856 the OpenAPI document lists theme on both operations and keeps bearerAuth', async () => {
    const a = await t.appFor(newUserId())

    const doc = (await a.inject({ method: 'GET', url: '/openapi.json' })).json()

    const op = doc.paths['/settings']
    const body = op.patch.requestBody.content['application/json'].schema
    expect(JSON.stringify(body.properties.theme)).toMatch(/light/)
    expect(JSON.stringify(body.properties.theme)).toMatch(/system/)
    expect(body.required ?? []).not.toContain('theme')
    expect(Object.keys(op.get.responses['200'].content['application/json'].schema.properties)).toContain('theme')
    expect(op.get.security).toEqual(op.patch.security)
    expect(JSON.stringify(op.patch.security)).toContain('bearerAuth')
  })
})
