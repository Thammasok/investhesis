import {
  FREQUENCIES,
  LABEL_MAX,
  LINE_ITEM_KEY_PATTERN,
  STARTER_TREES,
  isIsoInstant,
  isRealDate,
  kindOfKey,
  scaleValue,
  type Frequency,
  type LineItemKind,
  type Scales,
  type Statement,
  type TreeItem,
} from './financials.ts'
import { foldText } from './fold-text.ts'

/** Readers for Yahoo's statement JSON and for CSV rows already parsed by the caller. Pure: no I/O. */

export type FileIssueCode =
  | 'invalid_json'
  | 'not_object'
  | 'unknown_statement'
  | 'missing_ticker'
  | 'bad_units'
  | 'bad_frequency'
  | 'bad_period_header'
  | 'duplicate_period'
  | 'bad_item'
  | 'missing_key'
  | 'bad_key'
  | 'missing_label'
  | 'duplicate_line_item'
  | 'bad_values'
  | 'bad_number'
  | 'bad_provenance'
  | 'no_data'
  | 'missing_columns'
  | 'unknown_field'
  | 'unlisted_period'

export interface FileIssue {
  code: FileIssueCode
  /** JSON path (`annual.items[3].values.2024-11-30`); empty for a CSV issue. */
  path: string
  /** CSV only: the 1-based row and the column header. */
  row?: number
  column?: string
}

export interface ReadItem extends TreeItem {
  kind: LineItemKind
}

export interface ReadPeriod {
  ttm: boolean
  /** YYYY-MM-DD; null for TTM. */
  periodEnd: string | null
  /** Item key -> canonical decimal in full units; absent values are left out. */
  values: Record<string, string>
}

export interface ReadFrequency {
  /** Depth-first order. */
  items: ReadItem[]
  /** In header order. */
  periods: ReadPeriod[]
}

export interface StatementFile {
  statement: Statement | null
  /** As written in the file; null for a CSV. */
  ticker: string | null
  provenance: { source: string | null; retrievedAt: string | null }
  /** One depth-first tree per frequency present, annual first: the input of `mergeTree`. */
  trees: ReadItem[][]
  frequencies: Partial<Record<Frequency, ReadFrequency>>
  warnings: FileIssue[]
  errors: FileIssue[]
}

const STATEMENT_NAMES: Record<string, Statement> = {
  'income statement': 'income',
  'balance sheet': 'balance',
  'cash flow': 'cashflow',
}
const UNIT_WORDS: Record<string, number> = { units: 1, ones: 1, thousands: 1_000, millions: 1_000_000, billions: 1_000_000_000 }

/** A number read from its source text, so no float ever holds a figure. */
class SourceNumber {
  readonly text: string
  constructor(text: string) {
    this.text = text
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof SourceNumber)

const emptyFile = (): StatementFile => ({
  statement: null,
  ticker: null,
  provenance: { source: null, retrievedAt: null },
  trees: [],
  frequencies: {},
  warnings: [],
  errors: [],
})

const unitScale = (text: unknown): number | null => {
  if (typeof text !== 'string') return null
  return UNIT_WORDS[(/^\s*([a-z]+)/i.exec(text)?.[1] ?? '').toLowerCase()] ?? null
}

export interface JsonReadOptions {
  /** The scale for a file with no `units` (1, 1000, 1000000). Default 1,000. */
  scale?: number
}

export function readStatementJson(text: string, options: JsonReadOptions = {}): StatementFile {
  const file = emptyFile()
  const error = (code: FileIssueCode, path: string) => file.errors.push({ code, path })
  const warn = (code: FileIssueCode, path: string) => file.warnings.push({ code, path })

  let root: unknown
  try {
    root = JSON.parse(text, (_key, value, context?: { source?: string }) =>
      typeof value === 'number' ? new SourceNumber(context?.source ?? String(value)) : value,
    )
  } catch {
    error('invalid_json', '')
    return file
  }
  if (!isRecord(root)) {
    error('not_object', '')
    return file
  }

  const known = new Set(['ticker', 'statement', 'source', 'retrievedAt', 'units', 'note', 'annual', 'quarterly'])
  for (const key of Object.keys(root)) if (!known.has(key)) warn('unknown_field', key)

  const statement = typeof root.statement === 'string' ? STATEMENT_NAMES[foldText(root.statement.trim())] : undefined
  if (statement) file.statement = statement
  else error('unknown_statement', 'statement')

  if (typeof root.ticker === 'string' && root.ticker.trim() !== '') file.ticker = root.ticker
  else error('missing_ticker', 'ticker')

  if (root.source !== undefined) {
    if (typeof root.source === 'string') file.provenance.source = root.source
    else error('bad_provenance', 'source')
  }
  if (root.retrievedAt !== undefined) {
    if (typeof root.retrievedAt === 'string' && isIsoInstant(root.retrievedAt)) file.provenance.retrievedAt = root.retrievedAt
    else error('bad_provenance', 'retrievedAt')
  }

  let scales: Scales = { default: options.scale ?? 1_000, shares: options.scale ?? 1_000 }
  if (root.units !== undefined) {
    if (isRecord(root.units)) {
      const money = unitScale(root.units.default)
      if (money === null) error('bad_units', 'units.default')
      const shares = root.units.shares === undefined ? money : unitScale(root.units.shares)
      if (shares === null && root.units.shares !== undefined) error('bad_units', 'units.shares')
      if (money !== null && shares !== null) scales = { default: money, shares }
    } else error('bad_units', 'units')
  }

  let any = false
  for (const frequency of FREQUENCIES) {
    const block = root[frequency]
    if (block === undefined || block === null) continue
    any = true
    const read = readBlock(block, frequency, scales, error, warn)
    if (read) {
      file.frequencies[frequency] = read
      file.trees.push(read.items)
    }
  }
  if (!any) error('no_data', '')
  return file
}

function readBlock(
  block: unknown,
  frequency: Frequency,
  scales: Scales,
  error: (code: FileIssueCode, path: string) => void,
  warn: (code: FileIssueCode, path: string) => void,
): ReadFrequency | null {
  if (!isRecord(block)) {
    error('bad_frequency', frequency)
    return null
  }
  for (const key of Object.keys(block)) if (key !== 'periods' && key !== 'items') warn('unknown_field', `${frequency}.${key}`)
  if (!Array.isArray(block.periods) || !Array.isArray(block.items)) {
    error('bad_frequency', frequency)
    return null
  }

  const periods: ReadPeriod[] = []
  const periodByHeader = new Map<string, ReadPeriod>()
  block.periods.forEach((header: unknown, i) => {
    const path = `${frequency}.periods[${i}]`
    if (header !== 'TTM' && !(typeof header === 'string' && isRealDate(header))) return error('bad_period_header', path)
    if (periodByHeader.has(header)) return error('duplicate_period', path)
    const period: ReadPeriod = { ttm: header === 'TTM', periodEnd: header === 'TTM' ? null : header, values: {} }
    periods.push(period)
    periodByHeader.set(header, period)
  })

  const listed: unknown[] = block.periods
  const items: ReadItem[] = []
  const seen = new Set<string>()
  const walk = (list: unknown[], parent: string | null, base: string) => {
    list.forEach((raw, i) => {
      const path = `${base}[${i}]`
      if (!isRecord(raw)) return error('bad_item', path)
      for (const field of Object.keys(raw)) {
        if (!['key', 'label', 'values', 'children'].includes(field)) warn('unknown_field', `${path}.${field}`)
      }
      const key = raw.key
      const label = raw.label
      let ok = true
      if (typeof key !== 'string' || key === '') {
        ok = false
        error('missing_key', `${path}.key`)
      } else if (!LINE_ITEM_KEY_PATTERN.test(key)) {
        ok = false
        error('bad_key', `${path}.key`)
      }
      if (typeof label !== 'string' || label.trim() === '' || [...label.trim()].length > LABEL_MAX) {
        ok = false
        error('missing_label', `${path}.label`)
      }
      if (ok) {
        const k = key as string
        if (seen.has(k)) error('duplicate_line_item', `${path}.key`)
        else {
          seen.add(k)
          items.push({ key: k, label: (label as string).trim(), parent, kind: kindOfKey(k) })
        }
        readValues(raw.values, k, path)
      }
      if (raw.children !== undefined) {
        if (Array.isArray(raw.children)) walk(raw.children, ok ? (key as string) : parent, `${path}.children`)
        else error('bad_item', `${path}.children`)
      }
    })
  }

  const readValues = (values: unknown, key: string, path: string) => {
    if (values === null || values === undefined) return
    if (!isRecord(values)) return error('bad_values', `${path}.values`)
    for (const [header, cell] of Object.entries(values)) {
      const cellPath = `${path}.values.${header}`
      const period = periodByHeader.get(header)
      if (!period) {
        if (!listed.includes(header)) warn('unlisted_period', cellPath)
        continue
      }
      if (cell === null) continue
      const source = cell instanceof SourceNumber ? cell.text : typeof cell === 'string' ? cell : null
      const scaled = source === null ? null : scaleValue(source, kindOfKey(key), scales)
      if (scaled === null) error('bad_number', cellPath)
      else period.values[key] = scaled
    }
  }

  walk(block.items, null, `${frequency}.items`)
  return { items, periods }
}

// ---------------------------------------------------------------------------------------------
// CSV

export interface CsvReadOptions {
  statement: Statement
  frequency: Frequency
  /** Multiplier for money and shares columns (1, 1000, 1000000). */
  scale: number
  /** Items the stock already has, tried before the starter tree when a row has no key. */
  known?: readonly TreeItem[]
}

const SLASH_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/

function periodOfHeader(header: string): ReadPeriod | null {
  const text = header.trim()
  if (/^ttm$/i.test(text)) return { ttm: true, periodEnd: null, values: {} }
  const slash = SLASH_DATE.exec(text)
  const iso = slash ? `${slash[3]}-${(slash[1] ?? '').padStart(2, '0')}-${(slash[2] ?? '').padStart(2, '0')}` : text
  return isRealDate(iso) ? { ttm: false, periodEnd: iso, values: {} } : null
}

/** "Cost of Revenue" -> "costOfRevenue"; null when no valid key results. */
export function keyFromLabel(label: string): string | null {
  const words = label.split(/[^A-Za-z0-9]+/).filter(Boolean)
  const key = words.map((w, i) => (i === 0 ? w.charAt(0).toLowerCase() : w.charAt(0).toUpperCase()) + w.slice(1)).join('')
  return LINE_ITEM_KEY_PATTERN.test(key) ? key : null
}

const ABSENT = new Set(['', '-', '--'])

/** A cell as plain decimal text, `''` when absent, null when it is not a number. */
function cellText(raw: string): string | null {
  const t = raw.trim()
  if (ABSENT.has(t)) return ''
  const negative = /^\(.*\)$/.test(t)
  const body = (negative ? t.slice(1, -1) : t).trim().replaceAll(',', '')
  if (!/^-?\d+(\.\d+)?$/.test(body)) return null
  return negative ? `-${body.replace(/^-/, '')}` : body
}

export function readStatementCsv(rows: readonly (readonly string[])[], options: CsvReadOptions): StatementFile {
  const file = emptyFile()
  file.statement = options.statement
  const error = (issue: FileIssue) => file.errors.push(issue)
  const header = rows[0]
  if (!header) {
    error({ code: 'no_data', path: '' })
    return file
  }
  const names = header.map((h, i) => (i === 0 ? h.replace(/^﻿/, '') : h).trim())
  const col = (name: string) => names.findIndex((n) => foldText(n) === name)
  const keyCol = col('key')
  const labelCol = col('label')
  const parentCol = col('parent')
  if (labelCol < 0 && keyCol < 0) error({ code: 'missing_columns', path: '', row: 1, column: 'label' })

  const taken = new Set([keyCol, labelCol, parentCol])
  const periods: { index: number; period: ReadPeriod }[] = []
  const heads = new Set<string>()
  names.forEach((name, index) => {
    if (taken.has(index) || name === '') return
    const period = periodOfHeader(name)
    const id = period ? (period.ttm ? 'TTM' : period.periodEnd) : null
    if (!period || id === null) return error({ code: 'bad_period_header', path: '', row: 1, column: name })
    if (heads.has(id)) return error({ code: 'duplicate_period', path: '', row: 1, column: name })
    heads.add(id)
    periods.push({ index, period })
  })
  if (file.errors.length > 0) return file

  const byLabel = new Map<string, TreeItem>()
  for (const item of STARTER_TREES[options.statement]) byLabel.set(foldText(item.label), { ...item, parent: null })
  for (const item of options.known ?? []) byLabel.set(foldText(item.label), item)

  const items: ReadItem[] = []
  const seen = new Set<string>()
  const keyOfLabel = new Map<string, string>()
  rows.slice(1).forEach((row, offset) => {
    const rowNumber = offset + 2
    if (row.every((c) => c.trim() === '')) return
    const cell = (i: number) => (i >= 0 ? (row[i] ?? '').trim() : '')
    let key = cell(keyCol)
    let label = cell(labelCol)
    let parent: string | null = cell(parentCol) || null
    const at = (code: FileIssueCode, column: string) => error({ code, path: '', row: rowNumber, column })

    if (key === '' && label === '') return at('missing_key', 'key')
    if (key === '') {
      const match = byLabel.get(foldText(label))
      const derived = match?.key ?? keyFromLabel(label)
      if (!derived) return at('bad_key', names[labelCol] ?? 'label')
      key = derived
      if (match && parent === null) parent = match.parent
    } else if (!LINE_ITEM_KEY_PATTERN.test(key)) return at('bad_key', names[keyCol] ?? 'key')
    if (label === '') return at('missing_label', names[labelCol] ?? 'label')
    if ([...label].length > LABEL_MAX) return at('missing_label', names[labelCol] ?? 'label')
    if (parent !== null && !seen.has(parent)) parent = keyOfLabel.get(foldText(parent)) ?? parent
    if (seen.has(key)) return at('duplicate_line_item', names[keyCol] ?? 'key')

    seen.add(key)
    keyOfLabel.set(foldText(label), key)
    items.push({ key, label, parent, kind: kindOfKey(key) })

    const scales: Scales = { default: options.scale, shares: options.scale }
    for (const { index, period } of periods) {
      const text = cellText(row[index] ?? '')
      if (text === null) {
        at('bad_number', names[index] ?? '')
        continue
      }
      if (text === '') continue
      const scaled = scaleValue(text, kindOfKey(key), scales)
      if (scaled === null) at('bad_number', names[index] ?? '')
      else period.values[key] = scaled
    }
  })

  file.frequencies[options.frequency] = { items, periods: periods.map((p) => p.period) }
  file.trees.push(items)
  return file
}
