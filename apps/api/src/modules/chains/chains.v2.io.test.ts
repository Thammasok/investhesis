import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BackupV2, BackupV12 } from '@investhesis/domain'
import { chainSnapshot, seedManagedChain, seedMembership, must } from '../../../test/chains.ts'
import { buildTestApp, newUserId, type TestApp } from '../../../test/db.ts'
import { csv } from '../../../test/fixtures/imports/build.ts'
import { filePart, multipart } from '../../../test/multipart.ts'
import { seedStock } from '../../../test/seed.ts'

// Value chains v2.0 T-012: TC-A-1339..1347 (import, template, export, backup, round trip). DB-backed.
let t: TestApp
beforeAll(async () => {
  t = await buildTestApp()
})
afterAll(() => t.cleanup())

const as = async () => {
  const userId = newUserId()
  return { userId, app: await t.appFor(userId) }
}
const q = async <T = Record<string, unknown>>(sql: string, args: unknown[] = []) => (await t.handle.pool.query(sql, args)).rows as T[]
const preview = (a: FastifyInstance, file: string | Buffer) => a.inject({ method: 'POST', url: '/imports/preview', ...multipart([filePart(file, 'f.csv')]) })
const confirm = (a: FastifyInstance, file: string | Buffer, mode: 'skip' | 'update' = 'skip') =>
  a.inject({ method: 'POST', url: '/imports', ...multipart([{ name: 'duplicateMode', value: mode }, { name: 'newListName', value: `L ${Math.random()}` }, filePart(file, 'f.csv')]) })
const row = (ticker: string, extra: Record<string, string> = {}) => ({ ticker, market: 'US', exchange: 'NASDAQ', name: `${ticker} Inc.`, ...extra })
const memberships = async (userId: string) => {
  const rows = await q<{ ticker: string; name: string; position: string | null }>(
    `select s.ticker, c.name, cs.position from app.chain_stocks cs join app.stocks s on s.id = cs.stock_id join app.chains c on c.id = cs.chain_id
     where cs.user_id = $1 order by s.ticker, c.sort_order`,
    [userId],
  )
  const out: Record<string, string[]> = {}
  for (const r of rows) (out[r.ticker] ??= []).push(`${r.name}:${r.position ?? ''}`)
  return out
}
const chainNames = async (userId: string) => (await q<{ name: string }>('select name from app.chains where user_id = $1 order by sort_order', [userId])).map((c) => c.name)

describe('TC-A-1339..1344 import', () => {
  it('TC-A-1339 the prototype CSV (one name and one position per stock, no value_chains column) imports as chains', async () => {
    const { userId, app } = await as()
    const names = ['AI & Semis', 'Oil & Gas', 'ai & semis', 'Banks', 'Gaming']
    const positions = ['Upstream', 'midstream', 'DOWNSTREAM', '', 'Integrated', 'None']
    const rows = Array.from({ length: 35 }, (_, i) => row(`P${String(i).padStart(2, '0')}`, { value_chain: must(names[i % names.length]), value_chain_position: must(positions[i % positions.length]) }))
    const file = csv(['ticker', 'market', 'exchange', 'name', 'value_chain', 'value_chain_position'], rows)

    const prev = await preview(app, file)
    const done = await confirm(app, file)

    expect(prev.json().newChains).toEqual(['AI & Semis', 'Oil & Gas', 'Banks', 'Gaming'])
    expect(prev.json().rows.every((r: { status: string }) => r.status === 'new')).toBe(true)
    expect(done.statusCode).toBe(200)
    expect(done.json().chainsCreated).toBe(4)
    expect(await chainNames(userId)).toEqual(['AI & Semis', 'Oil & Gas', 'Banks', 'Gaming'])
    const sets = await memberships(userId)
    expect(Object.keys(sets)).toHaveLength(35)
    expect(sets['P00']).toEqual(['AI & Semis:Upstream'])
    expect(sets['P01']).toEqual(['Oil & Gas:Midstream'])
    expect(sets['P02']).toEqual(['AI & Semis:Downstream'])
    expect(sets['P03']).toEqual(['Banks:'])
    expect((await confirm(app, file)).json().chainsCreated).toBe(0)
    expect(await chainNames(userId)).toHaveLength(4)
  })

  it('TC-A-1340 the old pair, value_chains and both together follow the union and last-> rules', async () => {
    const { userId, app } = await as()
    await seedManagedChain(t.handle, userId, 'AI & Semis', 0)
    const cols = ['ticker', 'market', 'exchange', 'name', 'value_chain', 'value_chain_position', 'value_chains']
    const r = (ticker: string, chain: string, position: string, many: string) => row(ticker, { value_chain: chain, value_chain_position: position, value_chains: many })
    const file = csv(cols, [
      r('R1', 'Banks', 'Upstream', ''),
      r('R2', '', '', 'AI & Semis > Upstream; Gaming > Midstream'),
      r('R3', 'Cloud', 'Downstream', 'Cloud > Upstream'),
      r('R4', 'Rail', 'Upstream', 'Rail > Upstream'),
      r('R5', 'Ships', '', 'Air'),
      r('R6', '', '', 'Gas > Power > Upstream'),
      r('R7', '', '', 'Solo'),
      r('R8', '', '', 'ai & semis > downstream'),
      r('R9', '', '', ' A ; ; B '),
      r('R10', '', '', 'X > None'),
      r('R11', '', '', 'Trail;'),
    ])

    const prev = await preview(app, file)
    await confirm(app, file)

    const warns = prev.json().rows.map((x: { ticker: string; warnings?: string[] }) => [x.ticker, (x.warnings ?? []).length])
    expect(warns.filter(([, n]: [string, number]) => n > 0)).toEqual([['R3', 1]])
    const sets = await memberships(userId)
    expect(sets['R1']).toEqual(['Banks:Upstream'])
    expect(sets['R2']).toEqual(['AI & Semis:Upstream', 'Gaming:Midstream'])
    expect(sets['R3']).toEqual(['Cloud:Upstream'])
    expect(sets['R4']).toEqual(['Rail:Upstream'])
    expect(new Set(sets['R5'])).toEqual(new Set(['Ships:', 'Air:']))
    expect(sets['R6']).toEqual(['Gas > Power:Upstream'])
    expect(sets['R7']).toEqual(['Solo:'])
    expect(sets['R8']).toEqual(['AI & Semis:Downstream'])
    expect(new Set(sets['R9'])).toEqual(new Set(['A:', 'B:']))
    expect(sets['R10']).toEqual(['X:'])
    expect(sets['R11']).toEqual(['Trail:'])
    expect(prev.json().newChains).not.toContain('AI & Semis')
  })

  it('TC-A-1341 bad cells are error rows that write nothing; the limits 60 and 20 pass', async () => {
    const { userId, app } = await as()
    const cols = ['ticker', 'market', 'exchange', 'name', 'value_chain', 'value_chain_position', 'value_chains']
    const twenty = Array.from({ length: 20 }, (_, i) => `n${i}`).join(';')
    const twentyOne = Array.from({ length: 21 }, (_, i) => `m${i}`).join(';')
    const file = csv(cols, [
      row('E1', { value_chain: 'X', value_chain_position: 'Sideways' }),
      row('E2', { value_chains: 'Y > Sideways' }),
      row('E3', { value_chains: '𝔸'.repeat(61) }),
      row('E4', { value_chains: twentyOne }),
      row('E5', { value_chains: '>' }),
      row('E6', { value_chains: '> Upstream' }),
      row('E7', { value_chains: 'a\u0000b' }),
      row('G1', { value_chains: '𝔸'.repeat(60) }),
      row('G2', { value_chains: twenty }),
      row('G3', { value_chains: '=1+1 > Upstream' }),
    ])

    const prev = await preview(app, file)
    const res = prev.json().rows as { ticker: string; status: string }[]
    await confirm(app, file)

    expect(res.filter((r) => r.status === 'error').map((r) => r.ticker)).toEqual(['E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7'])
    expect(res.filter((r) => r.status === 'new').map((r) => r.ticker)).toEqual(['G1', 'G2', 'G3'])
    const sets = await memberships(userId)
    expect(Object.keys(sets).sort()).toEqual(['G1', 'G2', 'G3'])
    expect(sets['G2']).toHaveLength(20)
    expect(sets['G3']).toEqual(['=1+1:Upstream'])
  })

  it('TC-A-1342 update mode replaces the whole set only for rows with chain cells', async () => {
    const { userId, app } = await as()
    const ai = await seedManagedChain(t.handle, userId, 'AI & Semis', 0)
    const gaming = await seedManagedChain(t.handle, userId, 'Gaming', 1)
    const oil = await seedManagedChain(t.handle, userId, 'Oil & Gas', 2)
    const s = await seedStock(t.handle, userId, 'SS')
    const tt = await seedStock(t.handle, userId, 'TT')
    await seedMembership(t.handle, userId, ai, s, 'Upstream')
    await seedMembership(t.handle, userId, gaming, s, 'Midstream')
    await seedMembership(t.handle, userId, oil, tt, null)
    const cols = ['ticker', 'market', 'exchange', 'name', 'value_chain', 'value_chain_position', 'value_chains']

    await confirm(app, csv(cols, [row('SS', { name: 'SS Inc.', value_chains: 'Cloud > Upstream' })]), 'update')
    expect((await memberships(userId))['SS']).toEqual(['Cloud:Upstream'])
    expect(await chainNames(userId)).toEqual(['AI & Semis', 'Gaming', 'Oil & Gas', 'Cloud'])

    await confirm(app, csv(cols, [row('SS', { name: 'SS Renamed' })]), 'update')
    expect((await memberships(userId))['SS']).toEqual(['Cloud:Upstream'])

    await confirm(app, csv(cols, [row('TT', { value_chain: 'Banks', value_chain_position: 'Downstream' })]), 'update')
    expect((await memberships(userId))['TT']).toEqual(['Banks:Downstream'])

    await confirm(app, csv(cols, [row('SS', { value_chains: 'Gaming' }), row('NEWONE', { value_chains: 'Fresh > Upstream' })]), 'update')
    const sets = await memberships(userId)
    expect(sets['SS']).toEqual(['Gaming:'])
    expect(sets['NEWONE']).toEqual(['Fresh:Upstream'])
  })

  it('TC-A-1343 the preview lists each new chain once, in first-seen spelling and file order', async () => {
    const { userId, app } = await as()
    await seedManagedChain(t.handle, userId, 'Existing', 0)
    const cols = ['ticker', 'market', 'exchange', 'name', 'value_chains']
    const file = csv(cols, [
      row('A', { value_chains: 'ai & semis; Gaming; existing' }),
      row('B', { value_chains: 'AI & Semis; gaming; Cloud' }),
      row('C', { value_chains: 'Robotics; Ag; Rail; Ships' }),
      row('D', { value_chains: 'Air; cloud' }),
    ])

    const res = await preview(app, file)

    expect(res.json().newChains).toEqual(['ai & semis', 'Gaming', 'Cloud', 'Robotics', 'Ag', 'Rail', 'Ships', 'Air'])
    expect(Object.keys(res.json()).sort()).toEqual(['counts', 'fileName', 'format', 'headerWarnings', 'ignoredColumns', 'newChains', 'rows'])
    expect((await preview(app, csv(cols, [row('Z')]))).json().newChains).toEqual([])
  })

  it('TC-A-1344 the template has the chain columns in order and previews without an error row', async () => {
    const { app } = await as()

    const res = await app.inject({ method: 'GET', url: '/imports/template.csv' })
    const header = must(res.body.replace(/^﻿/, '').split(/\r?\n/)[0]).split(',')
    const prev = await preview(app, res.rawPayload)

    expect(header.slice(header.indexOf('value_chain'), header.indexOf('value_chain') + 3)).toEqual(['value_chain', 'value_chain_position', 'value_chains'])
    expect(res.body).toContain(' > ')
    expect(prev.json().counts.error).toBe(0)
    expect(prev.json().newChains.length).toBeGreaterThan(0)
    const xlsx = await app.inject({ method: 'GET', url: '/imports/template.xlsx' })
    expect(xlsx.statusCode).toBe(200)
  })
})

/** VCM-R: 12 stocks, 5 chains in a non-alphabetical order, 1 to 4 chains each. */
async function seedRoundTrip(userId: string) {
  const order = ['Semis', 'Gas > Power', 'Banks', 'Gaming', 'Cloud & Co']
  const ids: string[] = []
  for (const [i, name] of order.entries()) ids.push(await seedManagedChain(t.handle, userId, name, i))
  const plan: [string, [number, string | null][]][] = [
    ['R01', [[0, 'Upstream'], [1, 'Midstream'], [2, null], [3, null]]],
    ['R02', [[1, 'Upstream']]],
    ['R03', [[2, 'Downstream'], [3, 'Integrated'], [4, null], [0, null]]],
    ['R04', [[3, 'Midstream']]],
    ['R05', [[4, 'Upstream'], [2, null]]],
    ['R06', []],
    ['R07', [[0, 'Integrated']]],
    ['R08', [[1, 'Downstream'], [2, 'Upstream']]],
    ['R09', [[3, null]]],
    ['R10', [[4, 'Downstream']]],
    ['R11', []],
    ['R12', [[0, 'Midstream'], [4, 'Midstream']]],
  ]
  for (const [ticker, set] of plan) {
    const s = await seedStock(t.handle, userId, ticker)
    for (const [i, position] of set) await seedMembership(t.handle, userId, must(ids[i]), s, position)
  }
  return { order, ids }
}

describe('TC-A-1345..1347 export, backup and round trip', () => {
  it('TC-A-1345 backup.csv writes value_chains in the investor chain order with the first chain in the old columns', async () => {
    const { userId, app } = await as()
    await seedRoundTrip(userId)

    const res = await app.inject({ method: 'GET', url: '/exports/backup.csv' })

    expect(res.body.startsWith('﻿')).toBe(true)
    expect(res.body).toContain('\r\n')
    const lines = res.body.replace(/^﻿/, '').split('\r\n')
    const header = must(lines[0]).split(',')
    const at = (name: string) => header.indexOf(name)
    expect(at('value_chain')).toBeGreaterThan(-1)
    expect(at('value_chains')).toBe(at('value_chain_position') + 1)
    const byTicker = Object.fromEntries(lines.slice(1).filter(Boolean).map((l) => [l.split(',')[0], l]))
    expect(byTicker['R03']).toContain('Semis; Banks > Downstream; Gaming > Integrated; Cloud & Co')
    expect(byTicker['R01']).toContain('Semis > Upstream; Gas > Power > Midstream; Banks; Gaming')
    expect(byTicker['R06']).not.toContain('>')
    expect(res.headers['content-disposition']).toMatch(/investhesis-backup-\d{4}-\d{2}-\d{2}\.csv/)
  })

  it('TC-A-1346 backup.json is BackupV11 with chains in order, per-stock memberships and no legacy keys', async () => {
    const { userId, app } = await as()
    await seedRoundTrip(userId)
    await seedStock(t.handle, userId, 'NOCHAIN')

    const res = await app.inject({ method: 'GET', url: '/exports/backup.json' })
    const backup = res.json()

    expect(BackupV12.safeParse(backup).success).toBe(true)
    expect(backup.formatVersion).toBe(12)
    expect(backup.chains.map((c: { name: string }) => c.name)).toEqual(['Semis', 'Gas > Power', 'Banks', 'Gaming', 'Cloud & Co'])
    expect(Object.keys(backup.chains[0]).sort()).toEqual(['createdAt', 'description', 'id', 'name', 'order', 'updatedAt'])
    const ids = new Set(backup.chains.map((c: { id: string }) => c.id))
    for (const s of backup.stocks) {
      expect(s).not.toHaveProperty('valueChain')
      expect(s).not.toHaveProperty('valueChainPosition')
      for (const m of s.chains) {
        expect(ids.has(m.chainId)).toBe(true)
        expect(Object.keys(m).sort()).toEqual(['addedAt', 'chainId', 'position'])
      }
    }
    expect(backup.stocks.find((s: { ticker: string }) => s.ticker === 'NOCHAIN').chains).toEqual([])
    expect(JSON.stringify(backup)).not.toContain(userId)
    expect(BackupV2.safeParse(backup).success).toBe(false)
    const extra = { ...backup, stocks: [{ ...backup.stocks[0], weight: 1 }, ...backup.stocks.slice(1)] }
    const parsed = BackupV12.safeParse(extra)
    expect(parsed.success).toBe(false)
    expect(parsed.success ? [] : parsed.error.issues.map((i) => i.path.join('.'))).toContain('stocks.0.weight')
  })

  it('TC-A-1347 an exported CSV imported into an empty account gives the same chains, order, positions and memberships', async () => {
    const u = await as()
    const w = await as()
    await seedRoundTrip(u.userId)

    const csvFile = (await u.app.inject({ method: 'GET', url: '/exports/backup.csv' })).rawPayload
    const prev = await preview(w.app, csvFile)
    const done = await confirm(w.app, csvFile)
    const again = (await w.app.inject({ method: 'GET', url: '/exports/backup.csv' })).body

    expect(prev.json().rows.some((r: { status: string }) => r.status === 'error')).toBe(false)
    expect(done.json().chainsCreated).toBe(5)
    expect(await chainNames(w.userId)).toEqual(await chainNames(u.userId))
    expect(await memberships(w.userId)).toEqual(await memberships(u.userId))
    const clean = (text: string) => text.replace(/^﻿/, '').split('\r\n').map((l) => l.split(',').slice(0, 12).join(','))
    expect(clean(again)).toEqual(clean((await u.app.inject({ method: 'GET', url: '/exports/backup.csv' })).body))
    expect((await chainSnapshot(t.handle, w.userId)).members).toHaveLength((await chainSnapshot(t.handle, u.userId)).members.length)
  })
})
