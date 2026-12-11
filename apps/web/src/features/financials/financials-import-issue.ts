import { loose, type AnyT } from '@/i18n/loose-t'
import { issueCode, issuePlace, mismatchTicker, type ImportIssue } from './financials-import-model'

/** One issue as a sentence: the rule, then where it is (a CSV row and column, or a JSON path). */
export function issueMessage(t: AnyT, issue: ImportIssue, stock: string): string {
  const lt = loose(t)
  const code = issueCode(issue)
  const text = lt(`import.issues.${code}`, { ticker: mismatchTicker(issue), stock })
  const place = issuePlace(issue)
  if (!place) return text
  const where = place.kind === 'csv' ? lt('import.place.csv', { row: place.row, column: place.column }) : place.kind === 'key' ? lt('import.place.key', { key: place.key }) : lt('import.place.path', { path: place.path })
  return `${text.replace(/\.$/, '')} (${where}).`
}
