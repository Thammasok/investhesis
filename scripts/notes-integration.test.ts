import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminCreateUser, API, psql, publishableKey, signedIn } from './lib/stack.ts'

/** Stock notes T-008: the table is private to the API role and the migration is safe on populated data (needs `pnpm db:start`). */
const userId = randomUUID()
const stockId = randomUUID()
const noteId = randomUUID()
const MIGRATION = '20261213000000_notes.sql'

beforeAll(() => {
  psql(`insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values ('${stockId}', '${userId}', 'US', 'NASDAQ', 'USD', 'NI2862', 'NI stock');
        insert into app.notes (id, user_id, stock_id, title, body, body_text) values ('${noteId}', '${userId}', '${stockId}', 'private title 2862', '{"type":"doc","content":[{"type":"paragraph"}]}', 'private text 2862');`)
})
afterAll(() => {
  psql(`delete from app.stocks where user_id = '${userId}';`)
})

describe('notes T-008: the table and its migration', () => {
  it('TC-A-2862: row level security is on with no policy, and the API role reads the table', () => {
    const rls = psql(`select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and relname = 'notes';`)
    const policies = psql(`select count(*) from pg_policies where schemaname = 'app' and tablename = 'notes';`)
    expect([rls.out, policies.out]).toEqual(['t', '0'])
    expect(psql(`select title from app.notes where user_id = '${userId}';`).out).toBe('private title 2862')
  })

  it('TC-A-2862: the Data API never returns a row, with the anon key or a user token, for read or write', async () => {
    const user = await adminCreateUser()
    const { session } = await signedIn(user.email)
    const headers = (token: string) => ({ apikey: publishableKey(), authorization: `Bearer ${token}`, 'accept-profile': 'app', 'content-profile': 'app', 'content-type': 'application/json' })
    for (const token of [publishableKey(), session.access_token]) {
      const read = await fetch(`${API}/rest/v1/notes`, { headers: headers(token) })
      const text = await read.text()
      expect(read.ok).toBe(false)
      expect(text).not.toContain('private title 2862')
      expect(text).not.toContain(stockId)
      const write = await fetch(`${API}/rest/v1/notes`, { method: 'POST', headers: headers(token), body: JSON.stringify({ user_id: userId, stock_id: stockId, title: 'x', body: {}, body_text: '' }) })
      expect(write.ok).toBe(false)
    }
    expect(psql(`select count(*) from app.notes where user_id = '${userId}';`).out).toBe('1')
  })

  it('TC-A-2862: the anon and authenticated roles hold no privilege on the table', () => {
    for (const role of ['anon', 'authenticated']) {
      const r = psql(`\\set ON_ERROR_STOP on\nset role ${role}; select * from app.notes;`)
      expect([role, r.status === 0]).toEqual([role, false])
      expect(r.err).toContain('permission denied for schema app')
    }
    expect(psql(`select count(*) from information_schema.role_table_grants where table_schema = 'app' and table_name = 'notes' and grantee in ('anon', 'authenticated');`).out).toBe('0')
  })

  it('TC-A-2862: both indexes exist with the columns of the design, and the migration sorts after financials', () => {
    const idx = (name: string) => psql(`select indexdef from pg_indexes where schemaname = 'app' and indexname = '${name}';`).out
    expect(idx('notes_user_order')).toMatch(/\(user_id, pinned DESC, updated_at DESC, id DESC\)/)
    expect(idx('notes_user_stock_order')).toMatch(/\(user_id, stock_id, pinned DESC, updated_at DESC, id DESC\)/)
    expect(MIGRATION > '20261212000000_financials.sql').toBe(true)
    const fk = psql(`select confdeltype from pg_constraint c join pg_class t on t.oid = c.conrelid where t.relname = 'notes' and c.contype = 'f';`).out
    expect(fk).toBe('c')
  })

  it('TC-A-2862: the migration applies on top of populated data, leaves every other table as it was, and a second apply fails on the existing table', () => {
    const migration = readFileSync(new URL(`../supabase/migrations/${MIGRATION}`, import.meta.url), 'utf8')
    const existing = ['stocks', 'lists', 'list_stocks', 'theses', 'holdings', 'share_transactions', 'portfolios', 'portfolio_holdings', 'user_settings', 'ceo_years', 'chains', 'chain_stocks', 'outside_companies', 'stock_relations', 'watch_points', 'financial_line_items', 'financial_periods', 'financial_values']
    const digest = `select ${existing.map((t) => `(select md5(coalesce(string_agg(x::text, ',' order by x::text), '')) from app.${t} x)`).join(' || ')};`
    const before = psql(digest).out
    const r = psql(`\\set ON_ERROR_STOP on\nbegin;\ndrop table app.notes;\n${migration}\n${digest}\nselect 'counts', (select count(*) from app.notes);\nrollback;`)
    expect(r.status, r.err).toBe(0)
    expect(r.out.split('\n')).toContain(before)
    expect(r.out).toContain('counts|0')
    expect(psql(digest).out).toBe(before)
    expect(psql(`select count(*) from app.notes where user_id = '${userId}';`).out).toBe('1')
    const again = psql(`\\set ON_ERROR_STOP on\nbegin;\n${migration}\nrollback;`)
    expect(again.status).not.toBe(0)
    expect(again.err).toContain('already exists')
  })
})
