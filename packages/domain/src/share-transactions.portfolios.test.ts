import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { firstNegativeByPortfolio, positionOf, positionsOf } from './share-transactions.ts'

const A = 'a'
const B = 'b'
let n = 0
const t = (
  portfolioId: string,
  type: 'buy' | 'sell',
  shares: string,
  price: string,
  extra: { fee?: string | null; date?: string } = {},
) => ({
  portfolioId,
  type,
  shares,
  price,
  fee: extra.fee ?? null,
  date: extra.date ?? '2026-01-01',
  time: null,
  currency: 'USD' as const,
  seq: ++n,
})

describe('positionsOf', () => {
  it('TC-U-1905: positions per portfolio and total', () => {
    const p = positionsOf([
      t(A, 'buy', '10', '100', { fee: '10', date: '2026-01-01' }),
      t(B, 'buy', '10', '120', { date: '2026-02-01' }),
      t(A, 'sell', '5', '130', { date: '2026-03-01' }),
    ])
    const a = p.byPortfolio.get(A)
    const b = p.byPortfolio.get(B)
    expect([a?.shares, a?.averageCost, a?.costBasis]).toEqual(['5', '101.0000', '505.00'])
    expect([b?.shares, b?.averageCost, b?.costBasis]).toEqual(['10', '120.0000', '1200.00'])
    expect(p.total).toMatchObject({
      shares: '15',
      averageCost: '113.6667',
      costBasis: '1705.00',
      minBuyPrice: '100',
      maxBuyPrice: '120',
      count: 3,
    })
  })

  it('TC-U-1906: a sold-out portfolio is listed, soldOut, and adds nothing to the total', () => {
    const p = positionsOf([t(A, 'buy', '5', '10'), t(A, 'sell', '5', '12'), t(B, 'buy', '2', '50')])
    expect(p.byPortfolio.get(A)).toMatchObject({ shares: '0', soldOut: true, averageCost: null })
    expect(p.total).toMatchObject({ shares: '2', averageCost: '50.0000', soldOut: false })
  })

  it('TC-U-1907: the total uses exact fractions, not rounded outputs', () => {
    const log = [A, B].flatMap((id) => [t(id, 'buy', '3', '1', { fee: '0.01' }), t(id, 'sell', '1', '1')])
    const p = positionsOf(log)
    expect(p.byPortfolio.get(A)?.costBasis).toBe('2.01')
    expect(p.total).toMatchObject({ costBasis: '4.01', averageCost: '1.0033' })
  })

  it('TC-U-1908: a one-portfolio log equals positionOf', () => {
    const logs = [
      [t(A, 'buy', '120.5', '33.1234')],
      [t(A, 'buy', '10', '100', { fee: '1.5' }), t(A, 'sell', '4', '120'), t(A, 'buy', '3', '90', { date: '2026-02-01' })],
      [t(A, 'buy', '5', '10'), t(A, 'sell', '5', '12')],
      [],
    ]
    for (const log of logs) expect(positionsOf(log).total).toEqual(positionOf(log))
  })

  it('TC-U-1909: the negative check runs per portfolio', () => {
    const log = [t(A, 'buy', '10', '1', { date: '2026-01-01' }), t(B, 'sell', '5', '1', { date: '2026-02-01' })]
    expect(firstNegativeByPortfolio(log)).toEqual({ portfolioId: B, date: '2026-02-01' })
    expect(firstNegativeByPortfolio(log.slice(0, 1))).toBeNull()
  })
})

// seeded generator
const prng = (start: number) => {
  let seed = start
  return (k: number) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed % k
  }
}

/** A valid log (never negative) in one portfolio. */
function validLog(rnd: (k: number) => number, pid: string, len: number, baseDay: number) {
  const log: ReturnType<typeof t>[] = []
  let held = 0
  for (let i = 0; i < len; i++) {
    const sell = held > 0 && rnd(3) === 0
    const sh = sell ? 1 + rnd(held) : 1 + rnd(20)
    held += sell ? -sh : sh
    const day = String(1 + ((baseDay + i) % 28)).padStart(2, '0')
    log.push(t(pid, sell ? 'sell' : 'buy', String(sh), String(1 + rnd(500)), { fee: rnd(2) ? String(rnd(9)) : null, date: `2026-03-${day}` }))
  }
  return log
}

/** Reference walk: basis as the fraction num/den, integers only. */
function reference(log: ReturnType<typeof t>[]) {
  let sh = 0n
  let num = 0n
  let den = 1n
  for (const x of log) {
    const s = BigInt(x.shares)
    if (x.type === 'buy') {
      num = num + den * (s * BigInt(x.price) + BigInt(x.fee ?? '0'))
      sh += s
    } else {
      num = num * (sh - s)
      den = den * sh
      sh -= s
    }
    if (sh === 0n) {
      num = 0n
      den = 1n
    }
  }
  return { sh, num, den }
}
const fixed = (num: bigint, den: bigint, scale: number) => {
  const unit = 10n ** BigInt(scale)
  const v = (2n * num * unit + den) / (2n * den)
  return `${v / unit}.${(v % unit).toString().padStart(scale, '0')}`
}

describe('positionsOf properties', () => {
  it('TC-U-1914: matches a reference walk over 500 seeded random logs in 1..5 portfolios', () => {
    const rnd = prng(1900)
    for (let run = 0; run < 500; run++) {
      const ids = Array.from({ length: 1 + rnd(5) }, (_, i) => `p${i}`)
      const parts = ids.map((id, i) => validLog(rnd, id, 1 + rnd(8), i * 3))
      const sorted = parts.map((part) => [...part].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.seq - b.seq)))
      const log = parts.flat()
      const p = positionsOf(log)
      let totSh = 0n
      let totNum = 0n
      let totDen = 1n
      for (const [i, id] of ids.entries()) {
        const r = reference(sorted[i] ?? [])
        const got = p.byPortfolio.get(id)
        expect(got?.shares).toBe(r.sh.toString())
        expect(got?.averageCost).toBe(r.sh > 0n ? fixed(r.num, r.den * r.sh, 4) : null)
        totSh += r.sh
        totNum = totNum * r.den + r.num * totDen
        totDen = totDen * r.den
      }
      expect(p.total.shares).toBe(totSh.toString())
      expect(p.total.averageCost).toBe(totSh > 0n ? fixed(totNum, totDen * totSh, 4) : null)
      expect(p.total.costBasis).toBe(totSh > 0n ? fixed(totNum, totDen, 2) : null)
      expect(ids.length === 1 ? p.total : positionOf(log).currency).toEqual(ids.length === 1 ? positionOf(log) : 'USD')
    }
  })

  it('TC-U-1910: merging two never-negative logs is never negative', () => {
    const rnd = prng(1910)
    for (let run = 0; run < 300; run++) {
      const a = validLog(rnd, A, 1 + rnd(10), 0)
      const b = validLog(rnd, B, 1 + rnd(10), 5)
      expect(firstNegativeByPortfolio([...a, ...b])).toBeNull()
      expect(firstNegativeByPortfolio([...a, ...b.map((x) => ({ ...x, portfolioId: A }))])).toBeNull()
    }
  })

  it('positionsOf over 1,000 entries in 10 portfolios runs in under 50 ms', () => {
    const log = Array.from({ length: 1000 }, (_, i) =>
      t(`p${i % 10}`, i % 30 >= 20 ? 'sell' : 'buy', '1', String(10 + (i % 7)), { date: `2026-02-${String(1 + (i % 28)).padStart(2, '0')}` }),
    )
    // The first call pays for the engine's compile of the function (68 ms once, under the load of the whole suite); the case is about the steady cost.
    for (let i = 0; i < 3; i++) positionsOf(log)
    const t0 = performance.now()
    positionsOf(log)
    const ms = performance.now() - t0
    console.log(`positionsOf(1000 entries, 10 portfolios): ${ms.toFixed(1)} ms`)
    expect(ms).toBeLessThan(50)
  })

  it('never passes through a JavaScript number', () => {
    const src = readFileSync(new URL('./share-transactions.ts', import.meta.url), 'utf8')
    expect(src).not.toMatch(/Number\(|parseFloat|toFixed/)
  })
})
