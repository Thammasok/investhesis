import { randomBytes, randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { createDb } from './client.ts'
import { testDatabaseUrl } from '../../test/db.ts'

const handle = createDb({ databaseUrl: testDatabaseUrl, dbPoolMax: 2 })
const U = randomUUID()
const V = randomUUID()
afterAll(async () => {
  await handle.pool.query('delete from app.ai_connections where user_id = any($1)', [[U, V]])
  await handle.close()
})

const insert = (user: string, over: Record<string, unknown> = {}) => {
  const row = { provider: 'anthropic', model: 'm', key_ciphertext: randomBytes(30), key_nonce: randomBytes(12), key_hint: 'abcd', ...over }
  const cols = Object.keys(row)
  return handle.pool.query(
    `insert into app.ai_connections (user_id, ${cols.join(', ')}) values ($1, ${cols.map((_, i) => `$${i + 2}`).join(', ')}) returning *`,
    [user, ...Object.values(row)],
  )
}
const code = async (p: Promise<unknown>) => ((await p.then(() => ({}), (e) => e)) as { code?: string; constraint?: string })

describe('ai_connections constraints', () => {
  it('TC-A-2911 TC-A-2949 refuses a second active row, a bad provider, a half check and a short nonce', async () => {
    await insert(U, { provider: 'anthropic', is_active: true })
    expect(await code(insert(U, { provider: 'openai', is_active: true }))).toMatchObject({ code: '23505', constraint: 'ai_connections_one_active' })
    expect(await code(insert(U, { provider: 'azure' }))).toMatchObject({ code: '23514' })
    expect(await code(insert(U, { provider: 'gemini', check_status: 'connected' }))).toMatchObject({ code: '23514' })
    expect(await code(insert(U, { provider: 'gemini', checked_at: new Date() }))).toMatchObject({ code: '23514' })
    expect(await code(insert(U, { provider: 'gemini', key_nonce: randomBytes(8) }))).toMatchObject({ code: '23514' })
    expect(await code(insert(U, { provider: 'gemini', key_nonce: randomBytes(13) }))).toMatchObject({ code: '23514' })
    expect(await code(insert(U, { provider: 'gemini', check_status: 'bogus', checked_at: new Date() }))).toMatchObject({ code: '23514' })
  })

  it('TC-A-2949 refuses bad model, hint, a second row per pair and a null key; accepts other investors and inactive rows', async () => {
    for (const model of ['', 'x'.repeat(101), 'a b']) expect(await code(insert(V, { model }))).toMatchObject({ code: '23514' })
    for (const key_hint of ['abc', 'abcde']) expect(await code(insert(V, { key_hint }))).toMatchObject({ code: '23514' })
    expect(await code(insert(V, { key_ciphertext: null }))).toMatchObject({ code: '23502' })
    const first = await insert(V, { provider: 'openai', is_active: true })
    expect(first.rows[0]).toMatchObject({ key_version: 1, is_active: true })
    expect(await code(insert(V, { provider: 'openai' }))).toMatchObject({ code: '23505' })
    await insert(V, { provider: 'gemini' })
    await insert(V, { provider: 'anthropic' })
    const dflt = await insert(randomUUID(), { provider: 'gemini' })
    expect(dflt.rows[0]).toMatchObject({ is_active: false, key_version: 1 })
    await handle.pool.query('delete from app.ai_connections where user_id = $1', [dflt.rows[0].user_id])
  })
})
