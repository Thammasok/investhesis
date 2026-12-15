import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { buildApp, type AppDeps } from '../src/app.ts'
import { loadConfig } from '../src/config/env.ts'
import { createDb, type DbHandle } from '../src/db/client.ts'
import { baseEnv } from './env.ts'

const quiet = { write() {} }

export const testDatabaseUrl = process.env['DATABASE_URL'] ?? baseEnv.DATABASE_URL

export const newUserId = (): string => randomUUID()

/** Deletes everything the given users own. Lists go first; memberships and holdings cascade. */
export async function deleteUserRows(handle: DbHandle, ...userIds: string[]): Promise<void> {
  await handle.pool.query('delete from app.chains where user_id = any($1)', [userIds])
  await handle.pool.query('delete from app.lists where user_id = any($1)', [userIds])
  await handle.pool.query('delete from app.outside_companies where user_id = any($1)', [userIds])
  await handle.pool.query('delete from app.cash_entries where user_id = any($1)', [userIds])
  await handle.pool.query('delete from app.stocks where user_id = any($1)', [userIds])
  await handle.pool.query('delete from app.portfolios where user_id = any($1)', [userIds])
  await handle.pool.query('delete from app.ai_connections where user_id = any($1)', [userIds])
  await handle.pool.query('delete from app.user_settings where user_id = any($1)', [userIds])
}

/** The investor's "Main" portfolio, created when missing (for rows written with raw SQL). Currency `USD` unless given (`null` = unset, as after the migration). */
export async function mainPortfolio(pool: Pool, userId: string, currency: 'USD' | 'THB' | null = 'USD'): Promise<string> {
  await pool.query(
    "insert into app.portfolios (user_id, name, name_key, currency) values ($1, 'Main', 'main', $2) on conflict (user_id, name_key) do nothing",
    [userId, currency],
  )
  const { rows } = await pool.query("select id from app.portfolios where user_id = $1 and name_key = 'main'", [userId])
  return rows[0].id as string
}

/** A portfolio of the investor with this currency (named "Test USD" / "Test THB"), created when missing. */
export async function portfolioFor(pool: Pool, userId: string, currency: 'USD' | 'THB'): Promise<string> {
  const name = `Test ${currency}`
  await pool.query(
    'insert into app.portfolios (user_id, name, name_key, currency) values ($1, $2, $3, $4) on conflict (user_id, name_key) do nothing',
    [userId, name, name.toLowerCase(), currency],
  )
  const { rows } = await pool.query('select id from app.portfolios where user_id = $1 and name_key = $2', [userId, name.toLowerCase()])
  return rows[0].id as string
}

/**
 * Adds a portfolio as `portfolioId` to a trade body that names none. With `stockId` it is the investor's
 * "Test <currency>" portfolio for that stock's trading currency (so the trade keeps the stock's currency);
 * without it, the investor's first portfolio when they have one.
 */
export async function withPortfolio<T>(pool: Pool, userId: string, body: T, stockId?: string | { currency: 'USD' | 'THB' }): Promise<T> {
  if (typeof body !== 'object' || body === null || Array.isArray(body) || 'portfolioId' in body) return body
  if (typeof stockId === 'object') return { ...body, portfolioId: await portfolioFor(pool, userId, stockId.currency) } as T
  if (stockId !== undefined) {
    const { rows: stocks } = await pool.query('select currency from app.stocks where id = $1 and user_id = $2', [stockId, userId])
    if (stocks[0]) return { ...body, portfolioId: await portfolioFor(pool, userId, stocks[0].currency as 'USD' | 'THB') } as T
  }
  const { rows } = await pool.query('select id from app.portfolios where user_id = $1 order by name_key, id limit 1', [userId])
  return rows[0] ? ({ ...body, portfolioId: rows[0].id } as T) : body
}

export type TestApp = {
  app: FastifyInstance
  handle: DbHandle
  userId: string
  /** Builds an app on the same pool that acts as another user. */
  appFor(userId: string): Promise<FastifyInstance>
  /** Deletes every user's rows this helper touched, then closes the apps and the pool. */
  cleanup(): Promise<void>
}

/**
 * The API against the local Supabase database, signed in as `userId` (a fresh random user by default).
 * Each test file uses its own user ids, so files can run in parallel without truncating tables.
 */
export async function buildTestApp(userId: string = newUserId(), overrides: Partial<AppDeps> = {}): Promise<TestApp> {
  const config = loadConfig({ ...baseEnv, DATABASE_URL: testDatabaseUrl, MOCK_USER_ID: userId })
  const handle = createDb(config)
  const users = new Set([userId])
  const extra: FastifyInstance[] = []
  const identityFor = (id: string) => async () => ({ userId: id, email: undefined, displayName: undefined })
  // The pool is closed once, by cleanup; apps built here do not own it.
  const build = (id: string) =>
    buildApp({ config, db: { ping: handle.ping, db: handle.db }, resolveIdentity: identityFor(id), logStream: quiet, ...overrides })
  const app = await build(userId)
  return {
    app,
    handle,
    userId,
    appFor: async (id) => {
      users.add(id)
      const other = await build(id)
      extra.push(other)
      return other
    },
    cleanup: async () => {
      await deleteUserRows(handle, ...users)
      await Promise.all([app, ...extra].map((a) => a.close()))
      await handle.close()
    },
  }
}
