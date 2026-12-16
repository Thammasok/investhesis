import type { PortfolioSummary } from '@investhesis/domain'
import type { Stock } from '@/features/stocks/types'
import { makeStock } from '@/test/stock-fixtures'

/** Test data of the portfolio-overview plan (dataset OV-A): three portfolios, rate 35. */
export const portfolio = (id: string, name: string, o: Partial<PortfolioSummary> = {}): PortfolioSummary => ({
  id,
  name,
  description: null,
  currency: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  heldStocks: 0,
  transactions: 0,
  costBasis: { USD: null, THB: null },
  cash: { THB: '0.0000', USD: '0.0000' },
  ...o,
})
export const pos = (portfolioId: string, shares: string, averageCost: string, costCurrency: 'USD' | 'THB') => ({ portfolioId, shares, averageCost, costCurrency })

export const DIME = portfolio('dime', 'Dime', { currency: 'USD', heldStocks: 1, transactions: 4, costBasis: { USD: '5000.00', THB: null }, cash: { THB: '0.0000', USD: '100.0000' } })
export const MAIN = portfolio('main', 'Main', { currency: 'USD', heldStocks: 2, transactions: 3, costBasis: { USD: '2990.00', THB: null }, cash: { THB: '10000.0000', USD: '0.0000' } })
export const DIME_THB = portfolio('dthb', 'Dime THB', { currency: 'THB', heldStocks: 1, transactions: 1, costBasis: { USD: null, THB: '34500.00' }, cash: { THB: '5500.0000', USD: '0.0000' } })
export const OV_A: PortfolioSummary[] = [DIME, MAIN, DIME_THB]
export const ovAStocks = (): Stock[] => [
  makeStock({ id: 'aapl', ticker: 'AAPL', portfolios: [pos('main', '2.0000', '200.0000', 'USD')] }),
  makeStock({ id: 'adbe', ticker: 'ADBE', portfolios: [pos('dime', '10.0000', '500.0000', 'USD'), pos('main', '5.0000', '518.0000', 'USD')] }),
  makeStock({ id: 'ptt', ticker: 'PTT', market: 'TH', currency: 'THB', portfolios: [pos('dthb', '1000.0000', '34.5000', 'THB')] }),
  makeStock({ id: 'ko', ticker: 'KO', holding: { shares: null, averageCost: null, costCurrency: 'USD' } }),
]
