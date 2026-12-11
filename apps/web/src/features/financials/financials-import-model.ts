import { kindOfKey, readStatementJson } from '@investhesis/domain'
import { formatFigure } from './financials-model'
import type { FinancialCurrency, Frequency, Statement } from './types'

export const MAX_IMPORT_FILES = 3
/** The scales a CSV (and a JSON with no `units`) can be sent in: units, thousands, millions. */
export const IMPORT_SCALES = ['1', '1000', '1000000'] as const
export type ImportScale = (typeof IMPORT_SCALES)[number]
export const ISSUES_SHOWN = 50

export type ImportIssue = { code: string; path: string; row?: number; column?: string; detail?: string; file?: string }
export type ValueChange = { frequency: Frequency; period: string; key: string; label: string; from: string; to: string; fromSource: 'manual' | 'provider' }
export type ImportTotals = { periodsAdded: number; valuesAdded: number; valuesChanged: number; itemsAdded: number }
export type FileReport = {
  name: string
  statement: Statement | null
  frequencies: Frequency[]
  periodsAdded: number
  ttmReplaced: number
  valuesAdded: number
  valuesChanged: ValueChange[]
  valuesChangedCount: number
  valuesUnchanged: number
  itemsAdded: number
  warnings: ImportIssue[]
  errors: ImportIssue[]
}
export type ImportPreview = { files: FileReport[]; totals: ImportTotals; errors: ImportIssue[] }

export type CsvChoice = { statement: Statement; frequency: Frequency }
export type ImportOptions = { scale: ImportScale; currency: FinancialCurrency; csv: Record<number, CsvChoice> }

export const isCsv = (file: { name: string }) => file.name.toLowerCase().endsWith('.csv')

/** A starting guess for a CSV's statement from its name; the investor can change it. */
export function guessStatement(name: string): Statement {
  if (/balance/i.test(name)) return 'balance'
  if (/cash/i.test(name)) return 'cashflow'
  return 'income'
}

/** Adds picked files to the chosen ones, up to three; `refused` says that some were left out. */
export function addFiles(chosen: readonly File[], picked: readonly File[]): { files: File[]; refused: boolean } {
  const files = [...chosen, ...picked].slice(0, MAX_IMPORT_FILES)
  return { files, refused: chosen.length + picked.length > MAX_IMPORT_FILES }
}

/**
 * The body of both calls. The text fields come first (the API reads them before it streams the files), then
 * the `File` objects in the chosen order. A CSV's statement and frequency are named by its index among all files.
 */
export function importForm(files: readonly File[], options: ImportOptions): FormData {
  const form = new FormData()
  form.append('scale', options.scale)
  form.append('currency', options.currency)
  files.forEach((file, index) => {
    if (!isCsv(file)) return
    const csv = options.csv[index] ?? { statement: guessStatement(file.name), frequency: 'annual' as const }
    form.append(`csv.${index}.statement`, csv.statement)
    form.append(`csv.${index}.frequency`, csv.frequency)
  })
  for (const file of files) form.append('file', file)
  return form
}

/** The statement a Yahoo JSON file names ("Income Statement" and so on), read with the domain's own reader; null if none. */
export function statementOfJson(text: string): Statement | null {
  return readStatementJson(text).statement
}

export type ReviewError = { file: string | null; issue: ImportIssue }

/** Every error of a preview, per-file ones first in file order, then the cross-file ones. */
export function reviewErrors(preview: ImportPreview): ReviewError[] {
  return [...preview.files.flatMap((f) => f.errors.map((issue) => ({ file: f.name, issue }))), ...preview.errors.map((issue) => ({ file: issue.file ?? null, issue }))]
}

/** The code an issue is worded by: a known catalogue entry, else the generic one. */
export const KNOWN_ISSUES = [
  'invalid_json', 'not_object', 'unknown_statement', 'missing_ticker', 'bad_units', 'bad_frequency', 'bad_period_header', 'duplicate_period', 'bad_item',
  'missing_key', 'bad_key', 'missing_label', 'duplicate_line_item', 'bad_values', 'bad_number', 'bad_provenance', 'no_data', 'missing_columns',
  'unknown_field', 'unlisted_period', 'ticker_mismatch', 'duplicate_statement', 'too_many_values', 'tree_cycle', 'unknown_parent',
  'financial_period_limit', 'financial_item_limit',
] as const
/** Issues about the whole file or import, where a place would add nothing. */
const PLACELESS = new Set<string>(['ticker_mismatch', 'duplicate_statement', 'too_many_values', 'financial_period_limit', 'financial_item_limit', 'no_data'])

export const issueCode = (issue: ImportIssue): string => ((KNOWN_ISSUES as readonly string[]).includes(issue.code) ? issue.code : 'unknown')

export type IssuePlace = { kind: 'csv'; row: number; column: string } | { kind: 'path'; path: string } | { kind: 'key'; key: string } | null
const KEYED = new Set<string>(['tree_cycle', 'unknown_parent'])
export function issuePlace(issue: ImportIssue): IssuePlace {
  if (PLACELESS.has(issue.code)) return null
  if (issue.row !== undefined) return { kind: 'csv', row: issue.row, column: issue.column ?? '' }
  if (KEYED.has(issue.code)) return issue.path ? { kind: 'key', key: issue.path } : null
  return issue.path ? { kind: 'path', path: issue.path } : null
}

/** The stock ticker the file names, read from the API's English `detail` (the only place the API puts it). */
export const mismatchTicker = (issue: ImportIssue): string => /^The file is for (.+), this stock is /.exec(issue.detail ?? '')?.[1] ?? ''

export type ChangeGroup = { id: string; frequency: Frequency; period: string; changes: (ValueChange & { from: string; to: string })[] }

/** Changed values grouped per frequency and period, in the order the API sent them, figures as the table shows them. */
export function groupChanges(changes: readonly ValueChange[]): ChangeGroup[] {
  const groups = new Map<string, ChangeGroup>()
  for (const change of changes) {
    const id = `${change.frequency}|${change.period}`
    const group = groups.get(id) ?? { id, frequency: change.frequency, period: change.period, changes: [] }
    const kind = kindOfKey(change.key)
    group.changes.push({ ...change, from: formatFigure(change.from, kind), to: formatFigure(change.to, kind) })
    groups.set(id, group)
  }
  return [...groups.values()]
}

/** The first statement a preview imports, in file order: the view moves there afterwards. */
export const firstStatement = (preview: ImportPreview): Statement | null => preview.files.find((f) => f.statement !== null)?.statement ?? null
