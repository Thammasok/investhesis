import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { TestApp } from '../../../test/db.ts'
import { seedStock } from '../../../test/seed.ts'

/** Shared helpers of the Portfolio Cash TC-A cases (T-008): raw SQL seeds, so a case does not depend on the rule it is not testing. */
export type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
// oxlint-disable-next-line no-explicit-any
export type Json = any
export type Res = { statusCode: number; json(): Json; body: string; headers: Record<string, unknown> }

export function kit(get: () => TestApp) {
  const pool = () => get().handle.pool
  const call = (app: FastifyInstance, method: Method, url: string, payload?: unknown): Promise<Res> =>
    app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) }) as unknown as Promise<Res>
  const api = (method: Method, url: string, payload?: unknown, app: FastifyInstance = get().app) => call(app, method, url, payload)
  /** A portfolio with a unique name (the name is only a label in these cases). */
  const portfolio = async (user: string, label: string, currency: 'USD' | 'THB' | null = 'USD'): Promise<string> => {
    const name = `${label} ${randomUUID().slice(0, 8)}`
    return (await pool().query('insert into app.portfolios (user_id, name, name_key, currency) values ($1,$2,$3,$4) returning id', [user, name, name.toLowerCase(), currency])).rows[0].id
  }
  const stock = (user: string, market: 'US' | 'TH' = 'US') =>
    market === 'US'
      ? seedStock(get().handle, user, `T${randomUUID().slice(0, 8).toUpperCase()}`)
      : pool()
          .query("insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values (gen_random_uuid(), $1,'TH','SET','THB',$2,'thai') returning id", [user, `P${randomUUID().slice(0, 8).toUpperCase()}`])
          .then((r) => r.rows[0].id as string)
  /** A deposit by SQL, no rule. created_at is set explicitly: the column default is the real clock, which a restore (checked against the test clock, 2026-12-13) refuses as "in the future". */
  const fund = async (user: string, pid: string, currency: string, amount: string, date = '2026-12-01', time: string | null = null): Promise<string> =>
    (await pool().query("insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, entry_time, currency, amount, created_at, updated_at) values ($1,$2,'deposit',$3,$4,$5,$6,'2026-12-01','2026-12-01') returning id", [user, pid, date, time, currency, amount])).rows[0].id
  /** A trade by SQL, no rule. */
  const trade = async (user: string, stockId: string, pid: string, type: 'buy' | 'sell', date: string, shares: string, price: string, opts: { fee?: string; time?: string; currency?: string } = {}): Promise<string> =>
    (
      await pool().query(
        "insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, trade_time, shares, price, fee, currency, created_at, updated_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'2026-12-01','2026-12-01') returning id",
        [user, stockId, pid, type, date, opts.time ?? null, shares, price, opts.fee ?? null, opts.currency ?? 'USD'],
      )
    ).rows[0].id
  const cashUrl = (pid: string) => `/portfolios/${pid}/cash`
  const post = (pid: string, body: unknown, app?: FastifyInstance) => api('POST', cashUrl(pid), body, app)
  const list = (pid: string, app?: FastifyInstance) => api('GET', cashUrl(pid), undefined, app)
  const patch = (pid: string, id: string, body: unknown) => api('PATCH', `${cashUrl(pid)}/${id}`, body)
  const del = (pid: string, id: string) => api('DELETE', `${cashUrl(pid)}/${id}`)
  const restore = (pid: string, entry: unknown) => api('POST', `${cashUrl(pid)}/restore`, { entry })
  const dep = (currency: string, amount: string, date = '2026-12-01', extra: object = {}) => ({ kind: 'deposit', date, currency, amount, ...extra })
  const withdrawal = (currency: string, amount: string, date: string, extra: object = {}) => ({ kind: 'withdrawal', date, currency, amount, ...extra })
  const apiTrade = (stockId: string, pid: string, type: 'buy' | 'sell', date: string, shares: string, price: string, extra: object = {}) =>
    api('POST', `/stocks/${stockId}/transactions`, { type, date, shares, price, portfolioId: pid, ...extra })
  const balances = async (pid: string) => (await list(pid)).json().balances as { THB: string; USD: string }
  const count = async (table: 'cash_entries' | 'share_transactions' | 'stocks' | 'portfolios', where: string, ...args: unknown[]) =>
    (await pool().query(`select count(*)::int n from app.${table} where ${where}`, args)).rows[0].n as number
  /**
   * Fixture F1 (decision table 1): USD portfolio Dime, stock ADBE, deposit 1,000 on 2026-12-01 (by SQL), buy 1 x 800 on 2026-12-10 (by SQL).
   * The balance after the buy is 200.0000.
   */
  const f1 = async (user: string) => {
    const [p, s] = [await portfolio(user, 'Dime'), await stock(user)]
    const deposit = await fund(user, p, 'USD', '1000')
    const buy = await trade(user, s, p, 'buy', '2026-12-10', '1', '800')
    return { p, s, deposit, buy }
  }
  /** F2: THB deposit 35,200 on 2026-11-28; conversion THB 35,200 at 35.2 on 2026-12-01 (by SQL, received 1,000); buy USD 800 on 2026-12-10. */
  const f2 = async (user: string) => {
    const [p, s] = [await portfolio(user, 'Dime'), await stock(user)]
    await fund(user, p, 'THB', '35200', '2026-11-28')
    const conv = (
      await pool().query(
        "insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount, rate, amount_received) values ($1,$2,'conversion','2026-12-01','THB',35200,35.2,1000) returning id",
        [user, p],
      )
    ).rows[0].id as string
    await trade(user, s, p, 'buy', '2026-12-10', '1', '800')
    return { p, s, conv }
  }
  const problem = (res: Res) => ({ status: res.statusCode, ...res.json() })
  return { pool, call, api, portfolio, stock, fund, trade, post, list, patch, del, restore, dep, withdrawal, apiTrade, balances, count, f1, f2, problem, cashUrl }
}
export const stringsOf = (v: unknown): string[] =>
  typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(stringsOf) : v !== null && typeof v === 'object' ? Object.values(v).flatMap(stringsOf) : []
