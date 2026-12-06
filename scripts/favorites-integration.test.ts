import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminCreateUser, API, psql, publishableKey, signedIn } from './lib/stack.ts'

/** Favorite stocks: the flag lives on `app.stocks`, which the Data API cannot reach (needs `pnpm db:start`). */
const userId = randomUUID()
const stockId = randomUUID()

beforeAll(() => {
  psql(`insert into app.stocks (id, user_id, market, exchange, currency, ticker, name, favorite) values ('${stockId}', '${userId}', 'US', 'NASDAQ', 'USD', 'TCFAV', 'TC favorite stock', true);`)
})
afterAll(() => {
  psql(`delete from app.stocks where id = '${stockId}';`)
})

describe('favorite flag privacy and migration shape', () => {
  it('TC-A-1777: no REST verb on stocks reaches the favorite flag, for anon and a signed-in user', async () => {
    const user = await adminCreateUser()
    const { session } = await signedIn(user.email)
    for (const token of [undefined, session.access_token]) {
      for (const profile of ['app', null]) {
        for (const method of ['GET', 'PATCH']) {
          const res = await fetch(`${API}/rest/v1/stocks?select=favorite`, {
            method,
            headers: {
              apikey: publishableKey(),
              authorization: `Bearer ${token ?? publishableKey()}`,
              'content-type': 'application/json',
              ...(profile && { 'accept-profile': profile, 'content-profile': profile }),
            },
            ...(method === 'PATCH' ? { body: JSON.stringify({ favorite: false }) } : {}),
          })
          const text = await res.text()
          expect([401, 403, 404, 406], `${method} ${profile}: ${res.status}`).toContain(res.status)
          expect(text).not.toContain('TCFAV')
        }
      }
    }
  })

  it('TC-A-1778: the column is boolean, not null, default false, and the seeded row kept its value', () => {
    const shape = psql(`select data_type, is_nullable, column_default from information_schema.columns where table_schema='app' and table_name='stocks' and column_name='favorite';`).out
    expect(shape).toContain('boolean')
    expect(shape).toContain('NO')
    expect(shape).toContain('false')
    expect(psql(`select favorite from app.stocks where id = '${stockId}';`).out).toBe('t')
  })
})
