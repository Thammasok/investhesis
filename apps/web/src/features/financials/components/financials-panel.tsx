import type { FinancialsRead } from '../types'
import { FinancialsSection } from './financials-section'

/** The Financials tab's content. The dialogs, fetchers and Undo of the period actions join it in T-007. */
export function FinancialsPanel({ financials }: { financials: Promise<FinancialsRead> }) {
  return <FinancialsSection financials={financials} />
}
