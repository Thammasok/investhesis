import { describe, expect, it } from 'vitest'
import { Backup, BackupV1, BackupV2, BackupV4, BackupV5, BackupV7, BackupV8, BackupV11, BackupV12, EXPORT_COLUMNS, exportRow, toDelimited, type ExportableStock } from './export.ts'
import { canonicaliseRow, TEMPLATE_COLUMNS } from './template.ts'
import { StockInput } from './stock-schema.ts'

const base = (over: Partial<ExportableStock>): ExportableStock => ({
  id: 'x',
  createdAt: '2026-01-01T00:00:00.000Z',
  ticker: 'NVDA',
  market: 'US',
  exchange: 'NASDAQ',
  name: 'NVIDIA',
  gicsSector: null,
  setIndustryGroup: null,
  chains: [],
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
  indexMembership: [],
  ceoStyle: null,
  holding: null,
  favorite: false,
  listIds: [],
  ...over,
})
const col = (row: string[], header: string) => row[EXPORT_COLUMNS.indexOf(header)]

describe('EXPORT_COLUMNS and exportRow', () => {
  it('TC-U-520: the template headers (now 20), then the seven export-only columns', () => {
    expect(EXPORT_COLUMNS).toHaveLength(27)
    expect(EXPORT_COLUMNS.slice(0, 20)).toEqual(TEMPLATE_COLUMNS.map((c) => c.header))
    expect(EXPORT_COLUMNS.slice(20)).toEqual(['lists', 'held', 'favorite', 'shares', 'average_cost', 'cost_currency', 'ceo_style'])
  })

  it('TC-U-521: a US stock puts GICS in sector and leaves gics_sector empty', () => {
    const row = exportRow(
      base({ gicsSector: 'Information Technology', indexMembership: ['S&P 500', 'Nasdaq-100'] }),
      new Map(),
    )
    expect(row).toHaveLength(27)
    expect(col(row, 'sector')).toBe('Information Technology')
    expect(col(row, 'gics_sector')).toBe('')
    expect(col(row, 'index_membership')).toBe('S&P 500;Nasdaq-100')
    expect(['lists', 'shares', 'average_cost', 'cost_currency'].map((h) => col(row, h))).toEqual(['', '', '', ''])
    expect(col(row, 'held')).toBe('no')
  })

  it('TC-U-522: a TH stock puts the SET group in sector and GICS in gics_sector', () => {
    const row = exportRow(
      base({ ticker: 'PTTEP', market: 'TH', exchange: 'SET', setIndustryGroup: 'Resources', gicsSector: 'Energy' }),
      new Map(),
    )
    expect(col(row, 'sector')).toBe('Resources')
    expect(col(row, 'gics_sector')).toBe('Energy')
  })

  it('TC-U-523: holdings columns', () => {
    const a = exportRow(
      base({ holding: { shares: '1000.0000', averageCost: '120.5000', costCurrency: 'THB' } }),
      new Map(),
    )
    const b = exportRow(base({ holding: { shares: null, averageCost: null, costCurrency: 'USD' } }), new Map())
    const pick = (r: string[]) => ['held', 'shares', 'average_cost', 'cost_currency'].map((h) => col(r, h))
    expect(pick(a)).toEqual(['yes', '1000.0000', '120.5000', 'THB'])
    expect(pick(b)).toEqual(['yes', '', '', 'USD'])
  })

  it('TC-U-524: list names sorted and joined, unknown ids ignored', () => {
    const names = new Map([
      ['l1', 'core'],
      ['l2', 'Watching'],
    ])
    expect(col(exportRow(base({ listIds: ['l2', 'l1', 'gone'] }), names), 'lists')).toBe('core;Watching')
  })

  it('TC-U-529: exportRow fed through canonicaliseRow gives the same StockInput (US and TH)', () => {
    const us = base({
      gicsSector: 'Information Technology',
      chains: [{ chainId: 'c1', name: 'Chips', order: 0, position: 'Upstream' }],
      size: 'Mega',
      style: 'Growth',
      economicCycle: 'Cyclical',
      lynchType: 'Fast Grower',
      lifeCycle: 'Growth',
      customers: ['B2B', 'B2C'],
      revenueTypes: ['Product sale'],
      moat: 'Network effect',
      themes: ['AI', 'GPU'],
      volatility: 'High',
      indexMembership: ['S&P 500', 'Nasdaq-100'],
    })
    const th = base({
      ticker: 'PTTEP',
      market: 'TH',
      exchange: 'SET',
      name: 'PTT Exploration, "PTTEP"',
      setIndustryGroup: 'Resources',
      gicsSector: 'Energy',
      chains: [{ chainId: 'c2', name: 'Oil and gas', order: 0, position: 'Upstream' }],
      size: 'Large',
      style: 'Dividend',
      economicCycle: 'Cyclical',
      lynchType: 'Stalwart',
      lifeCycle: 'Mature',
      customers: ['B2B'],
      revenueTypes: ['Product sale'],
      moat: 'Cost advantage',
      themes: ['Energy'],
      volatility: 'Mid',
      indexMembership: ['SET50'],
    })
    for (const stock of [us, th]) {
      const row = exportRow(stock, new Map())
      const cells = Object.fromEntries(EXPORT_COLUMNS.map((h, i) => [h, row[i] ?? '']))
      const result = canonicaliseRow(cells)
      expect(result.ok).toBe(true)
      if (!result.ok) return
      const { id: _i, createdAt: _c, holding: _h, favorite: _f, ceoStyle: _s, listIds: _l, chains, ...expected } = stock
      expect(result.input).toEqual(StockInput.parse(expected))
      expect(result.chains).toEqual(chains.map((c) => ({ name: c.name, position: c.position })))
    }
  })
})

describe('toDelimited', () => {
  it('TC-U-525: comma quoting, CRLF, nothing escaped for formulas', () => {
    expect(toDelimited([['a,b', 'say "hi"', 'line1\nline2', '=1+1', 'plain']], ',')).toBe(
      '"a,b","say ""hi""","line1\nline2",=1+1,plain\r\n',
    )
  })

  it('TC-U-526: a tab separator quotes tabs, not commas', () => {
    expect(toDelimited([['a,b', 'c\td']], '\t')).toBe('a,b\t"c\td"\r\n')
  })

  it('TC-U-530: CR is quoted; no rows is an empty string', () => {
    expect(toDelimited([['a\rb']], ',')).toBe('"a\rb"\r\n')
    expect(toDelimited([], ',')).toBe('')
  })
})

describe('BackupV1', () => {
  const stamp = '2026-11-24T09:30:00.000Z'
  const uuid = '0193a0aa-0000-7000-8000-000000000001'
  const stock = {
    id: uuid,
    market: 'TH',
    ticker: 'PTT',
    exchange: 'SET',
    currency: 'THB',
    name: 'PTT',
    indexMembership: ['SET50'],
    gicsSector: 'Energy',
    setIndustryGroup: 'Resources',
    valueChain: null,
    valueChainPosition: null,
    size: null,
    style: null,
    economicCycle: 'Cyclical',
    lynchType: null,
    lifeCycle: null,
    customers: [],
    revenueTypes: [],
    moat: null,
    themes: [],
    volatility: null,
    lensSources: { economicCycle: 'default' },
    holding: { shares: '1000.0000', averageCost: null, costCurrency: 'THB' },
    createdAt: stamp,
    updatedAt: stamp,
  }
  const settings = { concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null }
  const head = { format: 'investhesis-backup', formatVersion: 1, exportedAt: stamp }

  it('TC-U-527: accepts a full and an empty backup', () => {
    const full = {
      ...head,
      stocks: [stock],
      lists: [{ id: uuid, name: 'Core', createdAt: stamp, updatedAt: stamp, stockIds: [uuid] }],
      settings: { concentrationThreshold: 35, usdThbRate: '34.045000', usdThbRateUpdatedAt: stamp },
    }
    expect(BackupV1.safeParse(full).success).toBe(true)
    expect(BackupV1.safeParse({ ...head, stocks: [], lists: [], settings }).success).toBe(true)
  })

  it('TC-U-528: rejects a wrong format or version and a stock with listIds, naming the path', () => {
    const ok = { ...head, stocks: [], lists: [], settings }
    const path = (v: unknown) => BackupV1.safeParse(v).error?.issues[0]?.path
    expect(path({ ...ok, format: 'other' })).toEqual(['format'])
    expect(path({ ...ok, formatVersion: 2 })).toEqual(['formatVersion'])
    expect(path({ ...ok, stocks: [{ ...stock, listIds: [] }] })).toEqual(['stocks', 0, 'listIds'])
    expect(path({ ...ok, formatVersion: undefined })).toEqual(['formatVersion'])
  })
})

describe('BackupV2', () => {
  const stamp = '2026-11-24T09:30:00.000Z'
  const uuid = '0193a0aa-0000-7000-8000-000000000001'
  const thesis = {
    id: uuid,
    stockId: uuid,
    type: 'buy',
    date: '2026-11-20',
    note: 'x',
    targetPrice: null,
    invalidation: null,
    createdAt: stamp,
    updatedAt: stamp,
  }
  const v2 = {
    format: 'investhesis-backup',
    formatVersion: 2,
    exportedAt: stamp,
    stocks: [],
    lists: [],
    settings: { concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null },
    theses: [thesis],
  }

  it('TC-U-709: accepts theses and keeps the strict rule', () => {
    expect(BackupV2.safeParse(v2).success).toBe(true)
    expect(Backup).toBe(BackupV12)
    const extra = BackupV2.safeParse({ ...v2, theses: [{ ...thesis, userId: 'x' }] })
    expect(extra.error?.issues[0]?.path).toEqual(['theses', 0, 'userId'])
    const { theses: _theses, ...v1Shape } = { ...v2, formatVersion: 1 }
    expect(BackupV1.safeParse(v1Shape).success).toBe(true)
    expect(BackupV1.safeParse(v2).success).toBe(false)
    expect(BackupV2.safeParse({ ...v2, theses: [{ ...thesis, type: 'hold' }] }).success).toBe(false)
  })
})

describe('value chains columns (v2.0)', () => {
  it('TC-U-1352: exportRow writes the first chain into the old columns and all into value_chains', () => {
    const chains = [
      { chainId: 'b', name: 'Cloud', order: 0, position: null },
      { chainId: 'a', name: 'AI & Semis', order: 1, position: 'Upstream' as const },
    ]
    const row = exportRow(base({ chains }), new Map())
    expect([col(row, 'value_chain'), col(row, 'value_chain_position'), col(row, 'value_chains')]).toEqual([
      'Cloud',
      '',
      'Cloud; AI & Semis > Upstream',
    ])
    const none = exportRow(base({}), new Map())
    expect([col(none, 'value_chain'), col(none, 'value_chain_position'), col(none, 'value_chains')]).toEqual(['', '', ''])
  })
})

describe('favorite column and BackupV5 (v1.0)', () => {
  const held = { shares: '1.0000', averageCost: null, costCurrency: 'USD' as const }

  it('TC-U-1705: exportRow writes the favorite cell after held', () => {
    const a = exportRow(base({ favorite: true, holding: held }), new Map())
    const b = exportRow(base({ favorite: false, holding: null }), new Map())
    expect(EXPORT_COLUMNS.indexOf('favorite')).toBe(EXPORT_COLUMNS.indexOf('held') + 1)
    expect([col(a, 'held'), col(a, 'favorite')]).toEqual(['yes', 'yes'])
    expect([col(b, 'held'), col(b, 'favorite')]).toEqual(['no', 'no'])
  })

  const stamp = '2026-12-06T09:30:00.000Z'
  const uuid = '0193a0aa-0000-7000-8000-000000000001'
  const stock = {
    id: uuid, market: 'US', ticker: 'NVDA', exchange: 'NASDAQ', currency: 'USD', name: 'NVIDIA',
    indexMembership: [], gicsSector: null, setIndustryGroup: null, chains: [],
    size: null, style: null, economicCycle: null, lynchType: null, lifeCycle: null,
    customers: [], revenueTypes: [], moat: null, themes: [], volatility: null,
    lensSources: {}, holding: null, createdAt: stamp, updatedAt: stamp,
  }
  const v5 = (st: unknown) => ({
    format: 'investhesis-backup', formatVersion: 5, exportedAt: stamp, chains: [],
    stocks: [st], lists: [],
    settings: { concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null },
    theses: [], outsideCompanies: [], relations: [], watchPoints: [],
  })

  it('TC-U-1706: the new backup needs a boolean favorite on every stock', () => {
    const path = (v: unknown) => BackupV5.safeParse(v).error?.issues[0]?.path
    expect(path(v5(stock))).toEqual(['stocks', 0, 'favorite'])
    expect(BackupV5.safeParse(v5({ ...stock, favorite: true })).success).toBe(true)
    expect(path(v5({ ...stock, favorite: 'yes' }))).toEqual(['stocks', 0, 'favorite'])
  })

  it('TC-U-1707: the old version still parses its own file, and rejects favorite', () => {
    const v4 = { ...v5(stock), formatVersion: 4 }
    expect(BackupV4.safeParse(v4).success).toBe(true)
    expect(BackupV4.safeParse({ ...v4, stocks: [{ ...stock, favorite: true }] }).error?.issues[0]?.path).toEqual([
      'stocks', 0, 'favorite',
    ])
  })
})

describe('BackupV7', () => {
  const stamp = '2026-12-07T00:00:00.000Z'
  const id = '00000000-0000-4000-8000-000000000001'
  const pid = '00000000-0000-4000-8000-0000000000aa'
  const tx = { id, stockId: id, portfolioId: pid, type: 'buy', date: '2026-12-01', time: null, shares: '1', price: '1', fee: null, currency: 'USD', note: null, openingBalance: false, createdAt: stamp, updatedAt: stamp }
  const sample = (over: Record<string, unknown> = {}) => ({
    format: 'investhesis-backup', formatVersion: 7, exportedAt: stamp, chains: [], stocks: [], lists: [],
    settings: { concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null },
    theses: [], outsideCompanies: [], relations: [], watchPoints: [],
    portfolios: [{ id: pid, name: 'Dime', description: null, createdAt: stamp, updatedAt: stamp }],
    transactions: [tx], ...over,
  })

  it('TC-U-1913: accepts portfolios and portfolioId, refuses a missing portfolioId or version 6', () => {
    expect(BackupV7.safeParse(sample()).success).toBe(true)
    const { portfolioId: _p, ...noPf } = tx
    expect(BackupV7.safeParse(sample({ transactions: [noPf] })).error?.issues[0]?.path.join('.')).toBe('transactions.0.portfolioId')
    expect(BackupV7.safeParse(sample({ formatVersion: 6 })).error?.issues[0]?.path.join('.')).toBe('formatVersion')
  })
})

describe('BackupV8', () => {
  const stamp = '2026-12-08T00:00:00.000Z'
  const pid = '00000000-0000-4000-8000-0000000000aa'
  const sample = (formatVersion: number, currency?: 'USD' | null) => ({
    format: 'investhesis-backup', formatVersion, exportedAt: stamp, chains: [], stocks: [], lists: [],
    settings: { concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null },
    theses: [], outsideCompanies: [], relations: [], watchPoints: [], transactions: [],
    portfolios: [{ id: pid, name: 'Dime', description: null, createdAt: stamp, updatedAt: stamp, ...(currency === undefined ? {} : { currency }) }],
  })

  it('TC-U-2005: backup v8 needs the portfolio currency key', () => {
    const path = (v: unknown) => BackupV8.safeParse(v).error?.issues[0]?.path.join('.')
    expect(path(sample(8))).toBe('portfolios.0.currency')
    expect(BackupV8.safeParse(sample(8, 'USD')).success).toBe(true)
    expect(BackupV8.safeParse(sample(8, null)).success).toBe(true)
    expect(path(sample(7, 'USD'))).toBe('formatVersion')
  })
})

describe('BackupV11', () => {
  const at = '2026-12-12T00:00:00.000Z'
  const id = '00000000-0000-4000-8000-000000000001'
  const note = {
    id,
    stockId: id,
    title: 'Why I hold',
    body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Moat' }] }] },
    text: 'Moat',
    pinned: true,
    createdAt: at,
    updatedAt: at,
  }
  const v11 = (over: Record<string, unknown> = {}) => ({
    format: 'investhesis-backup', formatVersion: 11, exportedAt: at, chains: [], stocks: [], lists: [],
    settings: { concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null },
    theses: [], outsideCompanies: [], relations: [], watchPoints: [], transactions: [], portfolios: [],
    ceoYears: [], financials: { lineItems: [], periods: [] }, notes: [note], ...over,
  })

  it('TC-U-2811: accepts notes, refuses a userId key and version 10', () => {
    expect(BackupV11.safeParse(v11()).success).toBe(true)
    const extra = BackupV11.safeParse(v11({ notes: [{ ...note, userId: 'x' }] }))
    expect(extra.error?.issues.map((i) => i.path)).toContainEqual(['notes', 0, 'userId'])
    expect(BackupV11.safeParse(v11({ formatVersion: 10 })).error?.issues.map((i) => i.path)).toContainEqual(['formatVersion'])
    expect(BackupV11.safeParse(v11({ notes: undefined })).success).toBe(false)
  })
})

describe('BackupV12', () => {
  const at = '2026-12-13T00:00:00.000Z'
  const id = '00000000-0000-4000-8000-000000000001'
  const v11 = {
    format: 'investhesis-backup', formatVersion: 11, exportedAt: at, chains: [], stocks: [], lists: [],
    settings: { concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null },
    theses: [], outsideCompanies: [], relations: [], watchPoints: [], transactions: [], portfolios: [],
    ceoYears: [], financials: { lineItems: [], periods: [] }, notes: [],
  }
  const row = { id, portfolioId: id, time: null, rate: null, amountReceived: null, stockId: null, note: null, createdAt: at, updatedAt: at }
  const cash = [
    { ...row, kind: 'deposit', date: '2026-12-01', currency: 'THB', amount: '50000.0000' },
    { ...row, kind: 'conversion', date: '2026-12-02', currency: 'THB', amount: '100000.0000', rate: '35.200000', amountReceived: '2840.9091' },
  ]
  const v12 = (over: Record<string, unknown> = {}) => ({ ...v11, formatVersion: 12, cash, ...over })

  it('TC-U-3209: backup v12 is v11 plus the cash entries, strict on unknown keys', () => {
    // Arrange
    const relabelled = { ...v11, formatVersion: 12 }
    const extra = v12({ cash: [{ ...cash[0], extra: 1 }] })

    // Act
    const results = [
      BackupV12.safeParse(relabelled).error?.issues.map((i) => i.path.join('.')),
      BackupV12.safeParse(v12()).success,
      BackupV12.safeParse(extra).error?.issues.map((i) => i.path.join('.')),
      BackupV12.safeParse(v11).error?.issues.map((i) => i.path.join('.')),
    ]

    // Assert
    expect(Backup).toBe(BackupV12)
    expect(results).toEqual([['cash'], true, ['cash.0.extra'], ['formatVersion', 'cash']])
  })

  it('TC-U-3209: a cash row refuses a user id, a bad kind and a bad time, and v11 still parses as v11', () => {
    // Act
    const paths = [{ userId: 'x' }, { kind: 'bonus' }, { time: '25:00' }].map((bad) => BackupV12.safeParse(v12({ cash: [{ ...cash[0], ...bad }] })).error?.issues.map((i) => i.path.join('.')))

    // Assert
    expect(paths).toEqual([['cash.0.userId'], ['cash.0.kind'], ['cash.0.time']])
    expect(BackupV11.safeParse(v11).success).toBe(true)
  })
})
