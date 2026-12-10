import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminCreateUser, API, psql, publishableKey, signedIn } from './lib/stack.ts'

/** CEO Style T-002: app.ceo_years is private to the API role and the migration is safe on populated data (needs `pnpm db:start`). */
const userId = randomUUID()
const stockId = randomUUID()

beforeAll(() => {
  psql(`insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values ('${stockId}', '${userId}', 'US', 'NASDAQ', 'USD', 'CY002', 'CY stock');
        insert into app.ceo_years (user_id, stock_id, year, ceo_name, style, note) values ('${userId}', '${stockId}', 2024, 'private ceo', 'turnaround', 'private note');`)
})
afterAll(() => {
  psql(`delete from app.stocks where user_id = '${userId}';`)
})

describe('ceo style T-002: the table and its migration', () => {
  it('TC-A-2400: row level security is on, no policy exists, and the API role reads the table', () => {
    const rls = psql(`select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and relname = 'ceo_years';`)
    const policies = psql(`select count(*) from pg_policies where schemaname = 'app' and tablename = 'ceo_years';`)
    const owner = psql(`select ceo_name, style, year::text from app.ceo_years where user_id = '${userId}';`)

    expect(rls.out).toBe('t')
    expect(policies.out).toBe('0')
    expect(owner.out).toBe('private ceo|turnaround|2024')
  })

  it('TC-A-2401: the columns match design.md', () => {
    const r = psql(
      `select column_name || ' ' || data_type || ' ' || is_nullable
         from information_schema.columns where table_schema = 'app' and table_name = 'ceo_years' order by 1;`,
    )
    expect(r.out.split('\n')).toEqual([
      'ceo_name text NO',
      'created_at timestamp with time zone NO',
      'id uuid NO',
      'note text YES',
      'stock_id uuid NO',
      'style text NO',
      'updated_at timestamp with time zone NO',
      'user_id uuid NO',
      'year smallint NO',
    ])
  })

  it('TC-A-2402: the migration applies on top of populated data and leaves stocks untouched (replayed in a rolled-back transaction)', () => {
    const migration = readFileSync(new URL('../supabase/migrations/20261211000000_ceo_years.sql', import.meta.url), 'utf8')
    const before = psql(`select count(*), md5(string_agg(id::text || ticker || name, ',' order by id::text)) from app.stocks;`).out

    const r = psql(
      `\\set ON_ERROR_STOP on\nbegin;\ndrop table app.ceo_years;\n${migration}\nselect count(*), md5(string_agg(id::text || ticker || name, ',' order by id::text)) from app.stocks;\nselect count(*) from app.ceo_years;\nrollback;`,
    )

    expect(r.status, r.err).toBe(0)
    const lines = r.out.split('\n').filter((l) => /^\d+\|[0-9a-f]{32}$/.test(l) || l === '0')
    expect(lines[0]).toBe(before)
    expect(lines.at(-1)).toBe('0')
    expect(psql(`select count(*) from app.ceo_years where user_id = '${userId}';`).out).toBe('1')
  })

  it('TC-A-2403 the Data API never returns a row, and the anon and authenticated roles cannot read the table', async () => {
    const user = await adminCreateUser()
    const { session } = await signedIn(user.email)
    const rest = (token?: string) =>
      fetch(`${API}/rest/v1/ceo_years`, { headers: { apikey: publishableKey(), authorization: `Bearer ${token ?? publishableKey()}`, 'accept-profile': 'app' } })
    for (const res of [await rest(), await rest(session.access_token)]) {
      const text = await res.text()
      expect(res.ok, `REST answered ${res.status}`).toBe(false)
      expect(text).not.toContain('private ceo')
      expect(text).not.toContain(stockId)
    }
    for (const role of ['anon', 'authenticated']) {
      const r = psql(`\\set ON_ERROR_STOP on\nset role ${role}; select * from app.ceo_years;`)
      expect(r.status).not.toBe(0)
      expect(r.err).toContain('permission denied for schema app')
    }
  })
})
