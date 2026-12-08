import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { BackupV6 } from './export.ts'
import {
  firstNegative,
  holdingOfPosition,
  logCurrency,
  orderTransactions,
  positionOf,
  transactionInput,
  transactionPatch,
} from './share-transactions.ts'
import type { Transaction } from './share-transactions.ts'

const today = '2026-12-05'
const input = transactionInput({ today })
const paths = (r: { error?: { issues: { path: PropertyKey[] }[] } }) => r.error?.issues.map((i) => i.path.join('.'))

let n = 0
const e = (
  type: 'buy' | 'sell',
  shares: string,
  price: string,
  extra: Partial<Pick<Transaction, 'fee' | 'date' | 'time' | 'currency' | 'seq'>> = {},
) => ({ type, shares, price, fee: null, date: '2026-01-01', time: null, currency: 'USD' as const, seq: ++n, ...extra })

const base = { type: 'buy', date: '2026-12-05', shares: '10', price: '110.5' }

describe('transactionInput', () => {
  it('TC-U-1600: a valid buy parses', () => {
    const r = input.safeParse({ ...base, time: '09:30', fee: '1.25', note: '  dip  ' })
    expect(r.success && r.data).toEqual({
      type: 'buy', date: '2026-12-05', time: '09:30', shares: '10', price: '110.5', fee: '1.25', note: 'dip',
    })
  })

  it('TC-U-1601: field boundaries are refused', () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ shares: '0' }, 'shares'], [{ shares: '1.00001' }, 'shares'], [{ price: '-1' }, 'price'],
      [{ price: 110 }, 'price'], [{ date: '2026-12-06' }, 'date'], [{ date: '2026-02-30' }, 'date'],
      [{ time: '24:00' }, 'time'], [{ note: 'a'.repeat(501) }, 'note'], [{ extra: 1 }, 'extra'],
    ]
    for (const [patch, path] of cases) expect(paths(input.safeParse({ ...base, ...patch }))).toEqual([path])
    expect(input.safeParse({ ...base, shares: '0.0001', price: '0', note: 'a'.repeat(500) }).success).toBe(true)
  })

  it('TC-U-1602: empty optional text means none', () => {
    const r = input.safeParse({ ...base, note: '   ' })
    expect(r.success && r.data).toMatchObject({ note: null, fee: null, time: null })
  })

  it('TC-U-1601: patch accepts nulls to clear and rejects unknown keys', () => {
    const p = transactionPatch({ today })
    expect(p.safeParse({ fee: null, note: null, time: null }).success).toBe(true)
    expect(p.safeParse({}).success).toBe(true)
    expect(paths(p.safeParse({ shares: '0' }))).toEqual(['shares'])
    expect(paths(p.safeParse({ openingBalance: true }))).toEqual(['openingBalance'])
  })
})

describe('positionOf', () => {
  it('TC-U-1603: chronological order', () => {
    const B = { ...e('buy', '1', '1', { date: '2026-03-01', time: '10:00', seq: 3 }) }
    const A = { ...e('buy', '1', '1', { date: '2026-03-01', seq: 5 }) }
    const C = { ...e('buy', '1', '1', { date: '2026-02-01', seq: 9 }) }
    const D = { ...e('buy', '1', '1', { date: '2026-03-01', time: '10:00', seq: 1 }) }
    expect(orderTransactions([B, A, C, D])).toEqual([C, A, D, B])
  })

  it('TC-U-1604: weighted average with fees', () => {
    expect(positionOf([e('buy', '10', '100', { fee: '10', seq: 1 }), e('buy', '10', '120', { seq: 2 })])).toMatchObject({
      shares: '20', averageCost: '110.5000', costBasis: '2210.00', minBuyPrice: '100', maxBuyPrice: '120', count: 2, soldOut: false,
    })
  })

  it('TC-U-1605: a sell keeps the average', () => {
    const log = [e('buy', '10', '100', { seq: 1 }), e('buy', '20', '130', { seq: 2 }), e('sell', '15', '200', { fee: '5', seq: 3 })]
    expect(positionOf(log)).toMatchObject({ shares: '15', averageCost: '120.0000', costBasis: '1800.00' })
  })

  it('TC-U-1606: a non-terminating average stays exact until output', () => {
    const log = [
      e('buy', '3', '10', { seq: 1 }), e('buy', '3', '10', { fee: '1', seq: 2 }),
      e('sell', '1', '0', { seq: 3 }), e('sell', '1', '0', { seq: 4 }), e('buy', '1', '0', { seq: 5 }),
    ]
    expect(positionOf(log)).toMatchObject({ shares: '5', averageCost: '8.1333', costBasis: '40.67' })
  })

  it('TC-U-1607: selling out resets, history keeps min and max', () => {
    const first = [e('buy', '10', '50', { seq: 1 }), e('sell', '10', '60', { seq: 2 })]
    expect(positionOf(first)).toMatchObject({ shares: '0', averageCost: null, soldOut: true, minBuyPrice: '50' })
    expect(positionOf([...first, e('buy', '5', '80', { seq: 3 })])).toMatchObject({
      shares: '5', averageCost: '80.0000', minBuyPrice: '50', maxBuyPrice: '80',
    })
  })

  it('TC-U-1608: firstNegative names the date', () => {
    const log = [
      e('buy', '10', '1', { date: '2026-01-10', seq: 1 }),
      e('sell', '15', '1', { date: '2026-02-01', seq: 2 }),
      e('buy', '20', '1', { date: '2026-03-01', seq: 3 }),
    ]
    expect(firstNegative(log)).toBe('2026-02-01')
    const [a, b, c] = log as [(typeof log)[0], (typeof log)[0], (typeof log)[0]]
    expect(firstNegative([a, { ...b, date: '2026-03-02' }, c])).toBeNull()
  })

  it('TC-U-1609: an empty log', () => {
    expect(positionOf([])).toMatchObject({ shares: '0', count: 0, averageCost: null, minBuyPrice: null, soldOut: false })
    expect(logCurrency([])).toBeNull()
    expect(holdingOfPosition(positionOf([]))).toBeNull()
  })

  it('TC-U-1610: holdingOfPosition feeds the cache', () => {
    const p = positionOf([e('buy', '10', '100', { fee: '10', seq: 1 }), e('buy', '10', '120', { seq: 2 })])
    expect(holdingOfPosition(p)).toEqual({ shares: '20', averageCost: '110.5000', costCurrency: 'USD' })
    expect(holdingOfPosition(positionOf([e('buy', '1', '1'), e('sell', '1', '1')]))).toBeNull()
  })

  it('TC-U-1611: an opening buy reproduces the old holding exactly', () => {
    expect(positionOf([e('buy', '120.5', '33.1234')]).averageCost).toBe('33.1234')
  })

  it('never passes through a JavaScript number', () => {
    const src = readFileSync(new URL('./share-transactions.ts', import.meta.url), 'utf8')
    expect(src).not.toMatch(/Number\(|parseFloat|toFixed/)
  })

  it('property: matches a slow reference over 500 seeded random logs', () => {
    let seed = 1600
    const rnd = (k: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed % k
    }
    for (let run = 0; run < 500; run++) {
      const log: ReturnType<typeof e>[] = []
      let held = 0
      for (let i = 0, len = 1 + rnd(12); i < len; i++) {
        const sell = held > 0 && rnd(3) === 0
        const sh = sell ? 1 + rnd(held) : 1 + rnd(20)
        held += sell ? -sh : sh
        log.push(e(sell ? 'sell' : 'buy', String(sh), String(rnd(500)), { fee: rnd(2) ? String(rnd(9)) : null, seq: i }))
      }
      // reference: integer cents-free arithmetic on a common denominator, rebuilt per step
      let sh = 0n, num = 0n, den = 1n // basis = num/den
      for (const t of log) {
        const s = BigInt(t.shares)
        if (t.type === 'buy') {
          num = num + den * (s * BigInt(t.price) + BigInt(t.fee ?? '0'))
          sh += s
        } else {
          num = num * (sh - s)
          den = den * sh
          sh -= s
        }
        if (sh === 0n) { num = 0n; den = 1n }
      }
      const p = positionOf(log)
      expect(p.shares).toBe(sh.toString())
      const avg = sh > 0n ? (2n * num * 10000n + den * sh) / (2n * den * sh) : null
      const expected = avg === null ? null : `${avg / 10000n}.${(avg % 10000n).toString().padStart(4, '0')}`
      expect(p.averageCost).toBe(expected)
    }
  })

  it('computes a position over 1,000 entries quickly', () => {
    const log = Array.from({ length: 1000 }, (_, i) => e(i % 3 === 2 ? 'sell' : 'buy', '1', String(10 + (i % 7)), { seq: i }))
    const t0 = performance.now()
    positionOf(log)
    const ms = performance.now() - t0
    console.log(`positionOf(1000 entries): ${ms.toFixed(1)} ms`)
    expect(ms).toBeLessThan(50)
  })
})

describe('trade bodies without currency', () => {
  const portfolioId = '00000000-0000-4000-8000-000000000001'

  it('TC-U-2003: a trade body with currency is refused as an unknown key', () => {
    const buy = input.safeParse({ type: 'buy', date: '2026-12-01', shares: '1', price: '10', currency: 'USD' })
    expect(buy.error?.issues.map((i) => i.path.join('.'))).toEqual(['currency'])
    const patch = transactionPatch({ today }).safeParse({ currency: 'THB' })
    expect(patch.error?.issues.map((i) => i.path.join('.'))).toEqual(['currency'])
  })

  it('TC-U-2004: a trade body without currency parses and the output has no currency', () => {
    const r = input.safeParse({ type: 'buy', date: '2026-12-01', shares: '1', price: '10', portfolioId })
    expect(r.success).toBe(true)
    expect(r.success && 'currency' in r.data).toBe(false)
  })
})

describe('BackupV6', () => {
  const stamp = '2026-12-05T00:00:00.000Z'
  const id = '00000000-0000-4000-8000-000000000001'
  const tx = { id, stockId: id, type: 'buy', date: '2026-12-01', time: null, shares: '1', price: '1', fee: null, currency: 'USD', note: null, openingBalance: true, createdAt: stamp, updatedAt: stamp }
  const file = (transactions: unknown[]) => ({
    format: 'investhesis-backup', formatVersion: 6, exportedAt: stamp, chains: [], stocks: [], lists: [],
    settings: { concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null },
    theses: [], outsideCompanies: [], relations: [], watchPoints: [], transactions,
  })

  it('TC-U-1612: accepts transactions and rejects unknown keys', () => {
    expect(BackupV6.safeParse(file([tx])).success).toBe(true)
    expect(BackupV6.safeParse(file([{ ...tx, bogus: 1 }])).error?.issues[0]?.path).toEqual(['transactions', 0, 'bogus'])
  })
})
