import type { FinancialCurrency, LineItemKind, Statement } from '@investhesis/domain'

export type { FinancialCurrency, Frequency, LineItemKind as Kind, Statement } from '@investhesis/domain'

/** One line of a statement's tree, in depth-first order (design.md Shapes). */
export type FinancialItem = { key: string; label: string; parent: string | null; kind: LineItemKind }

export type FinancialPeriodHeader = {
  id: string
  ttm: boolean
  /** `YYYY-MM-DD`; null for TTM. */
  periodEnd: string | null
  currency: FinancialCurrency
  fiscalLabel: string | null
  sourceNote: string | null
  retrievedAt: string | null
  createdAt: string
  updatedAt: string
}

/** The columnar block of one frequency: one canonical decimal per period for each item key, null = absent. */
export type FrequencyBlock = {
  periods: FinancialPeriodHeader[]
  values: Record<string, (string | null)[]>
  /** Item key -> indexes of the periods whose value is from the provider. */
  provider: Record<string, number[]>
}

export type StatementRead = { items: FinancialItem[]; annual: FrequencyBlock; quarterly: FrequencyBlock }

/** What `GET /stocks/:id/financials` answers: all three statements and both frequencies. */
export type FinancialsRead = { statements: Record<Statement, StatementRead> }
