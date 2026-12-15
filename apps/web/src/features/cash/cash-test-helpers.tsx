import type { PortfolioSummary } from '@investhesis/domain'
import { renderApp } from '@/test/render-app'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import type { CashLogRow, CashRead, CashRow, StockRef, TradeRow } from './cash-types'

export const PID = '00000000-0000-4000-8000-0000000000a1'
const STAMP = '2026-01-01T00:00:00.000Z'

export const ADBE: StockRef = { id: '00000000-0000-4000-8000-0000000000b1', ticker: 'ADBE', name: 'Adobe Inc.', market: 'US' }

export const portfolio = (extra: Partial<PortfolioSummary> = {}): PortfolioSummary => ({
  id: PID,
  name: 'Dime',
  description: null,
  currency: 'USD',
  createdAt: STAMP,
  updatedAt: STAMP,
  heldStocks: 0,
  transactions: 0,
  costBasis: { USD: null, THB: null },
  cash: { THB: '0.0000', USD: '0.0000' },
  ...extra,
})

let n = 0
const id = () => `00000000-0000-4000-8000-${String(++n + 100).padStart(12, '0')}`

type Money = { thb?: string | null; usd?: string | null; balanceThb?: string; balanceUsd?: string }

export const cashRow = (over: Partial<CashRow> & Money = {}): CashRow => ({
  source: 'cash',
  id: id(),
  kind: 'deposit',
  date: '2026-11-28',
  time: null,
  currency: 'THB',
  amount: '100.0000',
  rate: null,
  amountReceived: null,
  stock: null,
  note: null,
  seq: n,
  createdAt: STAMP,
  updatedAt: STAMP,
  thb: null,
  usd: null,
  balanceThb: '0.0000',
  balanceUsd: '0.0000',
  ...over,
})

export const tradeRow = (over: Partial<TradeRow> & Money = {}): TradeRow => ({
  source: 'trade',
  id: id(),
  kind: 'buy',
  date: '2026-12-01',
  time: null,
  stock: ADBE,
  thb: null,
  usd: null,
  balanceThb: '0.0000',
  balanceUsd: '0.0000',
  ...over,
})

/** A deposit of THB 112,500 (28 Nov), a conversion of THB 100,000 at 35.2 (30 Nov) and a buy of USD 2,530 (1 Dec), newest first. */
export function threeRows(): CashRead {
  const deposit = cashRow({ kind: 'deposit', date: '2026-11-28', currency: 'THB', amount: '112500.0000', note: 'Salary', thb: '112500.0000', balanceThb: '112500.0000', balanceUsd: '0.0000' })
  const convert = cashRow({ kind: 'conversion', date: '2026-11-30', currency: 'THB', amount: '100000.0000', rate: '35.200000', amountReceived: '2840.9091', thb: '-100000.0000', usd: '2840.9091', balanceThb: '12500.0000', balanceUsd: '2840.9091' })
  const buy = tradeRow({ kind: 'buy', date: '2026-12-01', usd: '-2530.0000', balanceThb: '12500.0000', balanceUsd: '310.9091' })
  return { balances: { THB: '12500.0000', USD: '310.9091' }, entries: [buy, convert, deposit] }
}

export const emptyCash = (): CashRead => ({ balances: { THB: '0.0000', USD: '0.0000' }, entries: [] })

export const balancesOf = (entries: CashLogRow[]): CashRead => {
  const last = entries[0]
  return { balances: { THB: last?.balanceThb ?? '0.0000', USD: last?.balanceUsd ?? '0.0000' }, entries }
}

/** A stub with one portfolio and the given cash log (or a function that answers it). */
export function cashApi(read: CashRead | (() => CashRead | Promise<CashRead>), extra: Record<string, unknown> = {}, summary: PortfolioSummary = portfolio()) {
  return new StubApi({
    'GET /portfolios': { items: [summary] },
    'GET /settings': { ...DEFAULT_SETTINGS, usdThbRate: null },
    'GET /stocks': { items: [] },
    'GET /lists': { items: [] },
    [`GET /portfolios/${summary.id}/cash`]: typeof read === 'function' ? read : () => read,
    ...extra,
  })
}

export const openCash = (api: StubApi, query = '') => renderApp(`/portfolios/${PID}?tab=cash${query}`, api)
