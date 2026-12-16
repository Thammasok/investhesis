import { describe, expect, it } from 'vitest'
import { balancesOf, cashRow, tradeRow } from './cash-test-helpers'
import { signedMoney, tradeCashView, type PendingTrade } from './trade-cash'

const deposit = (amount: string, date: string) => cashRow({ kind: 'deposit', date, currency: 'USD', amount, usd: amount, balanceUsd: amount })
const buy = (shares: string, price: string, date: string): PendingTrade => ({ type: 'buy', date, time: null, shares, price, fee: null })

describe('trade cash view', () => {
  it('TC-U-3250 cash from the trade date counts a same-day deposit; the buy shows the shortfall', () => {
    const view = tradeCashView(balancesOf([deposit('310.2500', '2026-12-01')]), 'USD', { candidate: buy('5', '506', '2026-12-01'), date: '2026-12-01' })
    expect([view.available, view.after, view.problem?.missing]).toEqual(['310.2500', '-2219.7500', '2219.7500'])
  })

  it('TC-U-3234 after-balance zero is fine, one cent short is not', () => {
    const read = balancesOf([deposit('310.2500', '2026-12-01')])
    expect(tradeCashView(read, 'USD', { candidate: buy('1', '310.25', '2026-12-01'), date: '2026-12-01' })).toMatchObject({ after: '0.0000', problem: null })
    expect(tradeCashView(read, 'USD', { candidate: buy('1', '310.26', '2026-12-01'), date: '2026-12-01' })).toMatchObject({ after: '-0.0100', problem: { missing: '0.0100' } })
  })

  it('TC-U-3235 a backdated buy is judged against the later buy; the date moves the line', () => {
    const later = tradeRow({ kind: 'buy', date: '2026-12-10', usd: '-800.0000', balanceUsd: '200.0000' })
    const read = balancesOf([later, deposit('1000.0000', '2026-12-01')])
    const at5 = tradeCashView(read, 'USD', { candidate: buy('1', '300', '2026-12-05'), date: '2026-12-05' })
    expect([at5.available, at5.after, at5.problem?.date, at5.problem?.missing]).toEqual(['200.0000', '-100.0000', '2026-12-10', '100.0000'])
    expect(tradeCashView(read, 'USD', { candidate: buy('1', '300', '2026-11-30'), date: '2026-11-30' })).toMatchObject({ available: '0.0000', after: '-300.0000' })
    expect(tradeCashView(read, 'USD', { candidate: buy('1', '150', '2026-12-05'), date: '2026-12-05' })).toMatchObject({ after: '50.0000', problem: null })
  })

  it('TC-U-3237 an edit takes its own trade out first; a sell with a fee above its proceeds is a problem', () => {
    const own = tradeRow({ kind: 'buy', date: '2026-12-01', usd: '-300.0000', balanceUsd: '0.0000' })
    const read = balancesOf([own, deposit('300.0000', '2026-11-30')])
    expect(tradeCashView(read, 'USD', { candidate: buy('1', '300', '2026-12-01'), removing: own.id, date: '2026-12-01' })).toMatchObject({ available: '300.0000', after: '0.0000', problem: null })
    const sell: PendingTrade = { type: 'sell', date: '2026-12-01', time: null, shares: '1', price: '500', fee: '600' }
    expect(tradeCashView(balancesOf([]), 'USD', { candidate: sell, date: '2026-12-01' })).toMatchObject({ after: '-100.0000', problem: { missing: '100.0000' } })
  })

  it('signed figures use U+2212 and keep zero unsigned', () => {
    expect([signedMoney('-2219.7500', 'USD'), signedMoney('0.0000', 'THB'), signedMoney('12500.0000', 'THB')]).toEqual(['−$2,219.75', '฿0.00', '฿12,500.00'])
  })
})
