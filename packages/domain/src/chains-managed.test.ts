import { describe, expect, it } from 'vitest'
import {
  BackupV3,
  CHAIN_LIMITS,
  CHAIN_POSITIONS,
  ChainAddStocks,
  ChainInput,
  ChainMove,
  ChainPatch,
  ChainRemoveStocks,
  ChainRestore,
  MESSAGES,
  MembershipPatch,
  StockChains,
  decideEdit,
  formatChainCell,
  parseChainCell,
} from './index.ts'

const uuid = (n: number) => `0193a0aa-0000-7000-8000-${String(n).padStart(12, '0')}`
const ids = (n: number) => Array.from({ length: n }, (_, i) => uuid(i + 1))
const issuesOf = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  r.error?.issues ?? []

describe('managed chain schemas', () => {
  it('TC-U-1300 ChainInput trims the name and normalises the description', () => {
    expect(ChainInput.parse({ name: '  EV Batteries ', description: ' Cells\r\nand packs  ' })).toEqual({
      name: 'EV Batteries',
      description: 'Cells\nand packs',
    })
    expect(ChainInput.parse({ name: 'EV', description: '   ' })).toEqual({ name: 'EV', description: null })
  })

  it('TC-U-1301 name and description limits count code points', () => {
    const ok = (v: object) => ChainInput.safeParse(v)
    expect(ok({ name: '𝔸'.repeat(60) }).success).toBe(true)
    expect(issuesOf(ok({ name: '𝔸'.repeat(61) }))[0]?.path).toEqual(['name'])
    expect(ok({ name: 'X', description: 'ก'.repeat(500) }).success).toBe(true)
    const long = issuesOf(ok({ name: 'X', description: 'ก'.repeat(501) }))
    expect(long[0]?.path).toEqual(['description'])
    expect(long[0]?.message).toBe(MESSAGES.chainDescriptionLength)
    expect(issuesOf(ok({ name: 'a\u0000b' }))[0]?.path).toEqual(['name'])
    expect(issuesOf(ok({ name: 'X', description: 'a\u0000b' }))[0]?.path).toEqual(['description'])
  })

  it('TC-U-1302 ChainPatch needs a field and rejects unknown keys', () => {
    expect(ChainPatch.safeParse({}).success).toBe(false)
    expect(ChainPatch.safeParse({ merge: true }).success).toBe(false)
    expect(ChainPatch.safeParse({ description: null }).success).toBe(true)
    expect(ChainPatch.safeParse({ name: 'X', merge: true }).success).toBe(true)
    expect(issuesOf(ChainPatch.safeParse({ name: 'X', colour: 'red' }))[0]?.path).toEqual(['colour'])
    expect(issuesOf(ChainInput.safeParse({ name: 'X', colour: 'red' }))[0]?.path).toEqual(['colour'])
  })

  it('TC-U-1303 ChainAddStocks bounds and uniqueness', () => {
    const parse = (stockIds: string[], position: unknown = null) => ChainAddStocks.safeParse({ stockIds, position })
    expect(parse([]).success).toBe(false)
    expect(parse(ids(1)).success).toBe(true)
    expect(parse(ids(200)).success).toBe(true)
    expect(parse(ids(201)).success).toBe(false)
    expect(parse([uuid(1), uuid(1)]).success).toBe(false)
    expect(parse(ids(1), 'Sideways').success).toBe(false)
    expect(parse(ids(1), 'upstream').success).toBe(false)
    expect(parse(ids(1), 'Upstream').success).toBe(true)
    expect(CHAIN_LIMITS).toEqual({ chainsPerUser: 200, chainsPerStock: 20, descriptionMax: 500, addMax: 200 })
    expect(CHAIN_POSITIONS).toEqual(['Upstream', 'Midstream', 'Downstream', 'Integrated'])
  })

  it('TC-U-1304 StockChains refuses two refs to the same chain', () => {
    const c1 = uuid(1)
    const dup = StockChains.safeParse([
      { chainId: c1, position: null },
      { chainId: c1, position: 'Upstream' },
    ])
    expect(issuesOf(dup)[0]).toMatchObject({ path: [1], message: MESSAGES.chainDuplicateRef })
    const byName = StockChains.safeParse([
      { name: 'AI & Semis', position: null },
      { name: ' ai & semis', position: null },
    ])
    expect(issuesOf(byName)[0]).toMatchObject({ path: [1], message: MESSAGES.chainDuplicateRef })
    const many = StockChains.safeParse(Array.from({ length: 21 }, (_, i) => ({ name: `C${i}`, position: null })))
    expect(issuesOf(many)[0]).toMatchObject({ path: [], message: MESSAGES.stockChainLimit })
    expect(issuesOf(StockChains.safeParse([{ chainId: c1, name: 'X', position: null }]))[0]?.path).toEqual([0, 'name'])
    expect(StockChains.safeParse(Array.from({ length: 20 }, (_, i) => ({ name: `C${i}`, position: null }))).success).toBe(true)
    expect(StockChains.parse([])).toEqual([])
  })

  it('TC-U-1410 the small request schemas are strict', () => {
    expect(ChainMove.safeParse({ direction: 'up' }).success).toBe(true)
    expect(ChainMove.safeParse({ direction: 'left' }).success).toBe(false)
    expect(issuesOf(ChainMove.safeParse({ direction: 'up', x: 1 }))[0]?.path).toEqual(['x'])
    expect(ChainRemoveStocks.safeParse({ stockIds: ids(2) }).success).toBe(true)
    expect(ChainRemoveStocks.safeParse({ stockIds: [] }).success).toBe(false)
    expect(MembershipPatch.safeParse({ position: null }).success).toBe(true)
    expect(MembershipPatch.safeParse({}).success).toBe(false)
    const restore = {
      chain: { id: uuid(1), name: 'A', description: null, order: 0, createdAt: '2026-01-01T00:00:00.000Z' },
      members: [{ stockId: uuid(2), position: 'Upstream', addedAt: '2026-01-01T00:00:00.000Z' }],
    }
    expect(ChainRestore.safeParse(restore).success).toBe(true)
    expect(ChainRestore.safeParse({ ...restore, extra: 1 }).success).toBe(false)
  })
})

describe('chain cell format', () => {
  it('TC-U-1305 parseChainCell reads pairs, bare names and None', () => {
    expect(parseChainCell('AI & Semis > Upstream; Gaming>midstream ;Cloud; Oil > None')).toEqual({
      refs: [
        { name: 'AI & Semis', position: 'Upstream' },
        { name: 'Gaming', position: 'Midstream' },
        { name: 'Cloud', position: null },
        { name: 'Oil', position: null },
      ],
      errors: [],
    })
  })

  it("TC-U-1306 parseChainCell keeps '>' inside a name and reports bad positions", () => {
    expect(parseChainCell('A > B > Downstream; Chips > Sideways; ;  ')).toEqual({
      refs: [{ name: 'A > B', position: 'Downstream' }],
      errors: [MESSAGES.chainUnknownPosition('Sideways')],
    })
    expect(parseChainCell('')).toEqual({ refs: [], errors: [] })
    expect(parseChainCell('> Upstream').errors).toEqual([MESSAGES.required])
  })

  it('TC-U-1307 formatChainCell round-trips through parseChainCell', () => {
    const chains = [
      { name: 'AI & Semis', position: 'Upstream' as const },
      { name: 'Cloud', position: null },
    ]
    const text = formatChainCell(chains)
    expect(text).toBe('AI & Semis > Upstream; Cloud')
    expect(parseChainCell(text).refs).toEqual(chains)
    expect(formatChainCell([])).toBe('')
  })
})

it('TC-U-1412 chain messages carry their arguments', () => {
  expect(MESSAGES.chainPositionConflict('AI')).toContain('"AI"')
  expect(MESSAGES.chainUnknownPosition('x')).toContain('"x"')
})

describe('decideEdit', () => {
  const [s1, s2, s3] = [uuid(11), uuid(12), uuid(13)]
  const a = { id: 'a', name: 'AI semis', description: 'old', stockCount: 3, stockIds: [s1, s2, s3] }
  const b = { id: 'b', name: 'AI & Semis', description: null, stockCount: 12, stockIds: [s3, ...Array.from({ length: 11 }, (_, i) => uuid(100 + i))] }
  const chains = [a, b]

  it('TC-U-1308 tells edit, case-only rename, merge and unchanged apart', () => {
    expect(decideEdit({ chain: a, name: 'AI semis', description: 'old', chains })).toEqual({ kind: 'unchanged' })
    expect(decideEdit({ chain: a, name: ' AI semis ', description: ' old ', chains })).toEqual({ kind: 'unchanged' })
    expect(decideEdit({ chain: a, name: 'AI Semis', description: 'old', chains })).toEqual({ kind: 'edit' })
    expect(decideEdit({ chain: a, name: 'AI semis', description: 'new', chains })).toEqual({ kind: 'edit' })
    expect(decideEdit({ chain: a, name: 'AI semis', description: '', chains })).toEqual({ kind: 'edit' })
    expect(decideEdit({ chain: a, name: 'ai & semis', description: 'old', chains })).toEqual({
      kind: 'merge',
      target: b,
      targetCount: 12,
      overlap: 1,
    })
    expect(decideEdit({ chain: a, name: '', description: 'old', chains })).toEqual({ kind: 'invalid' })
    expect(decideEdit({ chain: a, name: 'X'.repeat(61), description: null, chains })).toEqual({ kind: 'invalid' })
    expect(decideEdit({ chain: a, name: 'X', description: 'd'.repeat(501), chains })).toEqual({ kind: 'invalid' })
  })

  it('TC-U-1411 merge overlap is 0 when member ids are not known', () => {
    const bare = { id: 'b', name: 'Other', description: null, stockCount: 4 }
    const r = decideEdit({ chain: { id: 'a', name: 'A', description: null }, name: 'other', description: null, chains: [bare] })
    expect(r).toEqual({ kind: 'merge', target: bare, targetCount: 4, overlap: 0 })
  })
})

describe('BackupV3', () => {
  const stamp = '2026-11-24T09:30:00.000Z'
  const stock = {
    id: uuid(1),
    market: 'US',
    ticker: 'NVDA',
    exchange: 'NASDAQ',
    currency: 'USD',
    name: 'NVIDIA',
    indexMembership: [],
    gicsSector: null,
    setIndustryGroup: null,
    size: null,
    style: null,
    economicCycle: null,
    lynchType: null,
    lifeCycle: null,
    customers: [],
    revenueTypes: [],
    moat: null,
    themes: [],
    volatility: null,
    lensSources: {},
    holding: null,
    chains: [{ chainId: uuid(2), position: null, addedAt: stamp }],
    createdAt: stamp,
    updatedAt: stamp,
  }
  const doc = {
    format: 'investhesis-backup',
    formatVersion: 3,
    exportedAt: stamp,
    chains: [{ id: uuid(2), name: 'AI', description: null, order: 0, createdAt: stamp, updatedAt: stamp }],
    stocks: [stock],
    lists: [],
    settings: { concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null },
    theses: [],
  }

  it('TC-U-1309 accepts chains and memberships and rejects the old stock fields', () => {
    expect(BackupV3.safeParse(doc).success).toBe(true)
    const old = BackupV3.safeParse({ ...doc, stocks: [{ ...stock, valueChain: 'AI' }] })
    expect(issuesOf(old)[0]?.path).toEqual(['stocks', 0, 'valueChain'])
    const v2 = BackupV3.safeParse({ ...doc, formatVersion: 2 })
    expect(issuesOf(v2)[0]?.path).toEqual(['formatVersion'])
    expect(BackupV3.safeParse({ ...doc, stocks: [{ ...stock, chains: [{ chainId: uuid(2), position: 'Sideways', addedAt: stamp }] }] }).success).toBe(false)
  })
})
