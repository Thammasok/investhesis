import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  CASH_KINDS,
  CashEntryInput,
  CashPatch,
  MAX_CASH_ENTRIES,
  availableFrom,
  cashLedger,
  conversionReceived,
  firstNegativeCash,
  tradeCash,
  type CashLike,
  type CashTrade,
} from './cash.ts'

const TODAY = '2026-12-13'
const STOCK = '00000000-0000-4000-8000-000000000001'

const parseInput = (value: unknown) => CashEntryInput({ today: TODAY }).safeParse(value)
const pathsOf = (r: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) => (r.error?.issues ?? []).map((i) => i.path.join('.'))

const deposit = { kind: 'deposit', date: '2026-12-01', currency: 'THB', amount: '50000' }

describe('CashEntryInput', () => {
  it('TC-U-3200: each kind parses with its own fields only', () => {
    // Arrange
    const withdrawal = { kind: 'withdrawal', date: '2026-12-01', currency: 'USD', amount: '10.5' }
    const conversion = { kind: 'conversion', date: '2026-12-01', from: 'THB', amount: '100000', rate: '35.2' }
    const dividend = { kind: 'dividend', date: '2026-12-01', stockId: STOCK, amount: '12.4' }
    const extras = [
      { ...deposit, rate: '35' },
      { ...conversion, currency: 'USD' },
      { ...dividend, currency: 'USD' },
    ]

    // Act
    const accepted = [deposit, withdrawal, conversion, dividend].map((v) => parseInput(v).success)
    const refused = extras.map((v) => pathsOf(parseInput(v)))

    // Assert
    expect(accepted).toEqual([true, true, true, true])
    expect(refused).toEqual([['rate'], ['currency'], ['currency']])
  })

  it('TC-U-3200: the input gives the optional time and note their stored shape', () => {
    // Arrange
    const full = { ...deposit, time: '09:30', note: '  salary\r\nmonth  ' }

    // Act
    const parsed = parseInput(full)
    const plain = parseInput(deposit)
    const cleared = parseInput({ ...deposit, time: null, note: '   ' })

    // Assert
    expect(parsed.data).toMatchObject({ time: '09:30', note: 'salary\nmonth' })
    expect(plain.data).toMatchObject({ time: null, note: null })
    expect(cleared.data).toMatchObject({ time: null, note: null })
  })

  it('TC-U-3200: a bad time, a long note, a NUL and a bad stock id each fail on their own field', () => {
    // Arrange
    const bad = [
      { ...deposit, time: '24:00' },
      { ...deposit, note: 'x'.repeat(501) },
      { ...deposit, note: 'a\u0000b' },
      { kind: 'dividend', date: '2026-12-01', stockId: 'not-a-uuid', amount: '1' },
      { ...deposit, currency: 'EUR' },
      { kind: 'conversion', date: '2026-12-01', from: 'EUR', amount: '1', rate: '35' },
    ]

    // Act
    const paths = bad.map((v) => pathsOf(parseInput(v)))

    // Assert
    expect(paths).toEqual([['time'], ['note'], ['note'], ['stockId'], ['currency'], ['from']])
    expect(CASH_KINDS).toEqual(['deposit', 'withdrawal', 'conversion', 'dividend', 'opening'])
    expect(MAX_CASH_ENTRIES).toBe(5000)
  })

  it('TC-U-3201: amount, rate and date boundaries', () => {
    // Arrange
    const conversion = { kind: 'conversion', date: '2026-12-01', from: 'THB', amount: '1', rate: '35' }
    const cases: [string, unknown][] = [
      ['amount 0', { ...deposit, amount: '0' }],
      ['amount -1', { ...deposit, amount: '-1' }],
      ['amount 0.0001', { ...deposit, amount: '0.0001' }],
      ['amount 1.00001', { ...deposit, amount: '1.00001' }],
      ['amount as a number', { ...deposit, amount: 1 }],
      ['rate 7 places', { ...conversion, rate: '35.1234567' }],
      ['date tomorrow', { ...deposit, date: '2026-12-14' }],
      ['date 30 February', { ...deposit, date: '2026-02-30' }],
      ['kind opening', { ...deposit, kind: 'opening' }],
    ]

    // Act
    const paths = cases.map(([, v]) => pathsOf(parseInput(v)).join(',') || 'ok')

    // Assert
    expect(paths).toEqual(['amount', 'amount', 'ok', 'amount', 'amount', 'rate', 'date', 'date', 'kind'])
  })

  it('TC-U-3201: today itself, the largest amount and rate, and a rate of 0 are decided at the edge', () => {
    // Arrange
    const conversion = { kind: 'conversion', date: TODAY, from: 'USD', amount: '99999999999999.9999', rate: '999999999999.999999' }

    // Act
    const edge = parseInput(conversion)
    const tooBig = parseInput({ ...deposit, amount: '100000000000000' })
    const zeroRate = parseInput({ ...conversion, rate: '0' })

    // Assert
    expect(edge.success).toBe(true)
    expect(pathsOf(tooBig)).toEqual(['amount'])
    expect(pathsOf(zeroRate)).toEqual(['rate'])
  })
})

describe('exact cash arithmetic', () => {
  it('TC-U-3202: conversion received is exact and half up at 4 places', () => {
    // Arrange
    const calls: ['THB' | 'USD', string, string][] = [
      ['THB', '100000', '35.2'],
      ['USD', '2840.9091', '35.2'],
      ['THB', '1', '3'],
    ]

    // Act
    const received = calls.map(([from, amount, rate]) => conversionReceived(from, amount, rate))

    // Assert
    expect(received).toEqual(['2840.9091', '100000.0003', '0.3333'])
  })

  it('TC-U-3203: a trade has a cash effect of its cost or proceeds, rounded half up to 4 places', () => {
    // Arrange
    const trade = (over: Partial<CashTrade>): CashTrade => ({ type: 'buy', date: '2026-12-01', time: null, shares: '3', price: '10.12345', fee: '1', currency: 'USD', seq: 1, ...over })

    // Act
    const effects = [trade({}), trade({ type: 'sell' }), trade({ type: 'sell', shares: '1', price: '0.5' }), trade({ fee: null })].map(tradeCash)

    // Assert
    expect(effects).toEqual(['-31.3704', '29.3704', '-0.5000', '-30.3704'])
  })

  it('TC-U-3202: cash.ts does no float arithmetic (static scan)', () => {
    // Arrange
    const source = readFileSync(new URL('./cash.ts', import.meta.url), 'utf8')
    const code = source
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1')
      .replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, "''")
    const forbidden = [/\bNumber\(/, /\bparseFloat\b/, /\bparseInt\b/, /\bMath\./, /\.toFixed\(/, /\d\.\d/, /(?<!\*)\*(?!\*)/]

    // Act
    const hits = forbidden.filter((re) => re.test(code)).map(String)

    // Assert
    expect(hits).toEqual([])
  })
})

const entry = (over: Partial<CashLike>): CashLike => ({ kind: 'deposit', date: '2026-12-01', time: null, currency: 'USD', amount: '100', rate: null, seq: 1, ...over })
const buy = (over: Partial<CashTrade>): CashTrade => ({ type: 'buy', date: '2026-12-01', time: null, shares: '1', price: '100', fee: null, currency: 'USD', seq: 1, ...over })

describe('cashLedger and the balance rule', () => {
  it('TC-U-3204: same-day order puts cash before trades (ADR-002)', () => {
    // Arrange
    const trades = [buy({ seq: 1 })]
    const entries = [entry({ seq: 9 })]

    // Act
    const ledger = cashLedger(entries, trades)

    // Assert
    expect(ledger.map((r) => r.kind)).toEqual(['deposit', 'buy'])
    expect(ledger.map((r) => r.balanceUsd)).toEqual(['100.0000', '0.0000'])
    expect(firstNegativeCash(ledger)).toBeNull()
  })

  it('TC-U-3205: time orders within a day, and a withdrawal before a same-day sell goes negative', () => {
    // Arrange
    const trades = [buy({ type: 'sell', date: '2026-12-05', time: '12:00', shares: '5', price: '100', seq: 2 })]
    const entries = [entry({ kind: 'withdrawal', date: '2026-12-05', amount: '500', seq: 3 })]

    // Act
    const ledger = cashLedger(entries, trades)

    // Assert
    expect(ledger.map((r) => r.kind)).toEqual(['withdrawal', 'sell'])
    expect(firstNegativeCash(ledger)).toEqual({ currency: 'USD', date: '2026-12-05', missing: '500.0000' })
  })

  it('TC-U-3205: a timed row sorts after an untimed one and by clock time, then by seq within a table', () => {
    // Arrange
    const entries = [
      entry({ seq: 5, time: '10:00' }),
      entry({ seq: 4, time: '09:00' }),
      entry({ seq: 3, time: null }),
      entry({ seq: 2, time: null }),
    ]

    // Act
    const order = cashLedger(entries, []).map((r) => (r.source === 'cash' ? r.item.seq : -1))

    // Assert
    expect(order).toEqual([2, 3, 4, 5])
  })

  it('TC-U-3206: a conversion moves both balances and missing reports the worst point', () => {
    // Arrange
    const entries = [
      entry({ kind: 'deposit', date: '2026-11-28', currency: 'THB', amount: '100000', seq: 1 }),
      entry({ kind: 'conversion', date: '2026-11-30', currency: 'THB', amount: '100000', rate: '35.2', seq: 2 }),
    ]
    const trades = [buy({ date: '2026-12-01', shares: '5', price: '600' })]

    // Act
    const ledger = cashLedger(entries, trades)

    // Assert
    expect(ledger[1]).toMatchObject({ kind: 'conversion', thb: '-100000.0000', usd: '2840.9091', balanceThb: '0.0000', balanceUsd: '2840.9091' })
    expect(firstNegativeCash(ledger)).toEqual({ currency: 'USD', date: '2026-12-01', missing: '159.0909' })
  })

  it('TC-U-3206: a conversion from USD to THB, a dividend, a withdrawal and an opening deposit all move the right balance', () => {
    // Arrange
    const entries = [
      entry({ kind: 'opening', date: '2026-11-01', amount: '1000', seq: 1 }),
      entry({ kind: 'conversion', date: '2026-11-02', currency: 'USD', amount: '100', rate: '35', seq: 2 }),
      entry({ kind: 'dividend', date: '2026-11-03', amount: '12.4', seq: 3 }),
      entry({ kind: 'withdrawal', date: '2026-11-04', amount: '200', seq: 4 }),
    ]

    // Act
    const last = cashLedger(entries, []).at(-1)

    // Assert
    expect(last).toMatchObject({ balanceThb: '3500.0000', balanceUsd: '712.4000' })
  })

  it('TC-U-3206: missing is the deepest shortfall from the first negative row on, so one deposit then fixes the ledger', () => {
    // Arrange
    const trades = [buy({ date: '2026-12-01', price: '50', seq: 1 }), buy({ date: '2026-12-02', price: '150', seq: 2 })]
    const entries = [entry({ kind: 'deposit', date: '2026-12-03', amount: '100', seq: 1 })]

    // Act
    const result = firstNegativeCash(cashLedger(entries, trades))

    // Assert
    expect(result).toEqual({ currency: 'USD', date: '2026-12-01', missing: '200.0000' })
  })

  it('TC-U-3206: an empty ledger and a funded one have nothing missing', () => {
    // Act
    const results = [firstNegativeCash([]), firstNegativeCash(cashLedger([entry({})], []))]

    // Assert
    expect(results).toEqual([null, null])
  })

  it('TC-U-3207: available cash is the lowest balance from the date on', () => {
    // Arrange
    const ledger = cashLedger([entry({ amount: '1000' })], [buy({ date: '2026-12-10', price: '800' })])

    // Act
    const results = [availableFrom(ledger, 'USD', '2026-12-05'), availableFrom(ledger, 'USD', '2026-12-11'), availableFrom(ledger, 'THB', '2026-12-05')]

    // Assert
    expect(results).toEqual(['200.0000', '200.0000', '0.0000'])
  })

  it('TC-U-3207: before the first row the balance is zero, and a negative low point is returned signed', () => {
    // Arrange
    const ledger = cashLedger([], [buy({ date: '2026-12-10', price: '80' })])

    // Act
    const results = [availableFrom(ledger, 'USD', '2026-12-01'), availableFrom(ledger, 'USD', '2026-12-10')]

    // Assert
    expect(results).toEqual(['-80.0000', '-80.0000'])
  })
})

describe('CashPatch', () => {
  const patch = (kind: (typeof CASH_KINDS)[number], value: unknown) => CashPatch({ today: TODAY, kind }).safeParse(value)

  it('TC-U-3208: patch per kind', () => {
    // Act
    const results = [
      pathsOf(patch('deposit', { time: null, note: null })),
      pathsOf(patch('opening', { amount: '10' })),
      pathsOf(patch('opening', { currency: 'USD' })),
      pathsOf(patch('deposit', { kind: 'withdrawal' })),
    ]

    // Assert
    expect(results).toEqual([[], [], ['currency'], ['kind']])
  })

  it('TC-U-3208: a patch keeps nulls that clear and normalises text', () => {
    // Act
    const cleared = patch('deposit', { time: null, note: null })
    const edited = patch('withdrawal', { time: '08:15', note: ' fee ', amount: '5', date: TODAY, currency: 'THB' })

    // Assert
    expect(cleared.data).toEqual({ time: null, note: null })
    expect(edited.data).toEqual({ time: '08:15', note: 'fee', amount: '5', date: TODAY, currency: 'THB' })
  })

  it('TC-U-3208: each kind accepts its own fields and refuses the others', () => {
    // Arrange
    const accepted = [
      patch('conversion', { from: 'USD', rate: '34.5', amount: '2', date: '2026-12-01', time: null, note: 'x' }),
      patch('dividend', { stockId: STOCK, amount: '3' }),
      patch('opening', { date: '2026-11-01', note: null }),
    ].map((r) => r.success)
    const refused = [
      pathsOf(patch('conversion', { currency: 'USD' })),
      pathsOf(patch('dividend', { currency: 'USD' })),
      pathsOf(patch('deposit', { rate: '35' })),
      pathsOf(patch('opening', { time: '10:00' })),
      pathsOf(patch('deposit', { amount: '0' })),
      pathsOf(patch('deposit', { date: '2026-12-14' })),
    ]

    // Assert
    expect(accepted).toEqual([true, true, true])
    expect(refused).toEqual([['currency'], ['currency'], ['rate'], ['time'], ['amount'], ['date']])
  })

  it('TC-U-3208: an empty patch is valid and changes nothing', () => {
    // Act
    const results = CASH_KINDS.map((kind) => patch(kind, {}).data)

    // Assert
    expect(results).toEqual([{}, {}, {}, {}, {}])
  })
})
