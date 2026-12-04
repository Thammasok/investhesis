import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { chainKey, groupChains, type ChainStockInput } from '../packages/domain/src/index.ts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminCreateUser, API, psql, publishableKey, signedIn } from './lib/stack.ts'

/**
 * Value chains v2.0 T-002: the managed-chains migration, its conversion of populated data, and privacy (needs `pnpm db:start`).
 *
 * Approach (no second database): the conversion is replayed inside ONE psql session and ONE rolled-back
 * transaction. It drops the two new tables, seeds stocks in the pre-migration shape (value_chain,
 * value_chain_position), runs the migration file itself, selects what the tables hold, and rolls back,
 * so the local database ends unchanged. The replay is a single `psql` call, so the seed is never
 * visible to other tests.
 */
const MIGRATION = readFileSync(new URL('../supabase/migrations/20261201000000_managed_chains.sql', import.meta.url), 'utf8')
const DROP_MIGRATION = readFileSync(new URL('../supabase/migrations/20261202000000_drop_stock_value_chain.sql', import.meta.url), 'utf8')
const A = randomUUID()
const B = randomUUID()
const C = randomUUID() // the large/odd dataset
const ids = Array.from({ length: 24 }, () => randomUUID())

type Seed = { id: string; user: string; ticker: string; chain: string | null; pos: string | null; at: string; shares?: string }
const q = (s: string | null) => (s === null ? 'null' : `'${s.replaceAll("'", "''")}'`)
const stockInsert = (s: Seed) =>
  `insert into app.stocks (id, user_id, market, exchange, currency, ticker, name, value_chain, value_chain_position, created_at)
   values ('${s.id}', '${s.user}', 'US', 'NASDAQ', 'USD', '${s.ticker}', 'n ${s.ticker}', ${q(s.chain)}, ${q(s.pos)}, '${s.at}');`

const seeds: Seed[] = [
  { id: ids[0]!, user: A, ticker: 'S1', chain: 'ai & semis', pos: 'Midstream', at: '2026-01-01T00:00:00Z' },
  { id: ids[1]!, user: A, ticker: 'S2', chain: 'AI & Semis', pos: 'Upstream', at: '2026-02-01T00:00:00Z' },
  { id: ids[2]!, user: A, ticker: 'S3', chain: ' Oil & Gas ', pos: 'None', at: '2026-03-01T00:00:00Z' },
  { id: ids[3]!, user: A, ticker: 'S4', chain: null, pos: null, at: '2026-03-02T00:00:00Z' },
  { id: ids[4]!, user: B, ticker: 'S5', chain: 'AI & Semis', pos: null, at: '2026-03-03T00:00:00Z' },
  // size ordering: Zed 3, Alpha 2, beta 2 (capital before lower case)
  ...['beta', 'beta', 'Alpha', 'Alpha', 'Zed', 'Zed', 'Zed'].map(
    (chain, i): Seed => ({ id: ids[5 + i]!, user: A, ticker: `O${i}`, chain, pos: i % 2 ? 'Downstream' : 'Integrated', at: `2026-04-0${i + 1}T00:00:00Z` }),
  ),
  // a blank name is not a chain
  { id: ids[12]!, user: A, ticker: 'BL', chain: '   ', pos: 'Upstream', at: '2026-05-01T00:00:00Z' },
]
const SENTINELS = ['AI & Semis', 'ÉNERGIE', 'Ölgesellschaft', 'น้ำมันและก๊าซ', 'Mixed Ünïcode']
SENTINELS.forEach((chain, i) => seeds.push({ id: ids[13 + i]!, user: C, ticker: `K${i}`, chain, pos: null, at: `2026-06-0${i + 1}T00:00:00Z` }))

type Drop = { chains: string[]; members: string[]; cols: number; sources: string[] }
type Replay = { drop: Drop; chains: { user: string; name: string; key: string; order: number; description: string | null }[]; members: { user: string; chain: string; stock: string; pos: string | null }[]; stocks: string; legacy: ChainStockInput[] }
let replay: Replay

function runReplay(): Replay {
  const sql = [
    '\\set ON_ERROR_STOP on',
    '\\pset tuples_only on',
    '\\pset format unaligned',
    'begin;',
    'drop table app.chain_stocks; drop table app.chains;',
    // The real database has already dropped the old columns; the replay starts from the pre-migration shape.
    'alter table app.stocks add column value_chain text, add column value_chain_position text;',
    ...seeds.map(stockInsert),
    "select 'STOCKS|' || count(*) || '|' || md5(string_agg(id::text || ticker || coalesce(value_chain,'') || coalesce(value_chain_position,''), ',' order by id::text)) from app.stocks;",
    MIGRATION,
    "select 'CHAIN|' || user_id || '|' || name || '|' || name_key || '|' || sort_order || '|' || coalesce(description, '~') from app.chains where user_id in ('" + [A, B, C].join("','") + "') order by user_id, sort_order;",
    "select 'MEMBER|' || m.user_id || '|' || c.name || '|' || s.ticker || '|' || coalesce(m.position, '~') from app.chain_stocks m join app.chains c on c.id = m.chain_id join app.stocks s on s.id = m.stock_id where m.user_id in ('" + [A, B, C].join("','") + "') order by 1;",
    "select 'STOCKS|' || count(*) || '|' || md5(string_agg(id::text || ticker || coalesce(value_chain,'') || coalesce(value_chain_position,''), ',' order by id::text)) from app.stocks;",
    // The second file: s1 carries lens_sources keys of the old columns, and s9 got a chain name after the first file.
    `update app.stocks set lens_sources = '{"valueChain":"manual","valueChainPosition":"manual","moat":"manual"}' where id = '${ids[0]}';`,
    stockInsert({ id: ids[23]!, user: A, ticker: 'S9', chain: 'Late', pos: 'Upstream', at: '2026-07-01T00:00:00Z' }),
    DROP_MIGRATION,
    "select 'DCHAIN|' || name || '|' || sort_order from app.chains where user_id = '" + A + "' order by sort_order;",
    "select 'DMEMBER|' || c.name || '|' || s.ticker || '|' || coalesce(m.position, '~') from app.chain_stocks m join app.chains c on c.id = m.chain_id join app.stocks s on s.id = m.stock_id where m.user_id = '" + A + "' order by 1;",
    "select 'DCOLS|' || count(*) from information_schema.columns where table_schema='app' and table_name='stocks' and column_name in ('value_chain','value_chain_position');",
    "select 'DSOURCES|' || k from app.stocks, jsonb_object_keys(lens_sources) k where id = '" + ids[0] + "' order by k;",
    'rollback;',
  ].join('\n')
  const r = psql(sql)
  expect(r.status, r.err).toBe(0)
  const lines = r.out.split('\n')
  const part = (tag: string) => lines.filter((l) => l.startsWith(tag + '|')).map((l) => l.split('|').slice(1))
  const stocks = part('STOCKS')
  expect(stocks[0], 'the migration must leave every stock row untouched').toEqual(stocks[1])
  return {
    chains: part('CHAIN').map(([user, name, key, order, d]) => ({ user: user!, name: name!, key: key!, order: Number(order), description: d === '~' ? null : d! })),
    members: part('MEMBER').map(([user, chain, stock, pos]) => ({ user: user!, chain: chain!, stock: stock!, pos: pos === '~' ? null : pos! })),
    stocks: stocks[1]!.join('|'),
    legacy: [],
    drop: {
      chains: part('DCHAIN').map((x) => `${x[0]}|${x[1]}`),
      members: part('DMEMBER').map((x) => x.join('|')),
      cols: Number(part('DCOLS')[0]?.[0]),
      sources: part('DSOURCES').map((x) => x[0]!),
    },
  }
}

beforeAll(() => {
  replay = runReplay()
})
afterAll(() => {
  psql(`delete from app.stocks where user_id in ('${A}','${B}','${C}');`)
})

const of = (user: string) => replay.chains.filter((c) => c.user === user)

describe('value chains T-002: conversion of populated data', () => {
  it('TC-U-1315 names group by key and titles take the earliest-created spelling', () => {
    // sizes: ai & semis 2, Oil & Gas 1; its title is the earliest-created spelling (lower case)
    expect(of(A).map((c) => c.name)).toContain('ai & semis')
    expect(of(A).map((c) => c.name)).not.toContain('AI & Semis')
    expect(of(A).map((c) => c.name)).toContain('Oil & Gas')
    expect(of(B).map((c) => [c.name, c.order])).toEqual([['AI & Semis', 0]])
    const members = (user: string, chain: string) => replay.members.filter((m) => m.user === user && m.chain === chain).map((m) => [m.stock, m.pos])
    expect(members(A, 'ai & semis')).toEqual([['S1', 'Midstream'], ['S2', 'Upstream']])
    expect(members(A, 'Oil & Gas')).toEqual([['S3', null]]) // 'None' is not a position
    expect(replay.members.some((m) => m.stock === 'S4' || m.stock === 'BL')).toBe(false) // no chain, blank chain
    expect(of(A).some((c) => c.name.trim() === '')).toBe(false)
  })

  it('TC-U-1316 order is size descending, then title in code-unit order', () => {
    // Zed (3), then the 2-stock chains Alpha, beta, ai & semis in C collation ('A' < 'a' ; 'ai' < 'beta'), then Oil & Gas (1)
    expect(of(A).map((c) => c.name)).toEqual(['Zed', 'Alpha', 'ai & semis', 'beta', 'Oil & Gas'])
    expect(of(A).map((c) => c.order)).toEqual([0, 1, 2, 3, 4])
  })

  it('TC-U-1317 the SQL key equals the domain chainKey for the sentinel names', () => {
    const got = of(C).map((c) => [c.name, c.key])
    expect(got).toHaveLength(SENTINELS.length)
    for (const [name, key] of got) expect(key, name).toBe(chainKey(name!))
    expect(of(A).concat(of(B)).every((c) => c.key === chainKey(c.name))).toBe(true)
  })

  it('TC-U-1317 lower() and chainKey agree on the open-item names (Greek final sigma, dotted I, Turkish I, no-break space)', () => {
    // The design only promises equality for ASCII, Latin-1 and Thai; this records what Postgres does for the rest.
    const names = ['ΟΔΟΣ', 'İstanbul Oil', 'ISTANBUL OIL', 'ı', 'a\u00a0B', 'ǅ']
    const out = psql(names.map((n) => `select lower(${q(n)});`).join('\n'))
    expect(out.status, out.err).toBe(0)
    const sql = out.out.split('\n')
    expect(sql).toHaveLength(names.length)
    names.forEach((n, i) => expect(sql[i], n).toBe(chainKey(n)))
  })

  it('TC-A-1300 groupChains over the new tables gives the chains the old columns held (counts, areas, order)', () => {
    const base = { market: 'US', gicsSector: null, setIndustryGroup: null, size: null, style: null, economicCycle: null, lynchType: null, lifeCycle: null, customers: [], revenueTypes: [], moat: null, themes: [], volatility: null, indexMembership: [], holding: null, name: '' }
    const areaOf = (p: string | null) => (p === 'Upstream' || p === 'Midstream' || p === 'Downstream' || p === 'Integrated' ? p : 'NoPosition')
    for (const user of [A, B, C]) {
      const mine = seeds.filter((s) => s.user === user)
      // what the v1.0 page showed: chains by key, largest first, then title in code-unit order, with the earliest spelling as title
      const legacy = new Map<string, { title: string; at: string; count: number; areas: Map<string, number> }>()
      for (const s of mine) {
        if (!s.chain?.trim()) continue
        const key = chainKey(s.chain)
        const entry = legacy.get(key) ?? { title: s.chain.trim(), at: s.at, count: 0, areas: new Map() }
        if (s.at < entry.at) Object.assign(entry, { title: s.chain.trim(), at: s.at })
        entry.count += 1
        entry.areas.set(areaOf(s.pos), (entry.areas.get(areaOf(s.pos)) ?? 0) + 1)
        legacy.set(key, entry)
      }
      const expected = [...legacy].sort(([, a], [, b]) => b.count - a.count || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0))
      const list = of(user).map((c) => ({ id: c.key, name: c.name, description: c.description, order: c.order }))
      const fresh: ChainStockInput[] = mine.map((s) => ({
        ...base,
        id: s.id,
        ticker: s.ticker,
        createdAt: s.at,
        chains: replay.members
          .filter((x) => x.user === user && x.stock === s.ticker)
          .map((m) => ({ chainId: chainKey(m.chain), name: m.chain, order: 0, position: m.pos as 'Upstream' | null })),
      }))
      const b = groupChains({ chains: list, stocks: fresh, usdThbRate: null, narrowed: false })
      expect(b.chains.map((c) => [c.key, c.count, c.title])).toEqual(expected.map(([k, e]) => [k, e.count, e.title]))
      for (const [key, e] of expected) {
        const chain = b.chains.find((c) => c.key === key)
        for (const area of chain?.areas ?? []) expect(area.count, `${key} ${area.position}`).toBe(e.areas.get(area.position) ?? 0)
      }
    }
  })

  it('TC-A-1300 the first migration changes no stock row (the figures above are computed on the same rows)', () => {
    expect(replay.stocks).toMatch(/^\d+\|[0-9a-f]{32}$/)
  })

  it('TC-U-1400 the second migration picks up names written before the switch and drops the columns', () => {
    // s9 ("Late") had no membership: its chain is appended at the end of A's order and s9 joins it
    expect(replay.drop.chains.at(-1)).toMatch(/^Late\|\d+$/)
    expect(replay.drop.chains.filter((c) => c.startsWith('Late|'))).toHaveLength(1)
    expect(replay.drop.members).toContain('Late|S9|Upstream')
    // s1 was already in "ai & semis": no duplicate membership, same position
    expect(replay.drop.members.filter((m) => m.endsWith('|S1|Midstream'))).toHaveLength(1)
    expect(replay.drop.members.filter((m) => m.includes('|S1|'))).toHaveLength(1)
    // the columns are gone and the lens_sources keys of the old fields are stripped
    expect(replay.drop.cols).toBe(0)
    expect(replay.drop.sources).toEqual(['moat'])
  })

  it('TC-A-1304 the real database has no old columns after both migrations', () => {
    const cols = psql(`select count(*) from information_schema.columns where table_schema='app' and table_name='stocks' and column_name in ('value_chain','value_chain_position');`)
    expect(cols.out).toBe('0')
  })
})

describe('value chains T-002: the tables are private to the API role', () => {
  it('TC-A-1305 row level security is on, no policy exists, the columns match design.md', () => {
    const rls = psql(`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and relname in ('chains','chain_stocks') and relrowsecurity order by 1;`)
    const policies = psql(`select count(*) from pg_policies where schemaname = 'app' and tablename in ('chains','chain_stocks');`)
    const cols = psql(`select table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable from information_schema.columns where table_schema = 'app' and table_name in ('chains','chain_stocks') order by 1;`)
    expect(rls.out.split('\n')).toEqual(['chain_stocks', 'chains'])
    expect(policies.out).toBe('0')
    expect(cols.out.split('\n')).toEqual([
      'chain_stocks.added_at timestamp with time zone NO',
      'chain_stocks.chain_id uuid NO',
      'chain_stocks.position text YES',
      'chain_stocks.stock_id uuid NO',
      'chain_stocks.updated_at timestamp with time zone NO',
      'chain_stocks.user_id uuid NO',
      'chains.created_at timestamp with time zone NO',
      'chains.description text YES',
      'chains.id uuid NO',
      'chains.name text NO',
      'chains.name_key text NO',
      'chains.sort_order integer NO',
      'chains.updated_at timestamp with time zone NO',
      'chains.user_id uuid NO',
    ])
  })

  it.each([
    ['anon', 'app.chains'],
    ['authenticated', 'app.chains'],
    ['anon', 'app.chain_stocks'],
    ['authenticated', 'app.chain_stocks'],
  ])('TC-A-1305 SET ROLE %s then select from %s fails with permission denied for schema app', (role, table) => {
    const r = psql(`\\set ON_ERROR_STOP on\nset role ${role}; select * from ${table};`)
    expect(r.status).not.toBe(0)
    expect(r.err).toContain('permission denied for schema app')
  })

  it('TC-A-1305 the Data API never returns a chain row for the publishable key or a signed-in user', async () => {
    const stock = randomUUID()
    const chain = randomUUID()
    const owner = randomUUID()
    psql(`insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values ('${stock}', '${owner}', 'US', 'NASDAQ', 'USD', 'VC106', 'x');
          insert into app.chains (id, user_id, name, name_key, sort_order) values ('${chain}', '${owner}', 'TC-A-1304 private chain', 'tc-a-1304 private chain', 0);
          insert into app.chain_stocks (chain_id, stock_id, user_id) values ('${chain}', '${stock}', '${owner}');`)
    try {
      const user = await adminCreateUser()
      const { session } = await signedIn(user.email)
      for (const table of ['chains', 'chain_stocks']) {
        for (const token of [publishableKey(), session.access_token]) {
          const res = await fetch(`${API}/rest/v1/${table}`, { headers: { apikey: publishableKey(), authorization: `Bearer ${token}`, 'accept-profile': 'app' } })
          const text = await res.text()
          expect(res.ok, `${table}: ${res.status}`).toBe(false)
          expect(text).not.toContain('TC-A-1304')
          expect(text).not.toContain(chain)
        }
      }
    } finally {
      psql(`delete from app.chains where user_id = '${owner}'; delete from app.stocks where user_id = '${owner}';`)
    }
  })
})

describe('value chains T-012: conversion details, a failing migration, the second file and the composite keys', () => {
  it('TC-A-1301 one chain per user and key, dense order, valid positions, no description, distinct ids, no cross-user rows', () => {
    const keys = replay.chains.map((c) => `${c.user}|${c.key}`)
    expect(new Set(keys).size).toBe(keys.length)
    expect(of(A).map((c) => c.name)).toEqual(expect.arrayContaining(['ai & semis', 'Oil & Gas', 'Zed', 'Alpha', 'beta']))
    expect(of(A).map((c) => c.name)).not.toContain('AI & Semis')
    expect(of(B).map((c) => c.order)).toEqual([0])
    for (const user of [A, B, C]) expect(of(user).map((c) => c.order)).toEqual(of(user).map((_, i) => i))
    expect(replay.chains.every((c) => c.description === null)).toBe(true)
    expect(replay.members.every((m) => m.pos === null || ['Upstream', 'Midstream', 'Downstream', 'Integrated'].includes(m.pos))).toBe(true)
    // a stock with no chain or a blank chain has no membership; every named stock has exactly one
    const named = seeds.filter((x) => x.chain?.trim())
    for (const seed of named) expect(replay.members.filter((m) => m.user === seed.user && m.stock === seed.ticker), seed.ticker).toHaveLength(1)
    for (const m of replay.members) expect(seeds.find((x) => x.ticker === m.stock)?.user).toBe(m.user)
  })

  it('TC-A-1302 names the domain keeps apart or together stay so within a user (printed differences are findings)', () => {
    const names = ['ASCII Mixed', 'Ünï Çodé', 'Straße', 'น้ำมัน', 'น้ำมัน'.normalize('NFD'), 'İstanbul Oil', 'ΟΔΟΣ', 'a\u00a0B', 'ǅ']
    const lowered = psql(names.map((n) => `select lower(btrim(${q(n)}));`).join('\n'))
    expect(lowered.status, lowered.err).toBe(0)
    const sql = lowered.out.split('\n')
    const differences = names.filter((n, i) => sql[i] !== chainKey(n))
    if (differences.length > 0) console.log(`TC-A-1302 SQL key differs from chainKey for: ${differences.join(' | ')}`)
    // Within a user, the migration must not create two chains for names the domain treats as one.
    const domainGroups = new Map<string, string[]>()
    for (const n of names) domainGroups.set(chainKey(n), [...(domainGroups.get(chainKey(n)) ?? []), n])
    for (const group of domainGroups.values()) expect(new Set(group.map((n) => sql[names.indexOf(n)])).size, group.join(',')).toBe(1)
    for (const n of ['ASCII Mixed', 'Ünï Çodé', 'น้ำมัน']) expect(sql[names.indexOf(n)]).toBe(chainKey(n))
  })

  it('TC-A-1303 a migration that fails halfway leaves the old columns, the stocks and the tables as they were, and a clean run works', () => {
    const sql = [
      'begin;',
      'drop table app.chain_stocks; drop table app.chains;',
      'alter table app.stocks add column value_chain text, add column value_chain_position text;',
      ...seeds.slice(0, 4).map(stockInsert),
      "select 'BEFORE|' || count(*) || '|' || md5(string_agg(id::text || ticker || coalesce(value_chain,''), ',' order by id::text)) from app.stocks where user_id in ('" + A + "');",
      'create table app.chains (nothing int);', // an incompatible table in the way
      'savepoint attempt;',
      MIGRATION,
      'rollback to savepoint attempt;',
      "select 'AFTER|' || count(*) || '|' || md5(string_agg(id::text || ticker || coalesce(value_chain,''), ',' order by id::text)) from app.stocks where user_id in ('" + A + "');",
      "select 'COLS|' || count(*) from information_schema.columns where table_schema = 'app' and table_name = 'stocks' and column_name in ('value_chain','value_chain_position');",
      "select 'TABLES|' || coalesce(to_regclass('app.chain_stocks')::text, 'none');",
      'drop table app.chains;', // the fix
      'savepoint clean;',
      MIGRATION,
      "select 'CLEAN|' || count(*) from app.chain_stocks where user_id in ('" + A + "');",
      'rollback;',
    ].join('\n')
    const r = psql(sql)
    const line = (tag: string) => r.out.split('\n').filter((l) => l.startsWith(tag + '|')).map((l) => l.split('|').slice(1))
    expect(line('AFTER')[0]).toEqual(line('BEFORE')[0])
    expect(line('COLS')[0]).toEqual(['2'])
    expect(line('TABLES')[0]).toEqual(['none'])
    expect(Number(line('CLEAN')[0]?.[0])).toBeGreaterThan(0)
  })

  it('TC-A-1304 the second file joins an existing chain by key, appends a new one, and running its conversion again changes nothing', () => {
    const user = randomUUID()
    const [s1, s2, s3] = [randomUUID(), randomUUID(), randomUUID()]
    const [conversion] = DROP_MIGRATION.split('alter table app.stocks drop column')
    const sql = [
      '\\set ON_ERROR_STOP on',
      'begin;',
      'drop table app.chain_stocks; drop table app.chains;',
      'alter table app.stocks add column value_chain text, add column value_chain_position text;',
      stockInsert({ id: s1, user, ticker: 'D1', chain: 'Existing', pos: 'Upstream', at: '2026-01-01T00:00:00Z' }),
      MIGRATION,
      // written after the first file: a different case of an existing chain, a new chain, a second new chain
      stockInsert({ id: s2, user, ticker: 'D2', chain: 'EXISTING', pos: 'Downstream', at: '2026-02-01T00:00:00Z' }),
      stockInsert({ id: s3, user, ticker: 'D3', chain: 'Brand New', pos: 'None', at: '2026-03-01T00:00:00Z' }),
      conversion!,
      "select 'ONE|' || (select count(*) from app.chains where user_id = '" + user + "') || '|' || (select count(*) from app.chain_stocks where user_id = '" + user + "');",
      conversion!,
      "select 'TWO|' || (select count(*) from app.chains where user_id = '" + user + "') || '|' || (select count(*) from app.chain_stocks where user_id = '" + user + "');",
      "select 'CHAIN|' || name || '|' || sort_order from app.chains where user_id = '" + user + "' order by sort_order;",
      "select 'MEMBER|' || s.ticker || '|' || c.name || '|' || coalesce(m.position, '~') from app.chain_stocks m join app.chains c on c.id = m.chain_id join app.stocks s on s.id = m.stock_id where m.user_id = '" + user + "' order by 1;",
      'rollback;',
    ].join('\n')
    const r = psql(sql)
    expect(r.status, r.err).toBe(0)
    const line = (tag: string) => r.out.split('\n').filter((l) => l.startsWith(tag + '|')).map((l) => l.split('|').slice(1))
    expect(line('ONE')[0]).toEqual(['2', '3'])
    expect(line('TWO')).toEqual(line('ONE'))
    expect(line('CHAIN')).toEqual([['Existing', '0'], ['Brand New', '1']])
    expect(line('MEMBER')).toEqual([['D1', 'Existing', 'Upstream'], ['D2', 'Existing', 'Downstream'], ['D3', 'Brand New', '~']])
  })

  it('TC-A-1328 a membership can never join two users, and deleting a stock removes its memberships and keeps the chain', () => {
    const [u, v] = [randomUUID(), randomUUID()]
    const [su, sv, cu, cv] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
    psql(`insert into app.stocks (id, user_id, market, exchange, currency, ticker, name) values ('${su}', '${u}', 'US', 'NYSE', 'USD', 'XU', 'x'), ('${sv}', '${v}', 'US', 'NYSE', 'USD', 'XV', 'x');
          insert into app.chains (id, user_id, name, name_key, sort_order) values ('${cu}', '${u}', 'U chain', 'u chain', 0), ('${cv}', '${v}', 'V chain', 'v chain', 0);`)
    try {
      const attempts = [
        `insert into app.chain_stocks (chain_id, stock_id, user_id) values ('${cv}', '${su}', '${u}');`,
        `insert into app.chain_stocks (chain_id, stock_id, user_id) values ('${cu}', '${sv}', '${u}');`,
        `insert into app.chain_stocks (chain_id, stock_id, user_id) values ('${cv}', '${su}', '${v}');`,
      ]
      for (const attempt of attempts) {
        const r = psql(`\\set ON_ERROR_STOP on\n${attempt}`)
        expect(r.status).not.toBe(0)
        expect(r.err).toContain('violates foreign key constraint')
      }
      expect(psql(`select count(*) from app.chain_stocks where user_id in ('${u}', '${v}');`).out).toBe('0')
      expect(psql(`\\set ON_ERROR_STOP on\ninsert into app.chain_stocks (chain_id, stock_id, user_id) values ('${cu}', '${su}', '${u}');`).status).toBe(0)
      psql(`delete from app.stocks where id = '${su}';`)
      expect(psql(`select count(*) from app.chain_stocks where chain_id = '${cu}';`).out).toBe('0')
      expect(psql(`select count(*) from app.chains where id = '${cu}';`).out).toBe('1')
    } finally {
      psql(`delete from app.chains where user_id in ('${u}', '${v}'); delete from app.stocks where user_id in ('${u}', '${v}');`)
    }
  })
})
