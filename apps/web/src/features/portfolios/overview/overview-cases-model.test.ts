import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { PortfolioSummary } from '@investhesis/domain'
import { describe, expect, it } from 'vitest'
import type { Stock } from '@/features/stocks/types'
import { cardFigures } from '../portfolios-model'
import { foldSlices } from './fold-slices'
import { OV_A, ovAStocks, ovBig, ovE, portfolio, seeded, thbPortfolio, thbStock, usStock } from './overview-case-helpers'
import { overviewOf, type Overview } from './overview-model'

// portfolio-overview T-005: TC-C-3130..3139 (the model's boundaries and invariants), TC-C-3171 (no float arithmetic).
const run = (portfolios: PortfolioSummary[], stocks: Stock[], rate: string | null) => overviewOf({ portfolios, stocks, rate })
const byPortfolioShares = (o: Overview) => o.byPortfolio.map((p) => p.share)

/** The parts the By portfolio ring folds (a part with no value has no slice), as `split-card.tsx` builds them. */
const ringParts = (o: Overview) => o.byPortfolio.filter((p) => p.total > 0n && p.share !== null).map((p) => ({ key: p.id, value: p.total, weight: p.share as string, member: p.name }))

describe('TC-C-3130 shares of a total round half up at one decimal', () => {
  const pair = (a: number, b: number) =>
    run(
      [thbPortfolio('a', 'A', `${a}.00`), thbPortfolio('b', 'B', `${b}.00`)],
      [thbStock('X', [['a', `${a}.0000`, '1.0000']]), thbStock('Y', [['b', `${b}.0000`, '1.0000']])],
      null,
    )

  it('TC-C-3130 B1 12.25 and 87.75 read 12.3 and 87.8 (the legend adds to 100.1)', () => {
    const o = pair(1225, 8775)
    expect(byPortfolioShares(o)).toEqual(['12.3', '87.8'])
    expect(o.holdings.map((h) => h.weight)).toEqual(['87.8', '12.3'])
  })

  it('TC-C-3130 B2 12.249 and 87.751 read 12.2 and 87.8', () => {
    const o = pair(12249, 87751)
    expect(byPortfolioShares(o)).toEqual(['12.2', '87.8'])
    expect(o.holdings.map((h) => h.weight)).toEqual(['87.8', '12.2'])
  })

  it('TC-C-3130 B3 12.251 and 87.749 read 12.3 and 87.7', () => {
    const o = pair(12251, 87749)
    expect(byPortfolioShares(o)).toEqual(['12.3', '87.7'])
    expect(o.holdings.map((h) => h.weight)).toEqual(['87.7', '12.3'])
  })
})

describe('TC-C-3131 average cost rounds half up at four places', () => {
  const z = (a: string, b: string) => run([portfolio('a', 'A'), portfolio('b', 'B')], [thbStock('Z', [['a', '1.0000', a], ['b', '1.0000', b]])], null).holdings[0]!

  it('TC-C-3131 C1 1.0001 and 1.0002 give 2.0000 shares, cost 2.00 and an average of 1.0002 (1.00015 rounds up)', () => {
    expect(z('1.0001', '1.0002')).toMatchObject({ shares: '2.0000', costOwn: '2.00', averageCost: '1.0002' })
  })

  it('TC-C-3131 C2 two lines of 1.0001 average 1.0001, and each line keeps its own average cost', () => {
    const row = z('1.0001', '1.0001')
    expect(row.averageCost).toBe('1.0001')
    expect(z('1.0001', '1.0002').lines.map((l) => l.averageCost)).toEqual(['1.0001', '1.0002'])
  })
})

describe('TC-C-3132 money rounds half up at display and never before a sum', () => {
  it('TC-C-3132 C3 2.0050 costs 2.01 and C4 2.0049 costs 2.00', () => {
    expect(run([portfolio('a', 'A')], [thbStock('Z', [['a', '1.0000', '2.0050']])], null).holdings[0]!.costOwn).toBe('2.01')
    expect(run([portfolio('a', 'A')], [thbStock('Z', [['a', '1.0000', '2.0049']])], null).holdings[0]!.costOwn).toBe('2.00')
  })

  it('TC-C-3132 C5 $1,000 at 34.528105 is ฿34,528.105 exact in the row and ฿34,528.11 in the figures', () => {
    const o = run([portfolio('a', 'A', { currency: 'USD', costBasis: { USD: '1000.00', THB: null } })], [usStock('W', [['a', '1.0000', '1000.0000']])], '34.528105')
    expect(o.holdings[0]!.costThb).toBe(3452810500000000000n)
    expect(o.total).toBe(3452811n * 10n ** 12n)
  })

  it('TC-C-3132 two such rows add 69,056.21, not the 69,056.22 of two rounded rows', () => {
    const o = run([portfolio('a', 'A', { currency: 'USD', costBasis: { USD: '2000.00', THB: null } })], [usStock('W1', [['a', '1.0000', '1000.0000']]), usStock('W2', [['a', '1.0000', '1000.0000']])], '34.528105')
    expect(o.holdings.reduce((s, h) => s + (h.costThb ?? 0n), 0n)).toBe(6905621n * 10n ** 12n)
    expect(o.invested).toBe(o.holdings.reduce((s, h) => s + (h.costThb ?? 0n), 0n))
  })
})

describe('TC-C-3133 fractional shares and the widest price', () => {
  it('TC-C-3133 C6 0.5 and 0.25 at 10.0000 give 0.7500 shares, cost 7.50 and an average of 10.0000', () => {
    const o = run([portfolio('a', 'A'), portfolio('b', 'B')], [thbStock('Z', [['a', '0.5000', '10.0000'], ['b', '0.2500', '10.0000']])], null)
    expect(o.holdings[0]).toMatchObject({ shares: '0.7500', costOwn: '7.50', averageCost: '10.0000' })
  })

  it('TC-C-3133 C7 99,999,999,999,999.9999 (the widest numeric(18,4)) is exact: no NaN, no exponent', () => {
    const o = run([portfolio('a', 'A')], [thbStock('V', [['a', '1.0000', '99999999999999.9999']])], null)
    const row = o.holdings[0]!
    expect(row.costOwn).toBe('100000000000000.00')
    expect(row.averageCost).toBe('99999999999999.9999')
    expect(row.costThb).toBe(999999999999999999n * 10n ** 10n)
    expect(JSON.stringify(row.costOwn)).not.toMatch(/NaN|e\+/)
  })
})

/** 20 generated datasets from a fixed seed: integer costs, so the cards' two-place sums and the rows' exact sums agree. */
function generated(n: number): { portfolios: PortfolioSummary[]; stocks: Stock[]; rate: string | null }[] {
  const g = seeded(3134)
  return Array.from({ length: n }, (_, d) => {
    const count = 1 + g.int(4)
    const ids = Array.from({ length: count }, (_, i) => `g${d}p${i}`)
    const cost = new Map<string, { usd: number; thb: number }>(ids.map((id) => [id, { usd: 0, thb: 0 }]))
    const stocks: Stock[] = []
    for (let s = 0; s < 1 + g.int(5); s++) {
      const us = g.pick([true, false])
      const rows = ids.filter(() => g.pick([true, false, false])).map((id) => ({ id, shares: g.pick([1, 2, 0.5, 2.5]), avg: g.pick([10, 20, 40, 100]) }))
      for (const r of rows) cost.get(r.id)![us ? 'usd' : 'thb'] += r.shares * r.avg
      const rowsText: [string, string, string][] = rows.map((r) => [r.id, r.shares.toFixed(4), r.avg.toFixed(4)])
      stocks.push(us ? usStock(`U${d}${s}`, rowsText) : thbStock(`T${d}${s}`, rowsText))
    }
    const portfolios = ids.map((id) =>
      portfolio(id, `Portfolio ${id}`, {
        costBasis: { USD: cost.get(id)!.usd > 0 ? cost.get(id)!.usd.toFixed(2) : null, THB: cost.get(id)!.thb > 0 ? cost.get(id)!.thb.toFixed(2) : null },
        cash: { THB: `${g.int(5) * 100}.0000`, USD: `${g.int(3) * 10}.0000` },
      }),
    )
    return { portfolios, stocks, rate: g.pick([null, '35', '34.5']) }
  })
}

describe('TC-C-3134 the figures agree with each other in every dataset', () => {
  const sets = [
    { portfolios: OV_A, stocks: ovAStocks(), rate: '35' as string | null },
    { portfolios: OV_A, stocks: ovAStocks(), rate: null as string | null },
    { portfolios: [thbPortfolio('a', 'A', '1225.00'), thbPortfolio('b', 'B', '8775.00')], stocks: [thbStock('X', [['a', '1225.0000', '1.0000']]), thbStock('Y', [['b', '8775.0000', '1.0000']])], rate: null as string | null },
    ...generated(20),
  ]

  it.each(sets.map((s, i) => [i, s] as const))('TC-C-3134 dataset %i: total, splits, rows and cards add up', (_i, set) => {
    const o = run(set.portfolios, set.stocks, set.rate)
    expect(o.total).toBe(o.invested + o.cash)
    expect(o.byPortfolio.reduce((s, p) => s + p.total, 0n)).toBe(o.total)
    expect(o.holdings.reduce((s, h) => s + (h.costThb ?? 0n), 0n)).toBe(o.invested)
    for (const h of o.holdings) {
      expect(h.lines.reduce((s, l) => s + BigInt(l.shares.replace('.', '')), 0n)).toBe(BigInt(h.shares.replace('.', '')))
      const cents = h.lines.reduce((s, l) => s + BigInt(l.cost.replace('.', '')), 0n)
      expect(cents).toBe(BigInt(h.costOwn.replace('.', '')))
    }
    o.byPortfolio.forEach((p, i) => expect(p.invested).toBe(cardFigures(set.portfolios[i]!, set.rate).counted * 10n ** 12n))
    expect(o.byCurrency.reduce((s, c) => s + (c.value ?? 0n), 0n)).toBe(o.total)
  })

  it('TC-C-3134 OV-BIG (50 portfolios, 500 stocks, 1,000 positions) holds the same invariants', () => {
    const { portfolios, stocks } = ovBig()
    const o = run(portfolios, stocks, '35')
    expect(o.holdings).toHaveLength(500)
    expect(o.byPortfolio).toHaveLength(50)
    expect(o.total).toBe(o.invested + o.cash)
    expect(o.holdings.reduce((s, h) => s + (h.costThb ?? 0n), 0n)).toBe(o.invested)
    expect(o.byPortfolio.reduce((s, p) => s + p.total, 0n)).toBe(o.total)
    expect(o.byCurrency.reduce((s, c) => s + (c.value ?? 0n), 0n)).toBe(o.total)
  })
})

describe('TC-C-3135 and TC-C-3136 the fold of many portfolios', () => {
  it('TC-C-3135 E1 eight portfolios have no Other', () => {
    const slices = foldSlices(ringParts(run(ovE([80, 70, 60, 50, 40, 30, 20, 10]), [], null)), 8)
    expect(slices).toHaveLength(8)
    expect(slices.some((s) => s.key === 'other')).toBe(false)
  })

  it('TC-C-3135 E2 nine portfolios: eight slices (97.8) and an Other of 1 member at 2.2', () => {
    const o = run(ovE([90, 80, 70, 60, 50, 40, 30, 20, 10]), [], null)
    expect(byPortfolioShares(o)).toEqual(['20.0', '17.8', '15.6', '13.3', '11.1', '8.9', '6.7', '4.4', '2.2'])
    const slices = foldSlices(ringParts(o), 8)
    expect(slices.slice(0, 8).map((s) => s.weight)).toEqual(['20.0', '17.8', '15.6', '13.3', '11.1', '8.9', '6.7', '4.4'])
    expect(slices[8]).toMatchObject({ key: 'other', weight: '2.2' })
    expect(slices[8]!.members).toHaveLength(1)
  })

  it('TC-C-3136 E3 fifty portfolios of 1..50: Other holds 42 members at 70.8', () => {
    const slices = foldSlices(ringParts(run(ovE(Array.from({ length: 50 }, (_, i) => i + 1)), [], null)), 8)
    expect(slices.slice(0, 8).map((s) => s.weight)).toEqual(['3.9', '3.8', '3.8', '3.7', '3.6', '3.5', '3.5', '3.4'])
    expect(slices[8]).toMatchObject({ key: 'other', weight: '70.8' })
    expect(slices[8]!.members).toHaveLength(42)
  })

  it('TC-C-3136 E4 fifty equal portfolios: eight slices of 2.0 and Other 84.0; equal parts order by key (the portfolio id, as built)', () => {
    const ids = ovE(Array.from({ length: 50 }, () => 100)).map((p, i) => ({ ...p, id: `e${String(i + 1).padStart(2, '0')}`, name: `P${i + 1}` }))
    const o = run(ids, [], null)
    const slices = foldSlices(ringParts(o), 8)
    expect(slices.slice(0, 8).map((s) => [s.key, s.weight])).toEqual(Array.from({ length: 8 }, (_, i) => [`e${String(i + 1).padStart(2, '0')}`, '2.0']))
    expect(slices[8]).toMatchObject({ weight: '84.0' })
    expect(slices[8]!.members).toHaveLength(42)
  })

  it('TC-C-3136 E5 a portfolio with total 0 is a table row at 0.0 and no slice; Other stays the exact remainder', () => {
    const o = run([...ovE([80, 70, 60, 50, 40, 30, 20, 10]), thbPortfolio('zero', 'Zero', null)], [], null)
    expect(o.byPortfolio.at(-1)).toMatchObject({ name: 'Zero', share: '0.0' })
    const slices = foldSlices(ringParts(o), 8)
    expect(slices).toHaveLength(8)
    expect(slices.some((s) => s.key === 'zero')).toBe(false)
  })
})

describe('TC-C-3138 and TC-C-3139 lines and held-unknown', () => {
  const three = (names: [string, string, string], ids: [string, string, string]) =>
    run(
      ids.map((id, i) => portfolio(id, names[i]!)),
      [usStock('ADBE', [[ids[0], '1.0000', '10.0000'], [ids[1], '2.0000', '20.0000'], [ids[2], '3.0000', '30.0000']])],
      '35',
    ).holdings[0]!

  it('TC-C-3138 three portfolios Main, main and Dime give three lines in name order (code units: Dime, Main, main), each with its id', () => {
    const row = three(['Main', 'main', 'Dime'], ['a', 'b', 'c'])
    expect(row.lines.map((l) => [l.portfolioName, l.portfolioId])).toEqual([['Dime', 'c'], ['Main', 'a'], ['main', 'b']])
    expect(row.lines.reduce((s, l) => s + Number(l.shares), 0)).toBe(Number(row.shares))
    expect(row.lines.reduce((s, l) => s + Number(l.cost), 0)).toBe(Number(row.costOwn))
  })

  it('TC-C-3138 two portfolios with the same name stay two lines with two ids (ordered by id)', () => {
    const row = three(['Main', 'Main', 'Dime'], ['z', 'y', 'c'])
    expect(row.lines.map((l) => [l.portfolioName, l.portfolioId])).toEqual([['Dime', 'c'], ['Main', 'y'], ['Main', 'z']])
  })

  it('TC-C-3139 held-unknown counts 0, 1 and 2; a stock with holding null is not held at all', () => {
    const unknown = (t: string) => usStock(t, [], { holding: { shares: null, averageCost: null, costCurrency: 'USD' } })
    const base = run(OV_A, ovAStocks().filter((s) => s.ticker !== 'KO'), '35')
    const one = run(OV_A, ovAStocks(), '35')
    const two = run(OV_A, [...ovAStocks(), unknown('MSFT')], '35')
    const none = run(OV_A, [...ovAStocks().filter((s) => s.ticker !== 'KO'), usStock('JNJ', [], { holding: null })], '35')
    expect([base.heldUnknownCount, one.heldUnknownCount, two.heldUnknownCount, none.heldUnknownCount]).toEqual([0, 1, 2, 0])
    for (const o of [one, two, none]) {
      expect(o.total).toBe(base.total)
      expect(o.counts).toEqual(base.counts)
      expect(o.holdings.map((h) => [h.stock.ticker, h.weight])).toEqual(base.holdings.map((h) => [h.stock.ticker, h.weight]))
      expect(o.holdings.some((h) => h.stock.ticker === 'KO' || h.stock.ticker === 'MSFT')).toBe(false)
    }
  })
})

describe('TC-C-3171 exact math in the model and the fold', () => {
  const read = (...p: string[]) => readFileSync(resolve(process.cwd(), 'src/features/portfolios', ...p), 'utf8')
  const bare = (text: string) =>
    text
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '')
      .replace(/'[^'\n]*'|"[^"\n]*"|`[^`]*`/g, '""')

  it('TC-C-3171 no Number(, parseFloat, parseInt, toFixed, Math. or float literal in overview-model.ts and fold-slices.ts', () => {
    for (const file of ['overview-model.ts', 'fold-slices.ts']) expect(bare(read('overview', file)), file).not.toMatch(/Number\(|parseFloat|parseInt|Math\.|\d\.\d|toFixed/)
  })

  it('TC-C-3171 ringSlices calls foldSlices: there is no second copy of the fold rule', () => {
    const ring = bare(read('portfolio-ring-model.ts'))
    expect(ring).toMatch(/foldSlices\(/)
    expect(ring).not.toMatch(/slice\(0, *(MAX|8)|\.slice\(8\)/)
  })
})
