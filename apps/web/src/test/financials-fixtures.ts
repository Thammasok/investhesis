import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { FREQUENCIES, mergeTree, readStatementJson, STATEMENTS, type StatementFile } from '@investhesis/domain'
import type { FinancialsRead, FrequencyBlock, StatementRead } from '@/features/financials/types'

const read = (name: string) => readFileSync(resolve(import.meta.dirname, '../../../../packages/domain/src/fixtures/financials', name), 'utf8')

const STAMP = '2026-12-11T01:24:32.289Z'

/** `GET /stocks/:id/financials` for a stock with nothing stored. */
export function emptyFinancials(): FinancialsRead {
  const block = (): FrequencyBlock => ({ periods: [], values: {}, provider: {} })
  const statement = (): StatementRead => ({ items: [], annual: block(), quarterly: block() })
  return { statements: { income: statement(), balance: statement(), cashflow: statement() } }
}

/** What the API would answer after importing these statement files (TTM first, then newest first; values in full units). */
export function financialsFromFiles(files: readonly StatementFile[], currency: 'USD' | 'THB' = 'USD'): FinancialsRead {
  const out = emptyFinancials()
  for (const file of files) {
    if (file.statement === null) continue
    const merged = mergeTree([], file.trees)
    if (!merged.ok) throw new Error('fixture tree does not merge')
    const target = out.statements[file.statement]
    target.items = merged.items.map(({ key, label, parent, kind }) => ({ key, label, parent, kind }))
    for (const frequency of FREQUENCIES) {
      const data = file.frequencies[frequency]
      if (!data) continue
      const periods = [...data.periods].sort((a, b) => (a.ttm === b.ttm ? (b.periodEnd ?? '').localeCompare(a.periodEnd ?? '') : a.ttm ? -1 : 1))
      const block = target[frequency]
      block.periods = periods.map((p) => ({
        id: `${file.statement}-${frequency}-${p.ttm ? 'ttm' : p.periodEnd}`,
        ttm: p.ttm,
        periodEnd: p.periodEnd,
        currency,
        fiscalLabel: null,
        sourceNote: file.provenance.source,
        retrievedAt: file.provenance.retrievedAt,
        createdAt: STAMP,
        updatedAt: STAMP,
      }))
      for (const item of merged.items) {
        const values = periods.map((p) => p.values[item.key] ?? null)
        if (values.some((v) => v !== null)) block.values[item.key] = values
      }
    }
  }
  return out
}

/** The owner's three ADBE example files as the API's financials read. */
export function adbeFinancials(): FinancialsRead {
  const files = ['ADBE_income_statement.json', 'ADBE_balance_sheet.json', 'ADBE_cash_flow.json'].map((name) => readStatementJson(read(name)))
  return financialsFromFiles(files)
}

export const FINANCIAL_STATEMENTS = STATEMENTS
