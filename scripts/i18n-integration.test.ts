import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminCreateUser, API, psql, publishableKey, signedIn } from './lib/stack.ts'

/** i18n v2.0 T-008: the language column, its migration on populated data, and who can reach it (needs `pnpm db:start`). */
const MIGRATION = '20261127000000_user_language.sql'
const dir = new URL('../supabase/migrations/', import.meta.url)
const migration = readFileSync(new URL(MIGRATION, dir), 'utf8')
const userId = randomUUID()

beforeAll(() => {
  psql(`insert into app.user_settings (user_id, concentration_threshold, usd_thb_rate, usd_thb_rate_updated_at, language)
        values ('${userId}', 55, 35.12, '2026-11-20T10:00:00Z', 'th');`)
})
afterAll(() => {
  psql(`delete from app.user_settings where user_id = '${userId}';`)
})

describe('i18n T-001: the language column and its migration', () => {
  it('TC-A-1010 the migration leaves old rows with a NULL language and unchanged figures (replayed in a rolled-back transaction)', () => {
    const before = `55|35.120000|2026-11-20 10:00:00+00`
    const r = psql(
      `\\set ON_ERROR_STOP on\nbegin;\nalter table app.user_settings drop column language;\n${migration}\n` +
        `select concentration_threshold || '|' || usd_thb_rate || '|' || usd_thb_rate_updated_at from app.user_settings where user_id = '${userId}';\n` +
        `select count(*) from app.user_settings where language is not null;\nrollback;`,
    )

    expect(r.status, r.err).toBe(0)
    const lines = r.out.split('\n')
    expect(lines).toContain(before)
    expect(lines.at(-2)).toBe('0')
    expect(psql(`select language from app.user_settings where user_id = '${userId}';`).out).toBe('th')
  })

  it('TC-A-1010 the column is nullable text without a default, RLS is on and no policy exists', () => {
    const col = psql(
      `select data_type || ' ' || is_nullable || ' ' || coalesce(column_default, 'none') from information_schema.columns where table_schema = 'app' and table_name = 'user_settings' and column_name = 'language';`,
    )
    const rls = psql(`select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and relname = 'user_settings';`)
    const policies = psql(`select count(*) from pg_policies where schemaname = 'app' and tablename = 'user_settings';`)

    expect(col.out).toBe('text YES none')
    expect(rls.out).toBe('t')
    expect(policies.out).toBe('0')
  })

  it('TC-A-1010 the Data API refuses the table for the anon key and for a signed-in user', async () => {
    const user = await adminCreateUser()
    const { session } = await signedIn(user.email)
    const rest = (token: string) =>
      fetch(`${API}/rest/v1/user_settings`, { headers: { apikey: publishableKey(), authorization: `Bearer ${token}`, 'accept-profile': 'app' } })

    for (const res of [await rest(publishableKey()), await rest(session.access_token)]) {
      const text = await res.text()
      expect(res.ok, `REST answered ${res.status}`).toBe(false)
      expect(text).not.toContain(userId)
    }
  })

  it('TC-A-1015 the language migration is applied (later migrations may follow), and anon and authenticated hold no privilege on the language column', () => {
    const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
    const applied = psql(`select version from supabase_migrations.schema_migrations where version = '${MIGRATION.split('_')[0]}';`)

    expect(files).toContain(MIGRATION)
    expect(applied.out).toBe(MIGRATION.split('_')[0])
    for (const role of ['anon', 'authenticated']) {
      for (const priv of ['SELECT', 'UPDATE', 'INSERT']) {
        const r = psql(`select has_column_privilege('${role}', 'app.user_settings', 'language', '${priv}');`)
        expect([role, priv, r.out]).toEqual([role, priv, 'f'])
      }
    }
    const owner = psql(`select language from app.user_settings where user_id = '${userId}';`)
    expect(owner.out).toBe('th')
  })
})
