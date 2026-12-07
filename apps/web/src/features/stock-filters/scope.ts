import type { PortfolioSummary } from '@investhesis/domain'
import { i18n } from '@/i18n/i18n'
import type { ListSummary, Stock } from '@/features/stocks/types'

/** The scope value of a portfolio: `portfolio:<id>`. */
export const PORTFOLIO_SCOPE = 'portfolio:'

/** What the address's `scope` param asks for, after the fallback. `notes` has one entry per correction. */
export type ScopeRead = {
  /** `all`, `held`, `favorites`, `portfolio:<id>` or a list id. */
  scope: string
  list: ListSummary | null
  portfolio: PortfolioSummary | null
  notes: string[]
}

/** Reads `?scope=` (FR-012 of concentration, FR-007 of value chains). Absent is `all` without a note; present but wrong is `all` with one. */
export function readScope(params: URLSearchParams, lists: readonly ListSummary[], portfolios: readonly PortfolioSummary[] = []): ScopeRead {
  const notes: string[] = []
  let scope = 'all'
  let list: ListSummary | null = null
  let portfolio: PortfolioSummary | null = null
  const all = params.getAll('scope')
  if (all.length > 0) {
    const raw = all.length === 1 ? (all[0] as string) : null
    const foundList = raw === null ? undefined : lists.find((l) => l.id === raw)
    const foundPortfolio = raw?.startsWith(PORTFOLIO_SCOPE) ? portfolios.find((p) => p.id === raw.slice(PORTFOLIO_SCOPE.length)) : undefined
    if (raw === 'all' || raw === 'held' || raw === 'favorites') scope = raw
    else if (foundPortfolio) {
      scope = `${PORTFOLIO_SCOPE}${foundPortfolio.id}`
      portfolio = foundPortfolio
    } else if (foundList) {
      scope = foundList.id
      list = foundList
    } else notes.push(i18n.t('filters:notes.scopeGone'))
  }
  return { scope, list, portfolio, notes }
}

/**
 * The stocks of a scope. A portfolio scope keeps the stocks held there and replaces `holding` with that portfolio's
 * row, so every figure downstream reads the portfolio and never the total (portfolios ADR-004).
 */
export function stocksInScope(stocks: readonly Stock[], scope: string): Stock[] {
  if (scope === 'all') return [...stocks]
  if (scope === 'held') return stocks.filter((s) => s.holding !== null)
  if (scope === 'favorites') return stocks.filter((s) => s.favorite)
  if (scope.startsWith(PORTFOLIO_SCOPE)) {
    const id = scope.slice(PORTFOLIO_SCOPE.length)
    return stocks.flatMap((s) => {
      const row = s.portfolios.find((p) => p.portfolioId === id)
      return row ? [{ ...s, holding: { shares: row.shares, averageCost: row.averageCost, costCurrency: row.costCurrency } }] : []
    })
  }
  return stocks.filter((s) => s.listIds.includes(scope))
}

export function scopeName(view: Pick<ScopeRead, 'scope' | 'list'> & { portfolio?: PortfolioSummary | null }): string {
  return view.scope === 'all'
    ? i18n.t('filters:scope.nameAll')
    : view.scope === 'held'
      ? i18n.t('filters:scope.nameHeld')
      : view.scope === 'favorites'
        ? i18n.t('filters:scope.nameFavorites')
        : view.scope.startsWith(PORTFOLIO_SCOPE)
          ? i18n.t('filters:scope.namePortfolio', { name: view.portfolio?.name ?? '' })
          : i18n.t('filters:scope.nameList', { name: view.list?.name ?? '' })
}
