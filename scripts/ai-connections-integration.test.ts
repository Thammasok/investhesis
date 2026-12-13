import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminCreateUser, API, psql, publishableKey, signedIn } from './lib/stack.ts'

/** AI providers T-004: the table is private to the API role and the migration is safe on populated data (needs `pnpm db:start`). */
const userId = randomUUID()
const MIGRATION = '20261214000000_ai_connections.sql'

beforeAll(() => {
  psql(`insert into app.ai_connections (user_id, provider, model, key_ciphertext, key_nonce, key_hint, is_active) values ('${userId}', 'anthropic', 'm', '\\x00112233445566778899aabbccddeeff00', '\\x000102030405060708090a0b', 'abcd', true);`)
})
afterAll(() => {
  psql(`delete from app.ai_connections where user_id = '${userId}';`)
})

describe('ai connections T-004: the table and its migration', () => {
  it('TC-A-2950: row level security is on with no policy, the partial unique index and checks exist', () => {
    const rls = psql(`select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and relname = 'ai_connections';`)
    const policies = psql(`select count(*) from pg_policies where schemaname = 'app' and tablename = 'ai_connections';`)
    expect([rls.out, policies.out]).toEqual(['t', '0'])
    expect(psql(`select indexdef from pg_indexes where schemaname = 'app' and indexname = 'ai_connections_one_active';`).out).toMatch(/UNIQUE INDEX .*\(user_id\) WHERE is_active/)
    expect(Number(psql(`select count(*) from pg_constraint c join pg_class t on t.oid = c.conrelid where t.relname = 'ai_connections' and c.contype = 'c';`).out)).toBeGreaterThanOrEqual(6)
  })

  it('TC-A-2950: the Data API refuses read and write with the anon key and a user token; no privilege for anon or authenticated', async () => {
    const user = await adminCreateUser()
    const { session } = await signedIn(user.email)
    const headers = (token: string) => ({ apikey: publishableKey(), authorization: `Bearer ${token}`, 'accept-profile': 'app', 'content-profile': 'app', 'content-type': 'application/json' })
    for (const token of [publishableKey(), session.access_token]) {
      const read = await fetch(`${API}/rest/v1/ai_connections`, { headers: headers(token) })
      expect(read.ok).toBe(false)
      expect(await read.text()).not.toContain(userId)
      const write = await fetch(`${API}/rest/v1/ai_connections`, { method: 'POST', headers: headers(token), body: JSON.stringify({ user_id: userId, provider: 'openai', model: 'm', key_ciphertext: '\\x00', key_nonce: '\\x00', key_hint: 'abcd' }) })
      expect(write.ok).toBe(false)
    }
    for (const role of ['anon', 'authenticated']) {
      const r = psql(`\\set ON_ERROR_STOP on\nset role ${role}; select * from app.ai_connections;`)
      expect([role, r.status === 0]).toEqual([role, false])
    }
    expect(psql(`select count(*) from information_schema.role_table_grants where table_schema = 'app' and table_name = 'ai_connections' and grantee in ('anon', 'authenticated');`).out).toBe('0')
    expect(psql(`select count(*) from app.ai_connections where user_id = '${userId}';`).out).toBe('1')
  })

  it('TC-A-2950: the migration sorts last, leaves other tables as they were and fails a second apply', () => {
    const files = readdirSync(new URL('../supabase/migrations', import.meta.url)).sort()
    expect(files.at(-1)! >= MIGRATION).toBe(true)
    expect(files.filter((f) => f > '20261213000000_notes.sql')[0]).toBe(MIGRATION)
    const migration = readFileSync(new URL(`../supabase/migrations/${MIGRATION}`, import.meta.url), 'utf8')
    const existing = ['stocks', 'lists', 'theses', 'notes', 'holdings', 'share_transactions', 'portfolios', 'user_settings', 'chains', 'financial_periods']
    const digest = `select ${existing.map((t) => `(select md5(coalesce(string_agg(x::text, ',' order by x::text), '')) from app.${t} x)`).join(' || ')};`
    const before = psql(digest).out
    const r = psql(`\\set ON_ERROR_STOP on\nbegin;\ndrop table app.ai_connections;\n${migration}\n${digest}\nselect 'counts', (select count(*) from app.ai_connections);\nrollback;`)
    expect(r.status, r.err).toBe(0)
    expect(r.out.split('\n')).toContain(before)
    expect(r.out).toContain('counts|0')
    const again = psql(`\\set ON_ERROR_STOP on\nbegin;\n${migration}\nrollback;`)
    expect(again.status).not.toBe(0)
    expect(again.err).toContain('already exists')
  })
})
