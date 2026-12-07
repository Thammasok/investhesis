import type { PortfolioSummary } from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { listPortfolioSummaries, type PortfolioSummaryRow } from './portfolios.repository.ts'

export const toSummary = (r: PortfolioSummaryRow): PortfolioSummary => ({
  id: r.id,
  name: r.name,
  description: r.description,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
  heldStocks: r.heldStocks,
  transactions: r.transactions,
  costBasis: { USD: r.costUsd, THB: r.costThb },
})

/** The investor's portfolios in name order. Never writes: an investor with none gets an empty list. */
export async function listPortfolios(db: Db, userId: string): Promise<PortfolioSummary[]> {
  return (await listPortfolioSummaries(db, userId)).map(toSummary)
}
