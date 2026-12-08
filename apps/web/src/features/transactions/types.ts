import type { PortfolioSummary, SharePosition, Transaction } from '@investhesis/domain'

/** `GET /stocks/:id/transactions`: the log newest first as the API orders it, and the position the domain worked out from it. */
export type TransactionLog = {
  position: SharePosition
  /** Held with no amount recorded (only while the log is empty). */
  heldUnknown: boolean
  transactions: Transaction[]
  /** One per portfolio with an entry (sold-out included), in portfolio name order. */
  positions?: { portfolioId: string; position: SharePosition }[]
}

/** What the pickers need of a portfolio. */
export type PortfolioChoice = Pick<PortfolioSummary, 'id' | 'name' | 'currency' | 'transactions'> & { description?: string | null }

/**
 * The portfolio a new trade starts in: the newest trade's, else the first one. `''` is "Main (new)", the portfolio the API
 * creates with the first trade when the investor has none (no `portfolioId` is sent then).
 */
export function defaultPortfolioId(entries: readonly Pick<Transaction, 'portfolioId'>[], portfolios: readonly PortfolioChoice[]): string {
  const newest = entries[0]?.portfolioId
  if (newest && portfolios.some((p) => p.id === newest)) return newest
  return portfolios[0]?.id ?? ''
}
