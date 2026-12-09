import type { HoldingRow } from '../portfolios-model'
import type { PortfolioTrade } from '../portfolios-data'
import { PortfolioRingCard } from './portfolio-ring-card'
import { PortfolioTradesCard } from './portfolio-trades-card'

/**
 * The Weights and Trades cards between the page header and the filter toolbar (portfolios v1.2 FR-001): one column below
 * `lg`, two fifths and three fifths from there. The ring gets every holding of the portfolio, whatever the filters say.
 */
export function PortfolioPanel({ rows, trades, portfolio }: { rows: readonly HoldingRow[]; trades: Promise<PortfolioTrade[]>; portfolio: { id: string; name: string } }) {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-5">
      <PortfolioRingCard rows={rows} />
      <PortfolioTradesCard trades={trades} portfolio={portfolio} />
    </div>
  )
}
