import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminCreateUser, API, psql, publishableKey, signedIn } from './lib/stack.ts'

/** ui-theme v1.0 T-005: the theme column, its migration on populated data, and who can reach it (needs `pnpm db:start`). */
const dir = new URL('../supabase/migrations/', import.meta.url)
const MIGRATION = readdirSync(dir).find((f) => /_user_theme\.sql$/.test(f)) ?? ''
const migration = MIGRATION ? readFileSync(new URL(MIGRATION, dir), 'utf8') : ''
const userId = randomUUID()

beforeAll(() => {
  psql(`insert into app.user_settings (user_id, concentration_threshold, usd_thb_rate, usd_thb_rate_updated_at, language, theme)
        values ('${userId}', 55, 35.12, '2026-11-20T10:00:00Z', 'th', 'dark');`)
})
afterAll(() => {
  psql(`delete from app.user_settings where user_id = '${userId}';`)
})

describe('ui-theme T-001: the theme column', () => {
  it('TC-A-1859 the migration file is found by name, and replayed on populated rows it leaves every old value and a NULL theme', () => {
    expect(MIGRATION, 'a *_user_theme.sql migration exists').not.toBe('')
    const r = psql(
      `\\set ON_ERROR_STOP on\nbegin;\nalter table app.user_settings drop column theme;\n${migration}\n` +
        `select concentration_threshold || '|' || usd_thb_rate || '|' || language from app.user_settings where user_id = '${userId}';\n` +
        `select count(*) from app.user_settings where theme is not null;\n` +
        `savepoint s;\ndo $$ begin update app.user_settings set theme = 'blue'; exception when check_violation then raise notice 'check_violation'; end $$;\nrollback;`,
    )

    expect(r.status, r.err).toBe(0)
    const lines = r.out.split('\n')
    expect(lines).toContain('55|35.120000|th')
    expect(lines).toContain('0')
    expect(r.err).toContain('check_violation')
  })

  it('TC-A-1859 the column is nullable text without a default, the CHECK refuses other values, a second run fails cleanly', () => {
    const col = psql(
      `select data_type || ' ' || is_nullable || ' ' || coalesce(column_default, 'none') from information_schema.columns where table_schema = 'app' and table_name = 'user_settings' and column_name = 'theme';`,
    )
    const bad = psql(`\\set ON_ERROR_STOP on\nupdate app.user_settings set theme = 'blue' where user_id = '${userId}';`)
    const again = psql(`\\set ON_ERROR_STOP on\n${migration}`)

    expect(col.out).toBe('text YES none')
    expect(bad.status).not.toBe(0)
    expect(bad.err).toMatch(/check|23514/i)
    expect(again.status).not.toBe(0)
    expect(again.err).toMatch(/already exists/)
    expect(psql(`select theme from app.user_settings where user_id = '${userId}';`).out).toBe('dark')
  })

  it('TC-A-1858 RLS is on with no policy, and no role holds a privilege on the column', () => {
    const rls = psql(`select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and relname = 'user_settings';`)
    const policies = psql(`select count(*) from pg_policies where schemaname = 'app' and tablename = 'user_settings';`)
    expect([rls.out, policies.out]).toEqual(['t', '0'])
    for (const role of ['anon', 'authenticated']) {
      for (const priv of ['SELECT', 'UPDATE', 'INSERT']) {
        expect([role, priv, psql(`select has_column_privilege('${role}', 'app.user_settings', 'theme', '${priv}');`).out]).toEqual([role, priv, 'f'])
      }
    }
  })

  it('TC-A-1858 the Data API refuses read, update and insert for the anon key and for a signed-in user', async () => {
    const user = await adminCreateUser()
    const { session } = await signedIn(user.email)
    const headers = (token: string) => ({ apikey: publishableKey(), authorization: `Bearer ${token}`, 'accept-profile': 'app', 'content-profile': 'app', 'content-type': 'application/json' })

    for (const token of [publishableKey(), session.access_token]) {
      const read = await fetch(`${API}/rest/v1/user_settings?select=theme`, { headers: headers(token) })
      const patch = await fetch(`${API}/rest/v1/user_settings?user_id=eq.${userId}`, { method: 'PATCH', headers: headers(token), body: JSON.stringify({ theme: 'light' }) })
      const post = await fetch(`${API}/rest/v1/user_settings`, { method: 'POST', headers: headers(token), body: JSON.stringify({ user_id: randomUUID(), theme: 'light' }) })
      for (const res of [read, patch, post]) {
        const text = await res.text()
        expect(res.ok, `REST answered ${res.status}`).toBe(false)
        expect(text).not.toContain(userId)
      }
    }
    expect(psql(`select theme from app.user_settings where user_id = '${userId}';`).out).toBe('dark')
  })
})
