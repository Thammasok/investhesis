import { must } from '../../../test/chains.ts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, type TestApp } from '../../../test/db.ts'

// Value chains v2.0 T-012: TC-A-1352 (the OpenAPI document is the contract).
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

type Op = { security?: unknown; responses: Record<string, unknown>; requestBody?: unknown }
const EXPECTED: [string, string[]][] = [
  ['/chains', ['get', 'post']],
  ['/chains/{id}', ['patch', 'delete']],
  ['/chains/{id}/move', ['post']],
  ['/chains/restore', ['post']],
  ['/chains/{id}/stocks', ['post']],
  ['/chains/{id}/stocks/remove', ['post']],
  ['/chains/{id}/stocks/{stockId}', ['patch', 'delete']],
]

describe('TC-A-1352 the OpenAPI document', () => {
  it('TC-A-1352 /chains* is exactly the designed set, every operation needs bearerAuth, and /chains/rename is gone', async () => {
    const spec = (await t.app.inject({ url: '/openapi.json' })).json() as { paths: Record<string, Record<string, Op>> }

    const chainPaths = Object.keys(spec.paths).filter((p) => p.startsWith('/chains')).sort()
    expect(chainPaths).toEqual(EXPECTED.map(([p]) => p).sort())
    for (const [path, methods] of EXPECTED) {
      expect(Object.keys(must(spec.paths[path])).sort()).toEqual([...methods].sort())
      for (const method of methods) expect(must(must(spec.paths[path])[method]).security).toEqual([{ bearerAuth: [] }])
    }
    expect((await t.app.inject({ method: 'POST', url: '/chains/rename', payload: { from: 'a', to: 'b' } })).statusCode).toBe(404)
  })

  it('TC-A-1352 the stock schema has chains and no legacy keys, and the 409 problems are documented', async () => {
    const spec = (await t.app.inject({ url: '/openapi.json' })).json() as { paths: Record<string, Record<string, Op>>; components?: { schemas?: Record<string, unknown> } }
    const text = JSON.stringify(spec)

    const stockOk = JSON.stringify((must(spec.paths['/stocks/{id}']).get as Op).responses['200'])
    expect(stockOk).toContain('chains')
    expect(stockOk).not.toContain('valueChain')
    for (const [path, ops] of Object.entries(spec.paths)) {
      if (!path.startsWith('/chains')) continue
      for (const [method, op] of Object.entries(ops)) {
        expect(Object.keys(op.responses)).toEqual(expect.arrayContaining(method === 'get' ? ['401'] : ['401', '400']))
      }
    }
    expect(Object.keys((must(spec.paths['/chains']).post as Op).responses)).toContain('409')
    expect(Object.keys((must(spec.paths['/chains/restore']).post as Op).responses)).toContain('409')
    expect(text).toContain('chainId')
    expect(text).not.toContain('/chains/rename')
  })
})
