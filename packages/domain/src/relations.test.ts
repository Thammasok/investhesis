import { describe, expect, it } from 'vitest'
import { BackupV3, BackupV4 } from './export.ts'
import {
  OutsideCompanyPatch,
  PartyRef,
  RelationInput,
  RelationPatch,
  canonicalCompetes,
  chainRelations,
  groupStockRelations,
} from './relations.ts'
import type { Criticality, Party, Relation, Segment } from './relations.ts'

const id = (n: number) => `0193a0aa-0000-7000-8000-${String(n).padStart(12, '0')}`
const A = id(1)
const B = id(2)
const S1 = id(3)
const paths = (r: { error?: { issues: { path: PropertyKey[] }[] } }) => r.error?.issues.map((i) => i.path)

describe('RelationInput', () => {
  it('TC-U-1500 normalises text and accepts both end types', () => {
    const r = RelationInput.parse({
      kind: 'supplies',
      from: { newCompany: { name: '  TSMC ', tickerText: ' TSM / 2330.TW ' } },
      to: { stockId: S1 },
      role: ' Wafers\r\n+ CoWoS ',
      criticality: 'very_high',
      note: '   ',
    })
    expect(r.from).toEqual({ newCompany: { name: 'TSMC', tickerText: 'TSM / 2330.TW' } })
    expect(r.role).toBe('Wafers\n+ CoWoS')
    expect(r.note).toBeNull()
  })

  it('TC-U-1501 competes refuses supply fields', () => {
    const r = RelationInput.safeParse({ kind: 'competes', from: { stockId: A }, to: { stockId: B }, criticality: 'high' })
    expect(paths(r)).toEqual([['criticality']])
  })

  it('TC-U-1502 an end cannot be itself and PartyRef takes exactly one key', () => {
    expect(RelationInput.safeParse({ kind: 'supplies', from: { stockId: A }, to: { stockId: A } }).success).toBe(false)
    expect(PartyRef.safeParse({ stockId: A, companyId: B }).success).toBe(false)
    expect(PartyRef.safeParse({}).success).toBe(false)
    const two = { kind: 'supplies', from: { newCompany: { name: 'X' } }, to: { newCompany: { name: 'Y' } } }
    expect(RelationInput.safeParse(two).success).toBe(false)
    expect(RelationInput.safeParse({ kind: 'supplies', from: { stockId: A }, to: { companyId: B } }).success).toBe(true)
  })

  it('TC-U-1503 limits count code points', () => {
    const base = { kind: 'supplies', to: { stockId: S1 } }
    const newCompany = (name: string, tickerText = 'T') => ({ ...base, from: { newCompany: { name, tickerText } } })
    expect(RelationInput.safeParse(newCompany('𝔸'.repeat(120))).success).toBe(true)
    expect(RelationInput.safeParse(newCompany('𝔸'.repeat(121))).success).toBe(false)
    expect(RelationInput.safeParse(newCompany('X', 'T'.repeat(40))).success).toBe(true)
    expect(RelationInput.safeParse(newCompany('X', 'T'.repeat(41))).success).toBe(false)
    const f = { ...base, from: { stockId: A } }
    expect(RelationInput.safeParse({ ...f, role: 'ก'.repeat(200) }).success).toBe(true)
    expect(paths(RelationInput.safeParse({ ...f, role: 'ก'.repeat(201) }))).toEqual([['role']])
    expect(RelationInput.safeParse({ ...f, note: 'n'.repeat(1000) }).success).toBe(true)
    expect(paths(RelationInput.safeParse({ ...f, note: 'n'.repeat(1001) }))).toEqual([['note']])
    expect(RelationInput.safeParse(newCompany('a\u0000b')).success).toBe(false)
    expect(OutsideCompanyPatch.safeParse({ name: 'a\u0000b' }).success).toBe(false)
    expect(OutsideCompanyPatch.safeParse({ name: 'ok', tickerText: null }).success).toBe(true)
  })

  it('TC-U-1504 unknown criticality, segment or key', () => {
    const base = { kind: 'supplies', from: { stockId: A }, to: { stockId: B } }
    expect(paths(RelationInput.safeParse({ ...base, criticality: 'critical' }))).toEqual([['criticality']])
    expect(paths(RelationInput.safeParse({ ...base, segment: 'telco' }))).toEqual([['segment']])
    expect(paths(RelationInput.safeParse({ ...base, weight: 3 }))).toEqual([['weight']])
    expect(RelationPatch.safeParse({}).success).toBe(false)
    expect(RelationPatch.parse({ role: null })).toEqual({ role: null })
  })
})

describe('canonicalCompetes', () => {
  it('TC-U-1505 orders by code unit', () => {
    expect(canonicalCompetes('b1', 'a9')).toEqual(['a9', 'b1'])
    expect(canonicalCompetes('a9', 'b1')).toEqual(['a9', 'b1'])
  })
})

let n = 100
const stock = (name: string): Party => ({ type: 'stock', id: id(n++), market: 'US', ticker: name.toUpperCase(), name, held: false })
const company = (name: string): Party => ({ type: 'company', id: id(n++), name, tickerText: null, note: null })
const rel = (
  from: Party,
  to: Party,
  extra: { kind?: 'supplies' | 'competes'; criticality?: Criticality; segment?: Segment } = {},
): Relation => ({
  id: id(n++),
  kind: extra.kind ?? 'supplies',
  fromId: from.id,
  toId: to.id,
  role: null,
  criticality: extra.criticality ?? null,
  segment: extra.segment ?? null,
  note: null,
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
})
const read = (parties: Party[], relations: Relation[]) => ({
  parties: Object.fromEntries(parties.map((p) => [p.id, p])),
  relations,
  watchPoints: [],
})
const many = <const N extends readonly string[]>(make: (name: string) => Party, ...names: N) =>
  names.map((x) => make(x)) as { [K in keyof N]: Party }
const names = (xs: { party: Party }[]) => xs.map((x) => x.party.name)

describe('groupStockRelations', () => {
  it('TC-U-1506 splits suppliers, customers and competitors from both directions', () => {
    const nvda = stock('NVDA')
    const [tsmc, mu, fab, wis] = many(company, 'TSMC', 'MU', 'Fabrinet', 'Wistron')
    const [msft, smci, tesla, amd] = many(stock, 'MSFT', 'SMCI', 'Tesla', 'AMD')
    const g = groupStockRelations(
      nvda.id,
      read(
        [nvda, tsmc, mu, fab, wis, msft, smci, tesla, amd],
        [
          rel(wis, nvda),
          rel(fab, nvda, { criticality: 'medium' }),
          rel(mu, nvda, { criticality: 'high' }),
          rel(tsmc, nvda, { criticality: 'very_high' }),
          rel(nvda, tesla),
          rel(nvda, smci, { segment: 'oem_channel' }),
          rel(nvda, msft, { segment: 'hyperscaler' }),
          rel(amd, nvda, { kind: 'competes' }),
        ],
      ),
    )
    expect(names(g.suppliers)).toEqual(['TSMC', 'MU', 'Fabrinet', 'Wistron'])
    expect(g.customers.map((c) => [c.segment, names(c.entries)])).toEqual([
      ['hyperscaler', ['MSFT']],
      ['oem_channel', ['SMCI']],
      [null, ['Tesla']],
    ])
    expect(names(g.competitors)).toEqual(['AMD'])
    expect(g.counts).toEqual({ suppliers: 4, customers: 3, competitors: 1, tier2: 0 })
  })

  it('TC-U-1507 tier-2 suppliers join "via" and leave out direct suppliers', () => {
    const nvda = stock('NVDA')
    const [tsmc, samsung, asml, mu] = many(company, 'TSMC', 'Samsung Electronics', 'ASML', 'MU')
    const g = groupStockRelations(
      nvda.id,
      read(
        [nvda, tsmc, samsung, asml, mu],
        [rel(asml, tsmc), rel(asml, samsung), rel(tsmc, nvda), rel(samsung, nvda), rel(mu, tsmc), rel(mu, nvda)],
      ),
    )
    expect(g.tier2).toHaveLength(1)
    const [item] = g.tier2
    expect(item?.party.name).toBe('ASML')
    expect(item?.via.map((p) => p.name)).toEqual(['Samsung Electronics', 'TSMC'])
    expect(item?.relations.map((r) => r.toId)).toEqual([samsung.id, tsmc.id])
  })

  it('TC-U-1508 name order is by code unit, not locale', () => {
    const nvda = stock('NVDA')
    const ps = many(company, 'beta', 'Alpha', 'ไทย')
    const g = groupStockRelations(nvda.id, read([nvda, ...ps], ps.map((p) => rel(p, nvda, { criticality: 'high' }))))
    expect(names(g.suppliers)).toEqual(['Alpha', 'beta', 'ไทย'])
  })
})

describe('chainRelations', () => {
  it('TC-U-1509 draws only relations inside the stock set', () => {
    const [nvda, mu, msft, tsm, amd] = many(stock, 'NVDA', 'MU', 'MSFT', 'TSM', 'AMD')
    const rs = [rel(mu, nvda), rel(nvda, msft), rel(tsm, nvda), rel(amd, nvda, { kind: 'competes' })]
    const r = chainRelations(rs, [nvda.id, mu.id, msft.id], { [nvda.id]: 9 })
    expect(r.drawn).toEqual([rs[0], rs[1]])
    expect(r.leaveChain).toBe(11)
    expect(r.countsByStock[nvda.id]).toEqual({ suppliers: 1, customers: 1, competitors: 0 })
    expect(r.countsByStock[mu.id]).toEqual({ suppliers: 0, customers: 1, competitors: 0 })
  })
})

describe('BackupV4', () => {
  const stamp = '2026-12-04T09:30:00.000Z'
  const v3 = {
    format: 'investhesis-backup',
    formatVersion: 3,
    exportedAt: stamp,
    chains: [],
    stocks: [],
    lists: [],
    settings: { concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null },
    theses: [],
  }
  const relation = {
    id: A,
    kind: 'supplies',
    fromId: B,
    toId: S1,
    role: null,
    criticality: 'high',
    segment: null,
    note: null,
    createdAt: stamp,
    updatedAt: stamp,
  }
  const v4 = {
    ...v3,
    formatVersion: 4,
    outsideCompanies: [{ id: B, name: 'TSMC', tickerText: null, note: null, createdAt: stamp, updatedAt: stamp }],
    relations: [relation],
    watchPoints: [{ id: A, stockId: S1, text: 'Watch', order: 0, createdAt: stamp, updatedAt: stamp }],
  }

  it('TC-U-1510 accepts the new arrays and refuses unknown keys', () => {
    expect(BackupV3.safeParse(v3).success).toBe(true)
    expect(BackupV4.safeParse(v4).success).toBe(true)
    const bad = BackupV4.safeParse({ ...v4, relations: [{ ...relation, weight: 1 }] })
    expect(bad.error?.issues[0]?.path).toEqual(['relations', 0, 'weight'])
  })
})
