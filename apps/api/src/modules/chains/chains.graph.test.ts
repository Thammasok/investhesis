import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { renameVia, seedVcA } from '../../../test/chains.ts'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'

// Value chains v1.1 (Graph view): the slice adds no API, so these prove nothing moved (test-cases.md section 4).
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

const REPO = join(import.meta.dirname, '../../../../..')

describe('graph view needs no API change', () => {
  it('TC-A-1100: the OpenAPI document still has /chains/rename (post, bearerAuth, strict body) and no graph path', async () => {
    const spec = (await t.app.inject({ url: '/openapi.json' })).json()
    expect(Object.keys(spec.paths).filter((p) => p.startsWith('/chains'))).toContain('/chains/rename')
    expect(Object.keys(spec.paths['/chains/rename'])).toEqual(['post'])
    const op = spec.paths['/chains/rename'].post
    expect(op.security).toEqual([{ bearerAuth: [] }])
    const body = op.requestBody.content['application/json'].schema
    expect(Object.keys(body.properties).sort()).toEqual(['from', 'merge', 'to'])
    expect(body.required ?? []).not.toContain('merge')
    expect(JSON.stringify(Object.keys(spec.paths))).not.toMatch(/graph|chain-list|\/views?(\/|"|$)/i)
    const files = readdirSync(join(import.meta.dirname)).filter((f) => !f.endsWith('.test.ts')).sort()
    expect(files).toEqual(['chain-lock.ts', 'chain-refs.ts', 'chains.repository.ts', 'chains.routes.ts', 'chains.service.ts'])
  })

  it('TC-A-1101: GET /stocks, /lists and /settings already carry every field the graph reads', async () => {
    const userId = newUserId()
    const app = await t.appFor(userId)
    await seedVcA(t.handle, userId)
    await app.inject({ method: 'PATCH', url: '/settings', payload: { usdThbRate: '36.500000' } })
    const stocks = (await app.inject({ url: '/stocks' })).json().items as Record<string, unknown>[]
    const asml = stocks.find((s) => s.ticker === 'ASML') as Record<string, unknown>
    for (const key of ['id', 'ticker', 'name', 'market', 'valueChain', 'valueChainPosition', 'holding', 'createdAt']) expect(Object.keys(asml)).toContain(key)
    expect(asml.holding).toEqual({ shares: '2.0000', averageCost: '850.0000', costCurrency: 'USD' })
    expect(Object.keys(asml.holding as object).sort()).toEqual(['averageCost', 'costCurrency', 'shares'])
    const lists = await app.inject({ url: '/lists' })
    expect(lists.statusCode).toBe(200)
    const settings = (await app.inject({ url: '/settings' })).json()
    expect(settings.usdThbRate).toBe('36.500000')
  })

  it('TC-A-1102: the rename body the graph header sends is accepted, extra intent or total is a 400 naming the key', async () => {
    const userId = newUserId()
    const app = await t.appFor(userId)
    await seedVcA(t.handle, userId)
    const ok = await renameVia(app, { from: 'ai & semis', to: 'AI & Semis' })
    expect(ok.statusCode).toBe(200)
    expect(Object.keys(ok.json()).sort()).toEqual(['changed', 'merged', 'name'])
    for (const extra of [{ intent: 'rename-chain' }, { total: 6 }]) {
      const res = await renameVia(app, { from: 'ai & semis', to: 'AI & Semis', ...extra })
      expect(res.statusCode).toBe(400)
      expect(res.json().code).toBe('validation_failed')
      expect(JSON.stringify(res.json())).toContain(Object.keys(extra)[0] as string)
    }
  })

  it('TC-A-1103: since the slice began only the logger changed under api, domain and supabase, and no migration was added', () => {
    const files = execFileSync('git', ['diff', '--name-only', 'd8f3805^..4b45008^', '--', 'apps/api', 'packages/domain', 'supabase'], { cwd: REPO, encoding: 'utf8' })
      .split('\n')
      .filter((f) => f && !f.endsWith('chains.graph.test.ts'))
    // The slice ends before the v0.9.0 release commit (4b45008): it bumped package versions, and later
    // features change api and domain.
    // T-008 (redact the referer header) is the one approved API change of the slice
    expect(files.sort()).toEqual(['apps/api/src/lib/logger.test.ts', 'apps/api/src/lib/logger.ts'])
    const migrations = readdirSync(join(REPO, 'supabase/migrations')).sort()
    // later features add migrations after the slice; the slice itself added none (checked by the diff above)
    expect(migrations.some((f) => /_user_language\.sql$/.test(f))).toBe(true)
  })
})
