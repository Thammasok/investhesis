import { useRef } from 'react'
import { PortfolioDialog } from '@/features/portfolios/components/portfolio-dialog'
import type { PortfolioChoice } from '../types'

type Props = {
  portfolio: PortfolioChoice | null
  onOpenChange: (open: boolean) => void
  /** The Portfolio select of the form underneath: focus returns there, saved or not. */
  returnFocusTo: React.RefObject<HTMLElement | null>
}

/**
 * Set currency from a trade form (ADR-003): the Edit portfolio dialog on top of the form, submitting to the `/portfolios`
 * action. The form underneath stays mounted with its typed values; the re-read after the save brings the new currency.
 */
export function SetCurrencyDialog({ portfolio, onOpenChange, returnFocusTo }: Props) {
  const last = useRef(portfolio)
  if (portfolio) last.current = portfolio
  const shown = portfolio ?? last.current
  return (
    <PortfolioDialog
      key={shown?.id ?? 'none'}
      mode="edit"
      portfolio={shown ? { ...shown, description: shown.description ?? null } : undefined}
      open={portfolio !== null}
      onOpenChange={onOpenChange}
      returnFocusTo={returnFocusTo}
      onSaved={() => onOpenChange(false)}
      action="/portfolios?index"
      focus="currency"
    />
  )
}
