import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { seedVcA } from '../../../test/chains.ts'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'

// Value chains v1.1 (Graph view): the slice adds no API, so these prove nothing moved (test-cases.md section 4).
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

describe('graph view needs no API change', () => {
  it('TC-A-1101: GET /stocks, /lists and /settings already carry every field the graph reads', async () => {
    const userId = newUserId()
    const app = await t.appFor(userId)
    await seedVcA(t.handle, userId)
    await app.inject({ method: 'PATCH', url: '/settings', payload: { usdThbRate: '36.500000' } })
    const stocks = (await app.inject({ url: '/stocks' })).json().items as Record<string, unknown>[]
    const asml = stocks.find((s) => s.ticker === 'ASML') as Record<string, unknown>
    for (const key of ['id', 'ticker', 'name', 'market', 'chains', 'holding', 'createdAt']) expect(Object.keys(asml)).toContain(key)
    expect(asml.holding).toEqual({ shares: '2.0000', averageCost: '850.0000', costCurrency: 'USD' })
    expect(Object.keys(asml.holding as object).sort()).toEqual(['averageCost', 'costCurrency', 'shares'])
    const lists = await app.inject({ url: '/lists' })
    expect(lists.statusCode).toBe(200)
    const settings = (await app.inject({ url: '/settings' })).json()
    expect(settings.usdThbRate).toBe('36.500000')
  })
})
