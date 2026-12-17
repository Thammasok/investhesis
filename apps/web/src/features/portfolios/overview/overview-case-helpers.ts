import type { PortfolioSummary } from '@investhesis/domain'
import { screen, within } from '@testing-library/react'
import type { Stock } from '@/features/stocks/types'
import { makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import { OV_A, ovAStocks, portfolio, pos } from './overview-fixtures'

export { OV_A, ovAStocks, portfolio, pos }

/** The /portfolios page's three reads, scripted (the rate `null` is "not saved"). */
export const ovApi = (portfolios: PortfolioSummary[] = OV_A, stocks: Stock[] = ovAStocks(), rate: string | null = '35') =>
  new StubApi({ 'GET /portfolios': { items: portfolios }, 'GET /stocks': { items: stocks }, 'GET /settings': { ...DEFAULT_SETTINGS, usdThbRate: rate }, 'GET /lists': { items: [] } })

export const section = async () => within(await screen.findByRole('region', { name: /^(Overview|ภาพรวม)$/ }))
export const holdingsTable = async () => screen.findByRole('table', { name: 'Combined holdings of all portfolios' })
export const rowsOf = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell').map((c) => c.textContent))
export const tickers = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell')[0]?.querySelector('a')?.textContent)

/** A THB-only portfolio whose cost is `invested` (two places) and cash `cash` (THB). */
export const thbPortfolio = (id: string, name: string, invested: string | null, cash = '0.0000', o: Partial<PortfolioSummary> = {}) =>
  portfolio(id, name, { currency: 'THB', costBasis: { USD: null, THB: invested }, cash: { THB: cash, USD: '0.0000' }, ...o })

/** A THB stock held as `[portfolioId, shares, averageCost]` rows. */
export const thbStock = (ticker: string, rows: [string, string, string][], o: Partial<Stock> = {}): Stock =>
  makeStock({ id: `s-${ticker}`, ticker, market: 'TH', currency: 'THB', name: `${ticker} name`, portfolios: rows.map(([p, s, a]) => pos(p, s, a, 'THB')), ...o })

export const usStock = (ticker: string, rows: [string, string, string][], o: Partial<Stock> = {}): Stock =>
  makeStock({ id: `s-${ticker}`, ticker, name: `${ticker} name`, portfolios: rows.map(([p, s, a]) => pos(p, s, a, 'USD')), ...o })

/** OV-F: n held stocks S001..Sn, each in `main` at 10 @ (100 + n), so costs are distinct and rise with the number. */
export const ovF = (n: number): Stock[] =>
  Array.from({ length: n }, (_, i) => {
    const k = i + 1
    const ticker = `S${String(k).padStart(3, '0')}`
    return thbStock(ticker, [['p1', '10.0000', `${100 + k}.0000`]], { name: `Name ${String(k).padStart(3, '0')}` })
  })
export const ovFPortfolio = (n: number) => thbPortfolio('p1', 'Main', ovF(n).reduce((s, _, i) => s + 10 * (101 + i), 0).toFixed(2), '0.0000', { heldStocks: n })

/** OV-E: portfolios with THB cash totals `values` (P1..Pn). */
export const ovE = (values: number[]): PortfolioSummary[] => values.map((v, i) => thbPortfolio(`e${i + 1}`, `P${i + 1}`, null, `${v}.0000`))

/** A tiny seeded generator (a fixed seed gives the same datasets on every run). */
export function seeded(seed: number) {
  let s = seed >>> 0
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 2 ** 32
  }
  return { pick: <T,>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)] as T, int: (n: number) => Math.floor(next() * n) }
}

/** OV-BIG: 50 portfolios (alternating USD and THB, cash 1,000 in their currency), 500 stocks (250 US, 250 TH), 1,000 positions: each stock in two portfolios of its own currency, 10 shares @ (10 + i mod 97). */
export function ovBig(): { portfolios: PortfolioSummary[]; stocks: Stock[] } {
  const cost = new Map<string, number>()
  const stocks = Array.from({ length: 500 }, (_, i) => {
    const avg = 10 + (i % 97)
    const mine = i < 250 ? 0 : 1
    const rows = [(2 * i + mine) % 50, (2 * i + 18 + mine) % 50].map((p) => [`b${p}`, '10.0000', `${avg}.0000`] as [string, string, string])
    for (const [p] of rows) cost.set(p, (cost.get(p) ?? 0) + 10 * avg)
    return i < 250 ? usStock(`U${String(i).padStart(3, '0')}`, rows) : thbStock(`T${String(i).padStart(3, '0')}`, rows)
  })
  const portfolios = Array.from({ length: 50 }, (_, i) => {
    const c = (cost.get(`b${i}`) ?? 0).toFixed(2)
    return i % 2 === 0
      ? portfolio(`b${i}`, `B${i}`, { currency: 'USD', heldStocks: 20, transactions: 20, costBasis: { USD: c, THB: null }, cash: { THB: '0.0000', USD: '1000.0000' } })
      : portfolio(`b${i}`, `B${i}`, { currency: 'THB', heldStocks: 20, transactions: 20, costBasis: { USD: null, THB: c }, cash: { THB: '1000.0000', USD: '0.0000' } })
  })
  return { portfolios, stocks }
}
