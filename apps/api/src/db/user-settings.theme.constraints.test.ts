import type { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, type DbHandle } from './client.ts'
import { deleteUserRows, newUserId, testDatabaseUrl } from '../../test/db.ts'

// TC-U-1806 (ui-theme v1.0 T-001): the CHECK on app.user_settings.theme, reached through SQL only.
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

const theme = async () => (await pool.query('select theme from app.user_settings where user_id = $1', [U])).rows[0].theme as string | null
const setTo = (value: string | null) => pool.query('update app.user_settings set theme = $1 where user_id = $2', [value, U])
const code = async (p: Promise<unknown>) => {
  try {
    await p
    return 'ok'
  } catch (e) {
    return (e as { code?: string }).code ?? 'error'
  }
}

describe('user_settings.theme check', () => {
  it('TC-U-1806 light, dark, system and NULL are accepted', async () => {
    for (const value of ['light', 'dark', 'system', null]) {
      expect(await code(setTo(value))).toBe('ok')
      expect(await theme()).toBe(value)
    }
  })

  it('TC-U-1806 every other text fails with 23514 and leaves the previous value', async () => {
    await setTo('dark')
    for (const bad of ['blue', '', 'Dark', 'dark ', 'auto']) {
      expect([bad, await code(setTo(bad))]).toEqual([bad, '23514'])
      expect(await theme()).toBe('dark')
    }
  })
})
