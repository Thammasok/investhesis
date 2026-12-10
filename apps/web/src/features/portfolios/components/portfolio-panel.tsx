import type { HoldingRow } from '../portfolios-model'
import { PortfolioRingCard } from './portfolio-ring-card'

/**
 * The Weights card between the page header and the filter toolbar (portfolios v1.2 FR-001). The ring gets every holding of
 * the portfolio, whatever the filters say.
 */
export function PortfolioPanel({ rows }: { rows: readonly HoldingRow[] }) {
  return <PortfolioRingCard rows={rows} />
}
