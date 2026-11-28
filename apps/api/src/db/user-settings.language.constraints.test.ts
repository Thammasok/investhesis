import type { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, type DbHandle } from './client.ts'
import { deleteUserRows, newUserId, testDatabaseUrl } from '../../test/db.ts'

// TC-A-1009 (i18n v2.0 T-008): the CHECK on app.user_settings.language, reached through SQL only.
let handle: DbHandle
let pool: Pool
const U = newUserId()

beforeAll(async () => {
  handle = createDb({ databaseUrl: testDatabaseUrl, dbPoolMax: 2 })
  pool = handle.pool
  await pool.query('insert into app.user_settings (user_id) values ($1)', [U])
})
afterAll(async () => {
  await deleteUserRows(handle, U)
  await handle.close()
})

const language = async () => (await pool.query('select language from app.user_settings where user_id = $1', [U])).rows[0].language as string | null
const setTo = (value: string | null) => pool.query('update app.user_settings set language = $1 where user_id = $2', [value, U])
const code = async (p: Promise<unknown>) => {
  try {
    await p
    return 'ok'
  } catch (e) {
    return (e as { code?: string }).code ?? 'error'
  }
}

describe('user_settings.language check', () => {
  it('TC-A-1009 en, th and NULL are accepted by update', async () => {
    for (const value of ['en', 'th', null]) {
      expect(await code(setTo(value))).toBe('ok')
      expect(await language()).toBe(value)
    }
  })

  it('TC-A-1009 every other text fails with 23514 and leaves the previous value', async () => {
    await setTo('th')
    for (const bad of ['fr', '', 'TH', 'th ', ' th', 'th-TH']) {
      expect([bad, await code(setTo(bad))]).toEqual([bad, '23514'])
      expect(await language()).toBe('th')
    }
  })

  it('TC-A-1009 an insert with an invalid language fails with 23514 and creates no row', async () => {
    const other = newUserId()

    const outcome = await code(pool.query("insert into app.user_settings (user_id, language) values ($1, 'xx')", [other]))

    expect(outcome).toBe('23514')
    expect((await pool.query('select 1 from app.user_settings where user_id = $1', [other])).rowCount).toBe(0)
  })
})
