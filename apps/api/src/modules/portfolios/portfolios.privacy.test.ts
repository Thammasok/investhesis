import { BackupV12 } from '@investhesis/domain'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { fundFor, seedStock } from '../../../test/seed.ts'

// Portfolios v1.0 T-005: the backup carries portfolios (FR-017), no log line carries their text (NFR-004). DB-backed.
const logs: string[] = []
const capture = { write: (line: string) => void logs.push(line) }
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp(undefined, { logStream: capture })
})
afterAll(() => t.cleanup())

const NAME = 'SENTINEL-PF-9f2'
const DESC = 'SENTINEL-DESC-9f2'

describe('portfolios in the backup and the logs', () => {
  it('TC-U-1950 backup carries portfolios and portfolioId', async () => {
    const id = newUserId()
    const app = await t.appFor(id)
    const mk = async (name: string) => (await app.inject({ method: 'POST', url: '/portfolios', payload: { currency: 'THB', name } })).json().id as string
    const [dime, sbito] = [await mk('Dime'), await mk('SBITO')]
    const s = await seedStock(t.handle, id, 'BK1950')
    for (const pf of [dime, sbito]) await fundFor(t.handle, id, pf, 'THB', '1000')
    for (const [pf, date] of [[dime, '2026-01-10'], [sbito, '2026-01-11'], [dime, '2026-01-12']] as const) {
      await app.inject({ method: 'POST', url: `/stocks/${s}/transactions`, payload: { type: 'buy', date, shares: '1', price: '1', portfolioId: pf } })
    }
    const res = await app.inject({ method: 'GET', url: '/exports/backup.json' })
    const body = BackupV12.parse(res.json())
    expect([body.formatVersion, body.portfolios.map((p) => p.name)]).toEqual([12, ['Dime', 'SBITO']])
    expect(JSON.stringify(body)).not.toContain(id)
    expect(body.portfolios.every((p) => !('userId' in p))).toBe(true)
    expect(body.transactions.map((x) => x.portfolioId).sort()).toEqual([dime, dime, sbito].sort())
  })

  it('TC-U-1951 names never reach the log', async () => {
    const id = newUserId()
    const app = await t.appFor(id)
    logs.length = 0
    const made = await app.inject({ method: 'POST', url: '/portfolios', payload: { currency: 'THB', name: NAME, description: DESC } })
    const other = (await app.inject({ method: 'POST', url: '/portfolios', payload: { currency: 'THB', name: 'Other' } })).json()
    await app.inject({ method: 'PATCH', url: `/portfolios/${other.id}`, payload: { name: NAME.toLowerCase() } })
    await app.inject({ method: 'POST', url: `/portfolios/${made.json().id}/move`, payload: { to: other.id } })
    const snap = (await app.inject({ method: 'DELETE', url: `/portfolios/${made.json().id}` })).json().snapshot
    await app.inject({ method: 'POST', url: '/portfolios/restore', payload: { entry: snap } })
    await app.inject({ method: 'POST', url: '/portfolios/restore', payload: { entry: { ...snap, name: NAME, description: DESC, bad: 1 } } })
    await app.inject({ method: 'GET', url: '/exports/backup.json' })
    await app.inject({ method: 'GET', url: '/portfolios' })
    expect(made.statusCode).toBe(201)
    expect(logs.length).toBeGreaterThan(0)
    expect(logs.filter((l) => l.includes('SENTINEL')).length).toBe(0)
  })

  it('TC-U-1951 a database error carries no portfolio text', async () => {
    const id = newUserId()
    const app = await t.appFor(id)
    await t.handle.pool.query('alter table app.portfolios drop constraint if exists pf_probe')
    await t.handle.pool.query("alter table app.portfolios add constraint pf_probe check (description is distinct from 'SENTINEL-DESC-DB') not valid")
    logs.length = 0
    try {
      const res = await app.inject({ method: 'POST', url: '/portfolios', payload: { currency: 'THB', name: 'SENTINEL-PF-DB', description: 'SENTINEL-DESC-DB' } })
      expect(res.statusCode).toBe(500)
    } finally {
      await t.handle.pool.query('alter table app.portfolios drop constraint if exists pf_probe')
    }
    expect(logs.length).toBeGreaterThan(0)
    expect(logs.filter((l) => l.includes('SENTINEL')).length).toBe(0)
  })

  it('TC-U-1952 the CSV export is unchanged by a portfolio split', async () => {
    const mk = async (split: boolean) => {
      const id = newUserId()
      const app = await t.appFor(id)
      const make = async (name: string) => (await app.inject({ method: 'POST', url: '/portfolios', payload: { currency: 'THB', name } })).json().id as string
      const [a, b] = [await make('A'), await make('B')]
      const created = await app.inject({ method: 'POST', url: '/stocks', payload: { ticker: 'CSV1952', market: 'US', exchange: 'NASDAQ', name: 'Csv Inc' } })
      const s = created.json().id as string
      const rows = [['2026-01-10', '6'], ['2026-01-11', '4']]
      for (const [i, [date, shares]] of rows.entries()) {
        await app.inject({ method: 'POST', url: `/stocks/${s}/transactions`, payload: { type: 'buy', date, shares, price: '10', portfolioId: split && i === 1 ? b : a } })
      }
      const csv = (await app.inject({ method: 'GET', url: '/exports/backup.csv' })).payload
      return csv
    }
    const [one, two] = [await mk(false), await mk(true)]
    expect(two).toBe(one)
  })
})
