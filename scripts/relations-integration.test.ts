import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminCreateUser, API, psql, publishableKey, signedIn } from './lib/stack.ts'

/** Stock relations T-010: the three tables are private to the API role, joins across investors are refused, and the migration is safe on populated data (needs `pnpm db:start`). */
const A = randomUUID()
const B = randomUUID()
const [sa, sb, ca, cb, cb2, ra] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()]
const TABLES = ['outside_companies', 'stock_relations', 'watch_points']

beforeAll(() => {
  const stock = (id: string, user: string, ticker: string) =>
    `insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values ('${id}', '${user}', 'US', 'NASDAQ', 'USD', '${ticker}', 'x');`
  const company = (id: string, user: string, name: string) => `insert into app.outside_companies (id, user_id, name, name_key) values ('${id}', '${user}', '${name}', '${name}');`
  psql(`${stock(sa, A, 'SR1A')}${stock(sb, B, 'SR1B')}${company(ca, A, 'srCoA')}${company(cb, B, 'srCoB')}${company(cb2, B, 'srCoB2')}
        insert into app.stock_relations (id, user_id, kind, from_company_id, to_stock_id, note) values ('${ra}', '${A}', 'supplies', '${ca}', '${sa}', 'private relation note');
        insert into app.watch_points (id, user_id, stock_id, text, sort_order) values ('${randomUUID()}', '${A}', '${sa}', 'private watch text', 0);`)
})
afterAll(() => {
  psql(`delete from app.outside_companies where user_id in ('${A}', '${B}'); delete from app.stocks where user_id in ('${A}', '${B}');`)
})

const fails = (sql: string) => {
  const r = psql(`\\set ON_ERROR_STOP on\n${sql}`)
  return { failed: r.status !== 0, err: r.err }
}

describe('stock relations: the tables, their constraints and their migration', () => {
  it('TC-A-1502 the database refuses a relation or a watch point that joins two investors', () => {
    const rel = (user: string, from: string, to: string) =>
      `insert into app.stock_relations (id, user_id, kind, from_${from.startsWith('s') ? 'stock' : 'company'}_id, to_${to.startsWith('s') ? 'stock' : 'company'}_id) values ('${randomUUID()}', '${user}', 'supplies', '${from.slice(1)}', '${to.slice(1)}');`
    const cases = [
      rel(A, `s${sa}`, `s${sb}`), // A.stock → B.stock
      rel(A, `s${sb}`, `s${sa}`), // B.stock → A.stock
      rel(A, `c${cb}`, `s${sa}`), // B.company → A.stock
      rel(A, `c${ca}`, `c${cb2}`), // A.company → B.company
      `insert into app.watch_points (id, user_id, stock_id, text, sort_order) values ('${randomUUID()}', '${A}', '${sb}', 'x', 0);`, // A's point on B's stock
    ]
    for (const sql of cases) {
      const r = fails(sql)
      expect(r.failed, sql).toBe(true)
      expect(r.err).toContain('violates foreign key constraint')
    }
    expect(psql(`select count(*) from app.stock_relations where user_id = '${A}';`).out).toBe('1')
    expect(psql(`select count(*) from app.watch_points where user_id = '${A}';`).out).toBe('1')
  })

  it('TC-A-1503 the tables have row level security on and no policy, and the Data API refuses them', async () => {
    for (const table of TABLES) {
      const rls = psql(`select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and relname = '${table}';`)
      const policies = psql(`select count(*) from pg_policies where schemaname = 'app' and tablename = '${table}';`)
      expect(rls.out, table).toBe('t')
      expect(policies.out, table).toBe('0')
    }
    const user = await adminCreateUser()
    const { session } = await signedIn(user.email)
    for (const table of TABLES) {
      for (const token of [undefined, session.access_token]) {
        const res = await fetch(`${API}/rest/v1/${table}`, { headers: { apikey: publishableKey(), authorization: `Bearer ${token ?? publishableKey()}`, 'accept-profile': 'app' } })
        const text = await res.text()
        expect(res.ok, `${table} answered ${res.status}`).toBe(false)
        expect(text).not.toContain('private relation note')
        expect(text).not.toContain('private watch text')
        expect(text).not.toContain(sa)
      }
      for (const role of ['anon', 'authenticated']) {
        const r = psql(`\\set ON_ERROR_STOP on\nset role ${role}; select * from app.${table};`)
        expect(r.status, `${role} on ${table}`).not.toBe(0)
        expect(r.err).toContain('permission denied for schema app')
      }
    }
  })

  it('TC-A-1504 the migration applies on top of populated data and changes none of it (replayed in a rolled-back transaction)', () => {
    const migration = readFileSync(new URL('../supabase/migrations/20261205000000_stock_relations.sql', import.meta.url), 'utf8')
    const existing = ['stocks', 'lists', 'list_stocks', 'theses', 'chains', 'chain_stocks', 'holdings', 'user_settings']
    const digest = (t: string) => `select '${t}', count(*), coalesce(md5(string_agg(x::text, ',' order by x::text)), '') from app.${t} x;`
    const before = existing.map((t) => psql(digest(t)).out)

    const r = psql(
      `\\set ON_ERROR_STOP on\nbegin;\ndrop table app.watch_points, app.stock_relations, app.outside_companies;\n${migration}\n${existing.map(digest).join('\n')}\nselect 'new', (select count(*) from app.outside_companies) + (select count(*) from app.stock_relations) + (select count(*) from app.watch_points);\nrollback;`,
    )
    expect(r.status, r.err).toBe(0)
    const lines = r.out.split('\n').filter((l) => /^(\w+)\|\d+/.test(l))
    expect(lines.slice(0, existing.length)).toEqual(before)
    expect(lines.at(-1)).toBe('new|0')
    // The replay was rolled back: the rows seeded for these cases are still there.
    expect(psql(`select count(*) from app.stock_relations where user_id = '${A}';`).out).toBe('1')
  })
})
