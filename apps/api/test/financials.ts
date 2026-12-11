import { readFileSync } from 'node:fs'
import type { FastifyInstance } from 'fastify'
import type { DbHandle } from '../src/db/client.ts'
import { filePart, multipart, type Part } from './multipart.ts'

const dir = new URL('../../../packages/domain/src/fixtures/financials/', import.meta.url)
export const fixtureText = (name: string): string => readFileSync(new URL(name, dir), 'utf8')

export const INCOME = fixtureText('ADBE_income_statement.json')
export const BALANCE = fixtureText('ADBE_balance_sheet.json')
export const CASH = fixtureText('ADBE_cash_flow.json')
export const ADBE_NAMES = ['ADBE_income_statement.json', 'ADBE_balance_sheet.json', 'ADBE_cash_flow.json'] as const

/** The three ADBE files as upload parts. */
export const threeFiles = (): Part[] => [filePart(INCOME, ADBE_NAMES[0]), filePart(BALANCE, ADBE_NAMES[1]), filePart(CASH, ADBE_NAMES[2])]

/** The profile of the three files together (docs/features/financials/v1.0, "ADBE profile"). */
export const ADBE_TOTALS = { periodsAdded: 31, valuesAdded: 2096, valuesChanged: 0, itemsAdded: 232 } as const

export const sendParts = (app: FastifyInstance, url: string, parts: Part[]) => {
  const m = multipart(parts)
  return app.inject({ method: 'POST', url, payload: m.payload, headers: m.headers })
}
export const previewOf = (app: FastifyInstance, stockId: string, parts: Part[]) => sendParts(app, `/stocks/${stockId}/financials/import/preview`, parts)
export const confirmOf = (app: FastifyInstance, stockId: string, parts: Part[]) => sendParts(app, `/stocks/${stockId}/financials/import`, parts)
export const readOf = async (app: FastifyInstance, stockId: string) => (await app.inject({ method: 'GET', url: `/stocks/${stockId}/financials` })).json()

/** The three ADBE files confirmed into a stock; throws when the import is not a 200. */
export async function importAdbe(app: FastifyInstance, stockId: string): Promise<void> {
  const res = await confirmOf(app, stockId, threeFiles())
  if (res.statusCode !== 200) throw new Error(`ADBE import failed: ${res.statusCode} ${res.payload.slice(0, 200)}`)
}

/** Row counts of the three financials tables for one stock. */
export async function financialCounts(handle: DbHandle, stockId: string): Promise<{ items: number; periods: number; values: number }> {
  const one = async (sql: string) => Number((await handle.pool.query(sql, [stockId])).rows[0].n)
  return {
    items: await one('select count(*) n from app.financial_line_items where stock_id = $1'),
    periods: await one('select count(*) n from app.financial_periods where stock_id = $1'),
    values: await one('select count(*) n from app.financial_values v join app.financial_periods p on p.id = v.period_id where p.stock_id = $1'),
  }
}

/** A fingerprint of every financials row of the stock (period and value `updated_at`, item label and place), to prove a call wrote nothing. */
export async function financialStamps(handle: DbHandle, stockId: string): Promise<string[]> {
  const { rows } = await handle.pool.query(
    `select 'p' || id || updated_at::text s from app.financial_periods where stock_id = $1
     union all select 'i' || id || label || position::text || coalesce(parent_key, '') from app.financial_line_items where stock_id = $1
     union all select 'v' || v.period_id || v.line_item_id || v.updated_at::text from app.financial_values v join app.financial_periods p on p.id = v.period_id where p.stock_id = $1
     order by 1`,
    [stockId],
  )
  return rows.map((r) => r.s as string)
}

/** A JSON statement file body in the Yahoo shape, built from plain pieces. */
export function statementJson(o: {
  ticker?: string | undefined
  statement?: string | undefined
  annual?: { periods: string[]; items: unknown[] } | undefined
  quarterly?: { periods: string[]; items: unknown[] } | undefined
  units?: unknown
  extra?: Record<string, unknown>
}): string {
  const body: Record<string, unknown> = {}
  if (o.ticker !== undefined) body['ticker'] = o.ticker
  if (o.statement !== undefined) body['statement'] = o.statement
  if (o.units !== undefined) body['units'] = o.units
  if (o.annual) body['annual'] = o.annual
  if (o.quarterly) body['quarterly'] = o.quarterly
  return JSON.stringify({ ...body, ...o.extra })
}

/**
 * Dataset FIN-C (performance): 120 items per statement, 10 annual and 20 quarterly dated periods plus a TTM each, all three
 * statements, written through SQL (about 11,000 values). `items` and `periods` scale the extended variant.
 */
export async function seedFinC(handle: DbHandle, userId: string, stockId: string, o: { items?: number; annual?: number; quarterly?: number } = {}): Promise<void> {
  const items = o.items ?? 120
  const sizes = { annual: o.annual ?? 10, quarterly: o.quarterly ?? 20 }
  const q = (sql: string, args: unknown[]) => handle.pool.query(sql, args)
  await q(
    `insert into app.financial_line_items (user_id, stock_id, statement, key, label, parent_key, position, kind)
     select $1, $2, s, 'item' || g, 'Item ' || g, case when (g - 1) % 10 = 0 then null else 'item' || (g - (g - 1) % 10) end, g, 'money'
     from unnest(array['income','balance','cashflow']) s, generate_series(1, $3::int) g`,
    [userId, stockId, items],
  )
  for (const frequency of ['annual', 'quarterly'] as const) {
    const n = sizes[frequency]
    await q(
      `insert into app.financial_periods (user_id, stock_id, statement, frequency, period_end, currency)
       select $1, $2, s, $3, (date '2000-12-31' + (g * ($5::int) || ' months')::interval)::date, 'USD'
       from unnest(array['income','balance','cashflow']) s, generate_series(1, $4::int) g`,
      [userId, stockId, frequency, n, frequency === 'annual' ? 12 : 3],
    )
    await q(
      `insert into app.financial_periods (user_id, stock_id, statement, frequency, is_ttm, period_end, currency)
       select $1, $2, s, $3, true, null, 'USD' from unnest(array['income','balance','cashflow']) s`,
      [userId, stockId, frequency],
    )
  }
  await q(
    `insert into app.financial_values (period_id, line_item_id, user_id, value, source)
     select p.id, i.id, $1, (i.position * 1000 + extract(day from coalesce(p.period_end, date '2030-01-01')))::numeric * 1000, 'manual'
     from app.financial_periods p join app.financial_line_items i on i.stock_id = p.stock_id and i.statement = p.statement
     where p.stock_id = $2`,
    [userId, stockId],
  )
}
