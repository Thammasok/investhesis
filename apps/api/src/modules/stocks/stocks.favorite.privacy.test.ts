import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, type TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

const logs: string[] = []
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(undefined, { logStream: { write: (line: string) => void logs.push(line) } })
})
afterAll(() => t.cleanup())

describe('favorite route logs', () => {
  it('TC-A-1779 no ticker or name reaches a log line and no body is logged', async () => {
    const id = await seedStock(t.handle, t.userId, 'ZQXJFAV')
    await t.handle.pool.query("update app.stocks set name = 'Sentinel Favorite Holdings' where id = $1", [id])
    const put = (favorite: unknown, url = `/stocks/${id}/favorite`) => t.app.inject({ method: 'PUT', url, payload: { favorite } })
    expect((await put(true)).statusCode).toBe(200)
    expect((await put(false)).statusCode).toBe(200)
    expect((await put(true, '/stocks/0192f0a0-0000-7000-8000-0000000000fc/favorite')).statusCode).toBe(404)
    expect((await put('yes')).statusCode).toBe(400)
    const all = logs.join('\n')
    expect(all.length).toBeGreaterThan(0)
    expect(all).not.toContain('ZQXJFAV')
    expect(all).not.toContain('Sentinel Favorite Holdings')
    // The stock id is in the request URL, which the app-wide request log writes for every route; this slice does not change that.
    expect(all).not.toContain('"favorite":true')
  })
})
