import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BackupV12 } from '@investhesis/domain'
import { buildApp } from '../../app.ts'
import { AppError } from '../../lib/app-error.ts'
import { loadConfig } from '../../config/env.ts'
import { baseEnv } from '../../../test/env.ts'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'

// TC-A-1001..1008, 1011..1013 (i18n v2.0 T-008). TC-A-1000 is proved by TC-U-1002 in settings.routes.test.ts.
const NOW = new Date('2026-11-27T09:30:00.000Z')
let t: TestApp
let app: FastifyInstance

beforeAll(async () => {
  t = await buildTestApp(newUserId(), { now: () => NOW })
  app = t.app
})
afterAll(() => t.cleanup())

const get = (a: FastifyInstance = app) => a.inject({ method: 'GET', url: '/settings' })
const patch = (payload: unknown, a: FastifyInstance = app) =>
  a.inject({ method: 'PATCH', url: '/settings', payload: payload as object })
const row = async (id: string) =>
  (await t.handle.pool.query('select * from app.user_settings where user_id = $1', [id])).rows[0] as
    | { language: string | null; concentration_threshold: number; usd_thb_rate: string | null; usd_thb_rate_updated_at: Date | null }
    | undefined
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const DEFAULTS = { concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null, language: null, theme: null }

describe('language setting', () => {
  it('TC-A-1001 saving th and then en round-trips through GET and creates one row with the defaults', async () => {
    const u = newUserId()
    const a = await t.appFor(u)

    const th = await patch({ language: 'th' }, a)
    const between = await get(a)
    const en = await patch({ language: 'en' }, a)

    expect([th.statusCode, th.json().language]).toEqual([200, 'th'])
    expect(between.json().language).toBe('th')
    expect([en.statusCode, en.json().language]).toEqual([200, 'en'])
    const stored = await row(u)
    expect(stored).toMatchObject({ language: 'en', concentration_threshold: 40, usd_thb_rate: null })
  })

  it('TC-A-1002 null clears the column to SQL NULL and leaves the threshold, rate and rate date alone', async () => {
    const u = newUserId()
    const a = await t.appFor(u)
    const saved = (await patch({ language: 'th', concentrationThreshold: 55, usdThbRate: '35.12' }, a)).json()

    const res = await patch({ language: null }, a)

    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ ...saved, language: null })
    const isNull = await t.handle.pool.query('select language is null as n, language::text as text from app.user_settings where user_id = $1', [u])
    expect(isNull.rows[0]).toEqual({ n: true, text: null })
  })

  it('TC-A-1003 every wrong language value is a 400 on the path language and leaves th stored', async () => {
    const u = newUserId()
    const a = await t.appFor(u)
    await patch({ language: 'th' }, a)

    const wrong: unknown[] = ['TH', 'En', 'th-TH', 'fr', '', ' th', 'th ', 1, true, ['th'], {}]
    for (const language of wrong) {
      const res = await patch({ language }, a)

      expect([res.statusCode, JSON.stringify(language)]).toEqual([400, JSON.stringify(language)])
      expect(res.json().code).toBe('validation_failed')
      const errors = res.json().errors as { path: string; message: string }[]
      expect(errors.map((e) => e.path)).toEqual(['language'])
      expect(typeof language === 'string' ? errors[0]?.message : 'must be one of: en, th').toBe('must be one of: en, th')
      expect((await row(u))?.language).toBe('th')
    }
  })

  it('TC-A-1004 other fields keep the language, and a bad language rejects the whole body', async () => {
    const u = newUserId()
    const a = await t.appFor(u)
    await patch({ language: 'th', concentrationThreshold: 55, usdThbRate: '35.12' }, a)

    const threshold = await patch({ concentrationThreshold: 60 }, a)
    const rate = await patch({ usdThbRate: null }, a)
    const both = await patch({ language: 'en', concentrationThreshold: 70 }, a)
    const invalid = await patch({ language: 'invalid', concentrationThreshold: 80 }, a)

    expect(threshold.json()).toMatchObject({ language: 'th', concentrationThreshold: 60 })
    expect(rate.json()).toMatchObject({ language: 'th', usdThbRate: null, usdThbRateUpdatedAt: null })
    expect(both.json()).toMatchObject({ language: 'en', concentrationThreshold: 70 })
    expect(invalid.statusCode).toBe(400)
    expect(await row(u)).toMatchObject({ language: 'en', concentration_threshold: 70 })
  })

  it('TC-A-1005 an empty body creates no row for a new user and keeps th and the rate date for a saved one', async () => {
    const fresh = newUserId()
    const a = await t.appFor(fresh)
    const first = await patch({}, a)
    const created = await row(fresh)

    const saved = newUserId()
    const b = await t.appFor(saved)
    const before = (await patch({ language: 'th', usdThbRate: '35.5' }, b)).json()
    await sleep(15)
    const second = await patch({}, b)

    expect(first.json()).toEqual(DEFAULTS)
    expect(created).toBeUndefined()
    expect(second.json()).toEqual(before)
    expect(second.json().language).toBe('th')
  })

  it('TC-A-1007 two users: neither save nor clear reaches the other, each has one row', async () => {
    const U = newUserId()
    const V = newUserId()
    const aU = await t.appFor(U)
    const aV = await t.appFor(V)
    await patch({ language: 'th' }, aV)

    await patch({ language: 'en' }, aU)
    const vAfterU = (await get(aV)).json().language
    await patch({ language: null }, aV)
    const uAfterV = (await get(aU)).json().language
    const sneaky = await patch({ userId: V, language: 'th' }, aU)
    const query = await aU.inject({ method: 'GET', url: `/settings?userId=${V}` })

    expect(vAfterU).toBe('th')
    expect(uAfterV).toBe('en')
    expect(sneaky.statusCode).toBe(400)
    expect(query.json().language).toBe('en')
    const total = await t.handle.pool.query('select user_id from app.user_settings where user_id = any($1)', [[U, V]])
    expect(total.rows.map((r) => r.user_id).sort()).toEqual([U, V].sort())
  })

  it('TC-A-1008 the backup holds no language key, validates as BackupV11 and does not depend on the language', async () => {
    const u = newUserId()
    const w = newUserId()
    const a = await t.appFor(u)
    const b = await t.appFor(w)
    const seed = async (x: FastifyInstance) => {
      const stock = await x.inject({ method: 'POST', url: '/stocks', payload: { ticker: 'PTT', market: 'TH', exchange: 'SET', name: 'ปตท.', holding: { shares: '10', averageCost: '34.5' } } })
      const list = await x.inject({ method: 'POST', url: '/lists', payload: { name: 'Core' } })
      await x.inject({ method: 'POST', url: `/lists/${list.json().id}/stocks`, payload: { stockId: stock.json().id } })
      await x.inject({ method: 'PATCH', url: '/settings', payload: { concentrationThreshold: 35 } })
      await x.inject({ method: 'POST', url: `/stocks/${stock.json().id}/theses`, payload: { type: 'buy', date: '2026-11-20', note: 'note' } })
    }
    await seed(a)
    await seed(b)
    await patch({ language: 'th' }, a)

    const jsonTh = (await a.inject({ method: 'GET', url: '/exports/backup.json' })).payload
    const csvTh = (await a.inject({ method: 'GET', url: '/exports/backup.csv' })).payload
    await patch({ language: 'en' }, a)
    const jsonEn = (await a.inject({ method: 'GET', url: '/exports/backup.json' })).payload
    const csvEn = (await a.inject({ method: 'GET', url: '/exports/backup.csv' })).payload
    const csvNull = (await b.inject({ method: 'GET', url: '/exports/backup.csv' })).payload
    const parsed = JSON.parse(jsonTh)

    expect(BackupV12.safeParse(parsed).success).toBe(true)
    expect(parsed.formatVersion).toBe(12)
    expect(Object.keys(parsed.settings).sort()).toEqual(['concentrationThreshold', 'usdThbRate', 'usdThbRateUpdatedAt'])
    expect(jsonTh).not.toMatch(/"language"/)
    expect(jsonTh).toBe(jsonEn)
    expect(csvTh).toBe(csvEn)
    expect(csvTh).toBe(csvNull)
  })

  it('TC-A-1011 the OpenAPI settings schemas allow en, th and null, do not require language and keep bearerAuth', async () => {
    const spec = (await app.inject({ method: 'GET', url: '/openapi.json' })).json()
    const patchOp = spec.paths['/settings'].patch
    const body = patchOp.requestBody.content['application/json'].schema
    const lang = body.properties.language
    const ok = spec.paths['/settings'].get.responses['200'].content['application/json'].schema

    const kinds = JSON.stringify(lang)
    expect(kinds).toContain('"en"')
    expect(kinds).toContain('"th"')
    expect(kinds).toContain('null')
    expect(body.required ?? []).not.toContain('language')
    expect(JSON.stringify(ok.properties.language)).toContain('"th"')
    for (const op of [spec.paths['/settings'].get, patchOp]) expect(JSON.stringify(op.security ?? spec.security)).toContain('bearerAuth')
    expect(Object.keys(spec.paths).sort()).toEqual([
      '/ai/active', '/ai/connections', '/ai/connections/{provider}', '/ai/connections/{provider}/check',
      '/chains', '/chains/restore', '/chains/{id}', '/chains/{id}/move', '/chains/{id}/stocks',
      '/chains/{id}/stocks/remove', '/chains/{id}/stocks/{stockId}', '/exports/backup.csv', '/exports/backup.json', '/financials/template.csv', '/financials/template.json', '/health', '/imports', '/imports/preview',
      '/imports/template.csv', '/imports/template.xlsx', '/lists', '/lists/{id}', '/lists/{id}/stocks',
      '/lists/{id}/stocks/{stockId}', '/me', '/outside-companies', '/outside-companies/{id}', '/outside-companies/{id}/link', '/portfolios', '/portfolios/restore', '/portfolios/{id}', '/portfolios/{id}/cash', '/portfolios/{id}/cash/restore', '/portfolios/{id}/cash/{entryId}', '/portfolios/{id}/move', '/portfolios/{id}/transactions', '/ready',
      '/relations', '/relations/restore', '/relations/{id}', '/settings', '/stocks', '/stocks/{id}', '/stocks/{id}/favorite', '/stocks/{stockId}/ceo-years', '/stocks/{stockId}/ceo-years/restore', '/stocks/{stockId}/ceo-years/{ceoYearId}', '/stocks/{stockId}/financials', '/stocks/{stockId}/financials/periods', '/stocks/{stockId}/financials/periods/restore', '/stocks/{stockId}/financials/periods/{periodId}', '/stocks/{stockId}/relations', '/stocks/{stockId}/relations/paste',
      '/stocks/{stockId}/relations/paste/preview', '/stocks/{stockId}/theses',
      '/stocks/{stockId}/theses/restore', '/stocks/{stockId}/theses/{thesisId}', '/stocks/{stockId}/transactions', '/stocks/{stockId}/transactions/restore', '/stocks/{stockId}/transactions/{id}', '/stocks/{stockId}/watch-points', '/stocks/{stockId}/watch-points/restore', '/watch-points/{id}',
      '/stocks/{stockId}/financials/import', '/stocks/{stockId}/financials/import/preview',
      '/watch-points/{id}/move', '/notes', '/notes/{id}', '/notes/{id}/pin', '/notes/restore', '/stocks/{stockId}/notes',
    ].sort())
  })

  it('TC-A-1012 twenty concurrent saves and five first-time upserts all answer 200 and keep one row per user', async () => {
    const u = newUserId()
    const a = await t.appFor(u)
    const fresh = Array.from({ length: 5 }, () => newUserId())
    const freshApps = await Promise.all(fresh.map((id) => t.appFor(id)))

    const results = await Promise.all([
      ...Array.from({ length: 20 }, (_, i) => patch({ language: i % 2 === 0 ? 'th' : 'en' }, a)),
      ...freshApps.map((x) => patch({ language: 'th' }, x)),
    ])

    expect(results.map((r) => r.statusCode)).toEqual(Array(25).fill(200))
    expect(['th', 'en']).toContain((await row(u))?.language)
    const counts = await t.handle.pool.query('select user_id, count(*) n from app.user_settings where user_id = any($1) group by user_id', [[u, ...fresh]])
    expect(counts.rows.map((r) => Number(r.n))).toEqual(Array(6).fill(1))
  })

  it('TC-A-1013 problem answers keep English detail, the same code and the same field messages for every saved language', async () => {
    const make = async (language: 'th' | 'en' | null) => {
      const x = await t.appFor(newUserId())
      if (language) await patch({ language }, x)
      await x.inject({ method: 'POST', url: '/lists', payload: { name: 'Core' } })
      return x
    }
    const outcomes = async (x: FastifyInstance) => {
      const calls = [
        await x.inject({ method: 'POST', url: '/stocks', payload: { ticker: '', market: 'US' } }),
        await x.inject({ method: 'GET', url: '/stocks/0192f0a0-0000-7000-8000-000000001013' }),
        await x.inject({ method: 'POST', url: '/lists', payload: { name: 'Core' } }),
      ]
      return calls.map((r) => {
        const { requestId: _r, ...rest } = r.json()
        return { status: r.statusCode, type: r.headers['content-type'], body: rest }
      })
    }

    const th = await outcomes(await make('th'))
    const en = await outcomes(await make('en'))
    const none = await outcomes(await make(null))

    expect(th.map((o) => o.status)).toEqual([400, 404, 409])
    expect(th.map((o) => o.type)).toEqual(Array(3).fill('application/problem+json; charset=utf-8'))
    expect(en).toEqual(th)
    expect(none).toEqual(th)
    for (const o of th) expect(JSON.stringify(o.body)).not.toMatch(/[฀-๿]/)

    const config = loadConfig({ ...baseEnv, AUTH_MODE: 'mock' })
    const denied = await buildApp({
      config,
      resolveIdentity: async () => { throw new AppError({ status: 401, code: 'unauthenticated' }) },
      logStream: { write() {} },
    })
    const unauth = await denied.inject({ method: 'GET', url: '/settings' })
    const noDb = await buildApp({ config, logStream: { write() {} } })
    const unavailable = await noDb.inject({ method: 'GET', url: '/settings' })
    await denied.close()
    await noDb.close()
    expect([unauth.statusCode, unauth.json().code]).toEqual([401, 'unauthenticated'])
    expect([unavailable.statusCode, unavailable.json().code]).toEqual([503, 'db_unavailable'])
    for (const r of [unauth, unavailable]) expect(r.payload).not.toMatch(/[฀-๿]/)
  })
})
