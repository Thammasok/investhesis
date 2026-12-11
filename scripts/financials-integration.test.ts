import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminCreateUser, API, psql, publishableKey, signedIn } from './lib/stack.ts'

/** Financials T-010: the three tables are private to the API role and the migration is safe on populated data (needs `pnpm db:start`). */
const TABLES = ['financial_line_items', 'financial_periods', 'financial_values'] as const
const userId = randomUUID()
const otherId = randomUUID()
const stockId = randomUUID()
const otherStock = randomUUID()
const periodId = randomUUID()
const itemId = randomUUID()

beforeAll(() => {
  psql(`insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values
          ('${stockId}', '${userId}', 'US', 'NASDAQ', 'USD', 'FI2697', 'FI stock'),
          ('${otherStock}', '${otherId}', 'US', 'NASDAQ', 'USD', 'FI2697', 'FI other');
        insert into app.financial_line_items (id, user_id, stock_id, statement, key, label, position, kind) values ('${itemId}', '${userId}', '${stockId}', 'income', 'totalRevenue', 'private label 2697', 0, 'money');
        insert into app.financial_periods (id, user_id, stock_id, statement, frequency, period_end, currency, source_note) values ('${periodId}', '${userId}', '${stockId}', 'income', 'annual', '2025-11-30', 'USD', 'private note 2697');
        insert into app.financial_values (period_id, line_item_id, user_id, value, source) values ('${periodId}', '${itemId}', '${userId}', 777000123.4567, 'manual');`)
})
afterAll(() => {
  psql(`delete from app.stocks where user_id in ('${userId}', '${otherId}');`)
})

describe('financials T-010: the tables and their migration', () => {
  it('TC-A-2697 row level security is on with no policy for all three tables, and the API role reads them', () => {
    for (const table of TABLES) {
      const rls = psql(`select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and relname = '${table}';`)
      const policies = psql(`select count(*) from pg_policies where schemaname = 'app' and tablename = '${table}';`)
      expect([table, rls.out, policies.out]).toEqual([table, 't', '0'])
    }
    expect(psql(`select label from app.financial_line_items where user_id = '${userId}';`).out).toBe('private label 2697')
    expect(psql(`select value::text from app.financial_values where user_id = '${userId}';`).out).toBe('777000123.4567')
  })

  it('TC-A-2697 the Data API never returns a row for any of the three tables, with the anon key or a user token', async () => {
    const user = await adminCreateUser()
    const { session } = await signedIn(user.email)
    const rest = (table: string, token?: string) => fetch(`${API}/rest/v1/${table}`, { headers: { apikey: publishableKey(), authorization: `Bearer ${token ?? publishableKey()}`, 'accept-profile': 'app' } })
    for (const table of TABLES) {
      for (const res of [await rest(table), await rest(table, session.access_token)]) {
        const text = await res.text()
        expect([table, res.ok]).toEqual([table, false])
        expect(text).not.toContain('private label 2697')
        expect(text).not.toContain(stockId)
      }
    }
  })

  it('TC-A-2697 the anon and authenticated roles hold no privilege on the tables', () => {
    for (const table of TABLES) {
      for (const role of ['anon', 'authenticated']) {
        const r = psql(`\\set ON_ERROR_STOP on\nset role ${role}; select * from app.${table};`)
        expect([table, role, r.status === 0]).toEqual([table, role, false])
        expect(r.err).toContain('permission denied for schema app')
      }
    }
    const grants = psql(`select count(*) from information_schema.role_table_grants where table_schema = 'app' and table_name like 'financial_%' and grantee in ('anon', 'authenticated');`)
    expect(grants.out).toBe('0')
  })

  it('TC-A-2698 the migration applies on top of populated data, leaves every existing table as it was and creates the three empty tables', () => {
    const migration = readFileSync(new URL('../supabase/migrations/20261212000000_financials.sql', import.meta.url), 'utf8')
    const existing = ['stocks', 'lists', 'list_stocks', 'theses', 'holdings', 'share_transactions', 'portfolios', 'portfolio_holdings', 'user_settings', 'ceo_years', 'chains', 'chain_stocks', 'outside_companies', 'stock_relations', 'watch_points']
    const digest = `select ${existing.map((t) => `(select md5(coalesce(string_agg(x::text, ',' order by x::text), '')) from app.${t} x)`).join(' || ')};`
    const before = psql(digest).out
    const own = psql(`select count(*) from app.financial_values where user_id = '${userId}';`).out

    // Replayed in a rolled-back transaction: drop the three tables, apply the migration file, look, roll back.
    const r = psql(
      `\\set ON_ERROR_STOP on\nbegin;\ndrop table app.financial_values;\ndrop table app.financial_periods;\ndrop table app.financial_line_items;\n${migration}\n${digest}\nselect 'counts', (select count(*) from app.financial_line_items), (select count(*) from app.financial_periods), (select count(*) from app.financial_values);\nrollback;`,
    )

    expect(r.status, r.err).toBe(0)
    expect(r.out.split('\n')).toContain(before)
    expect(r.out).toContain('counts|0|0|0')
    expect(own).toBe('1')
    expect(psql(digest).out).toBe(before)
    expect(psql(`select count(*) from app.financial_values where user_id = '${userId}';`).out).toBe('1')
  })

  it('TC-A-2698 the migration file is the head of the financials work: a second application in a transaction fails on the existing tables (applies once)', () => {
    const migration = readFileSync(new URL('../supabase/migrations/20261212000000_financials.sql', import.meta.url), 'utf8')
    const again = psql(`\\set ON_ERROR_STOP on\nbegin;\n${migration}\nrollback;`)
    expect(again.status).not.toBe(0)
    expect(again.err).toContain('already exists')
    const columns = psql(`select table_name || '.' || column_name from information_schema.columns where table_schema = 'app' and table_name like 'financial_%' order by 1;`).out.split('\n')
    expect(columns).toContain('financial_values.value')
    expect(columns).toContain('financial_periods.is_ttm')
    expect(columns).toContain('financial_line_items.parent_key')
  })
})
