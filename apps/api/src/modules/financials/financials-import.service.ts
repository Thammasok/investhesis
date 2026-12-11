import { parse } from 'csv-parse/sync'
import {
  FINANCIAL_CURRENCIES,
  FREQUENCIES,
  LIMITS,
  STARTER_TREES,
  STATEMENTS,
  canonicalValue,
  fileTickerMatches,
  kindOfKey,
  mergeTree,
  readStatementCsv,
  readStatementJson,
  type FileIssue,
  type FinancialCurrency,
  type Frequency,
  type MergedTreeItem,
  type Statement,
  type StatementFile,
  type StoredTreeItem,
} from '@investhesis/domain'
import type { Db, DbOrTx } from '../../db/client.ts'
import { AppError, type FieldError } from '../../lib/app-error.ts'
import { uuidv7 } from '../../lib/ids.ts'
import { lockFinancials } from './financials-lock.ts'
import { financialsRepo, type FinancialsRepo } from './financials.service.ts'
import type * as repo from './financials.repository.ts'

type Clock = () => Date

export interface Upload {
  name: string
  bytes: Buffer
}

export interface ImportIssue {
  code: string
  path: string
  row?: number
  column?: string
  detail?: string
  file?: string
}

export interface ValueChange {
  frequency: Frequency
  period: string
  key: string
  label: string
  from: string
  to: string
  fromSource: 'manual' | 'provider'
}

export interface FileReport {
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

export interface Totals {
  periodsAdded: number
  valuesAdded: number
  valuesChanged: number
  itemsAdded: number
}

export interface Preview {
  files: FileReport[]
  totals: Totals
  errors: ImportIssue[]
}

const CHANGES_SHOWN = 200
const SCALES = [1, 1000, 1000000]

const invalid = (errors: FieldError[]) => new AppError({ status: 400, code: 'validation_failed', errors })
const unreadable = (name: string, detail: string) => new AppError({ status: 422, code: 'file_unreadable', detail: `${name}: ${detail}` })
const emptyFile = (name: string) => new AppError({ status: 422, code: 'file_empty', detail: `${name}: the file is empty` })

// ---------------------------------------------------------------------------------------------
// Fields and files

interface Options {
  scale: number
  currency: FinancialCurrency | undefined
  csv: (index: number) => { statement: Statement; frequency: Frequency } | FieldError[]
}

function readOptions(fields: Record<string, string>): Options {
  const errors: FieldError[] = []
  let scale = 1000
  if (fields['scale'] !== undefined) {
    const n = Number(fields['scale'])
    if (SCALES.includes(n) && /^\d+$/.test(fields['scale'])) scale = n
    else errors.push({ path: 'scale', message: 'must be one of: 1, 1000, 1000000' })
  }
  let currency: FinancialCurrency | undefined
  if (fields['currency'] !== undefined) {
    const found = FINANCIAL_CURRENCIES.find((c) => c === fields['currency'])
    if (found) currency = found
    else errors.push({ path: 'currency', message: `must be one of: ${FINANCIAL_CURRENCIES.join(', ')}` })
  }
  if (errors.length > 0) throw invalid(errors)

  return {
    scale,
    currency,
    csv: (index) => {
      const name = (field: string) => fields[`csv.${index}.${field}`] ?? fields[field]
      const statement = STATEMENTS.find((s) => s === name('statement'))
      const frequency = FREQUENCIES.find((f) => f === name('frequency'))
      const problems: FieldError[] = []
      if (!statement) problems.push({ path: `csv.${index}.statement`, message: `must be one of: ${STATEMENTS.join(', ')}` })
      if (!frequency) problems.push({ path: `csv.${index}.frequency`, message: `must be one of: ${FREQUENCIES.join(', ')}` })
      return statement && frequency ? { statement, frequency } : problems
    },
  }
}

const decode = (name: string, bytes: Buffer): string => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw unreadable(name, 'the file must be UTF-8')
  }
}

function parseUpload(upload: Upload, index: number, options: Options, known: readonly StoredTreeItem[][]): StatementFile {
  const { name, bytes } = upload
  if (bytes.length === 0) throw emptyFile(name)
  const text = decode(name, bytes)
  if (text.trim() === '') throw emptyFile(name)
  const lower = name.toLowerCase()

  if (lower.endsWith('.json')) {
    const file = readStatementJson(text, { scale: options.scale })
    if (file.errors.some((e) => e.code === 'invalid_json')) throw unreadable(name, 'the file is not valid JSON')
    return file
  }
  if (lower.endsWith('.csv')) {
    const chosen = options.csv(index)
    if (Array.isArray(chosen)) throw invalid(chosen)
    let rows: string[][]
    try {
      rows = parse(text, { relax_column_count: true }) as string[][]
    } catch {
      throw unreadable(name, 'the file is not valid CSV')
    }
    if (rows.length === 0) throw emptyFile(name)
    const statements = STATEMENTS as readonly string[]
    return readStatementCsv(rows, { ...chosen, scale: options.scale, known: known[statements.indexOf(chosen.statement)] ?? [] })
  }
  throw unreadable(name, 'only .json and .csv files are accepted')
}

const issueOf = (i: FileIssue): ImportIssue => ({
  code: i.code,
  path: i.path,
  ...(i.row !== undefined && { row: i.row }),
  ...(i.column !== undefined && { column: i.column }),
})

// ---------------------------------------------------------------------------------------------
// Planning

interface PeriodPlan {
  frequency: Frequency
  ttm: boolean
  periodEnd: string | null
  existing: repo.PeriodRow | undefined
  /** Values to write as manual: added, changed, or equal with another source. */
  writes: Record<string, string>
  /** A replaced TTM: stored keys the file does not have. */
  removals: string[]
  currency: FinancialCurrency
  sourceNote: string | null
  retrievedAt: Date | null
}

interface FilePlan {
  statement: Statement
  tree: MergedTreeItem[]
  stored: repo.ItemRow[]
  periods: PeriodPlan[]
}

interface Plan {
  preview: Preview
  files: FilePlan[]
  /** Only set when the preview has no errors. */
  limit: AppError | undefined
}

const periodLimit = (limit: number) =>
  new AppError({ status: 409, code: 'financial_period_limit', detail: 'This statement has reached its limit of periods.', extensions: { limit } })
const itemLimit = () =>
  new AppError({ status: 409, code: 'financial_item_limit', detail: 'This statement has reached its limit of line items.', extensions: { limit: LIMITS.items } })

const periodHeader = (p: { ttm: boolean; periodEnd: string | null }) => (p.ttm ? 'TTM' : (p.periodEnd as string))
const sourceNoteOf = (text: string | null) => (text !== null && text.length >= 1 && [...text].length <= 500 && !text.includes('\u0000') ? text : null)

async function buildPlan(tx: DbOrTx, r: FinancialsRepo, userId: string, stockId: string, uploads: Upload[], fields: Record<string, string>): Promise<Plan> {
  const stock = await r.findStockHead(tx, userId, stockId)
  if (!stock) throw new AppError({ status: 404, code: 'not_found' })
  const options = readOptions(fields)
  const currency = options.currency ?? stock.currency

  const [storedItems, storedPeriods, storedValues] = await Promise.all([r.listItems(tx, userId, stockId), r.listPeriods(tx, userId, stockId), r.listValues(tx, userId, stockId)])
  const itemsOf = (statement: Statement) => storedItems.filter((i) => i.statement === statement)
  const known = STATEMENTS.map((s) => itemsOf(s).map((i) => ({ key: i.key, label: i.label, parent: i.parentKey })))
  const keyOfItem = new Map(storedItems.map((i) => [i.id, i.key]))
  const valuesOfPeriod = new Map<string, Map<string, repo.ValueRow>>()
  for (const v of storedValues) {
    const key = keyOfItem.get(v.lineItemId)
    if (key === undefined) continue
    const m = valuesOfPeriod.get(v.periodId) ?? new Map<string, repo.ValueRow>()
    m.set(key, v)
    valuesOfPeriod.set(v.periodId, m)
  }

  const reports: FileReport[] = []
  const plans: FilePlan[] = []
  const topErrors: ImportIssue[] = []
  const seenStatements = new Set<Statement>()
  let incomingValues = 0
  let limit: AppError | undefined

  uploads.forEach((upload, index) => {
    const file = parseUpload(upload, index, options, known)
    const report: FileReport = {
      name: upload.name,
      statement: file.statement,
      frequencies: FREQUENCIES.filter((f) => file.frequencies[f]),
      periodsAdded: 0,
      ttmReplaced: 0,
      valuesAdded: 0,
      valuesChanged: [],
      valuesChangedCount: 0,
      valuesUnchanged: 0,
      itemsAdded: 0,
      warnings: file.warnings.map(issueOf),
      errors: file.errors.map(issueOf),
    }
    reports.push(report)

    if (file.ticker !== null && !fileTickerMatches(file.ticker, stock.ticker)) {
      report.errors.push({ code: 'ticker_mismatch', path: 'ticker', detail: `The file is for ${file.ticker}, this stock is ${stock.ticker}` })
    }
    if (file.statement !== null) {
      if (seenStatements.has(file.statement)) {
        topErrors.push({ code: 'duplicate_statement', path: '', file: upload.name, detail: `More than one file holds the ${file.statement} statement` })
      }
      seenStatements.add(file.statement)
    }
    for (const frequency of FREQUENCIES) {
      for (const p of file.frequencies[frequency]?.periods ?? []) incomingValues += Object.keys(p.values).length
    }
    if (report.errors.length > 0 || file.statement === null) return

    const statement = file.statement
    const stored = itemsOf(statement)
    const merged = mergeTree(
      stored.map((i) => ({ id: i.id, key: i.key, label: i.label, parent: i.parentKey, kind: i.kind })),
      file.trees,
    )
    if (!merged.ok) {
      report.errors.push({ code: merged.error.code, path: merged.error.key })
      return
    }
    report.itemsAdded = merged.added.length
    if (merged.items.length > LIMITS.items) limit ??= itemLimit()
    const labelOf = new Map(merged.items.map((i) => [i.key, i.label]))

    const plan: FilePlan = { statement, tree: merged.items, stored, periods: [] }
    const retrievedAt = file.provenance.retrievedAt === null ? null : new Date(file.provenance.retrievedAt)
    const sourceNote = sourceNoteOf(file.provenance.source)

    for (const frequency of FREQUENCIES) {
      const block = file.frequencies[frequency]
      if (!block) continue
      const mine = storedPeriods.filter((p) => p.statement === statement && p.frequency === frequency)
      let added = 0
      for (const period of block.periods) {
        const existing = mine.find((p) => (period.ttm ? p.isTtm : !p.isTtm && p.periodEnd === period.periodEnd))
        const have = (existing && valuesOfPeriod.get(existing.id)) || new Map<string, repo.ValueRow>()
        const writes: Record<string, string> = {}
        for (const [key, raw] of Object.entries(period.values)) {
          const value = canonicalValue(raw)
          const current = have.get(key)
          if (!current) {
            report.valuesAdded++
            writes[key] = value
          } else if (canonicalValue(current.value) !== value) {
            report.valuesChangedCount++
            if (report.valuesChanged.length < CHANGES_SHOWN) {
              report.valuesChanged.push({ frequency, period: periodHeader(period), key, label: labelOf.get(key) ?? key, from: canonicalValue(current.value), to: value, fromSource: current.source })
            }
            writes[key] = value
          } else {
            report.valuesUnchanged++
            if (current.source !== 'manual') writes[key] = value
          }
        }
        const removals = period.ttm && existing ? [...have.keys()].filter((k) => !(k in period.values)) : []
        if (!existing) {
          report.periodsAdded++
          if (!period.ttm) added++
        } else if (period.ttm) report.ttmReplaced++
        plan.periods.push({ frequency, ttm: period.ttm, periodEnd: period.periodEnd, existing, writes, removals, currency, sourceNote, retrievedAt })
      }
      const cap = LIMITS[frequency]
      if (mine.filter((p) => !p.isTtm).length + added > cap) limit ??= periodLimit(cap)
    }
    plans.push(plan)
  })

  if (incomingValues > LIMITS.importValues) {
    topErrors.push({ code: 'too_many_values', path: '', detail: `The files hold ${incomingValues} values; the limit is ${LIMITS.importValues} per import` })
  }

  const totals = reports.reduce<Totals>(
    (t, f) => ({
      periodsAdded: t.periodsAdded + f.periodsAdded,
      valuesAdded: t.valuesAdded + f.valuesAdded,
      valuesChanged: t.valuesChanged + f.valuesChangedCount,
      itemsAdded: t.itemsAdded + f.itemsAdded,
    }),
    { periodsAdded: 0, valuesAdded: 0, valuesChanged: 0, itemsAdded: 0 },
  )
  const errors = limit && reports.every((f) => f.errors.length === 0) && topErrors.length === 0 ? [{ code: limit.code, path: '', detail: limit.detail }] : topErrors
  return { preview: { files: reports, totals, errors }, files: plans, limit }
}

export async function preview(db: Db, userId: string, stockId: string, uploads: Upload[], fields: Record<string, string>, r: FinancialsRepo = financialsRepo): Promise<Preview> {
  return (await buildPlan(db, r, userId, stockId, uploads, fields)).preview
}

// ---------------------------------------------------------------------------------------------
// Confirm

export async function confirm(db: Db, now: Clock, userId: string, stockId: string, uploads: Upload[], fields: Record<string, string>, r: FinancialsRepo = financialsRepo): Promise<Totals> {
  return db.transaction(async (tx) => {
    await lockFinancials(tx, stockId)
    const plan = await buildPlan(tx, r, userId, stockId, uploads, fields)
    const { preview: pv } = plan
    const problems = pv.files.some((f) => f.errors.length > 0) || pv.errors.some((e) => e.code !== 'financial_period_limit' && e.code !== 'financial_item_limit')
    if (problems) {
      const errors: FieldError[] = [
        ...pv.files.flatMap((f) => f.errors.map((e) => ({ path: [f.name, e.path].filter(Boolean).join(': '), message: e.detail ?? e.code }))),
        ...pv.errors.map((e) => ({ path: e.file ?? '', message: e.detail ?? e.code })),
      ]
      throw new AppError({ status: 422, code: 'import_has_errors', detail: 'The files have problems; nothing was imported.', errors })
    }
    if (plan.limit) throw plan.limit

    const at = now()
    for (const file of plan.files) {
      const ids = new Map(file.stored.map((i) => [i.key, i.id]))
      const storedByKey = new Map(file.stored.map((i) => [i.key, i]))
      const fresh = file.tree.filter((i) => i.isNew)
      const inserted = await r.insertItems(
        tx,
        userId,
        stockId,
        fresh.map((i) => ({ statement: file.statement, key: i.key, label: i.label, parentKey: i.parent, position: i.position, kind: i.kind ?? kindOfKey(i.key) })),
      )
      for (const row of inserted) ids.set(row.key, row.id)
      for (const item of file.tree) {
        const was = storedByKey.get(item.key)
        if (was && (was.label !== item.label || was.parentKey !== item.parent || was.position !== item.position)) {
          await r.updateItem(tx, userId, was.id, { label: item.label, parentKey: item.parent, position: item.position })
        }
      }

      for (const p of file.periods) {
        const keys = Object.keys(p.writes)
        let periodId: string
        if (p.existing) {
          periodId = p.existing.id
          if (keys.length > 0 || p.removals.length > 0) {
            await r.updatePeriod(tx, userId, stockId, periodId, {
              updatedAt: at,
              ...(p.sourceNote !== null && { sourceNote: p.sourceNote }),
              ...(p.retrievedAt !== null && { retrievedAt: p.retrievedAt }),
            })
          }
        } else {
          periodId = uuidv7()
          await r.insertPeriod(tx, userId, {
            id: periodId,
            stockId,
            statement: file.statement,
            frequency: p.frequency,
            isTtm: p.ttm,
            periodEnd: p.periodEnd,
            currency: p.currency,
            fiscalLabel: null,
            sourceNote: p.sourceNote,
            retrievedAt: p.retrievedAt,
            createdAt: at,
            updatedAt: at,
          })
        }
        await r.deleteValues(tx, userId, periodId, p.removals.map((k) => ids.get(k) as string))
        await r.upsertValues(
          tx,
          userId,
          keys.map((key) => ({ periodId, lineItemId: ids.get(key) as string, value: p.writes[key] as string, source: 'manual' as const })),
          at,
        )
      }
    }
    return pv.totals
  })
}

// ---------------------------------------------------------------------------------------------
// Templates

export function templateJson(statement: Statement): string {
  const items = STARTER_TREES[statement].map((i) => ({ key: i.key, label: i.label, values: {} }))
  const title = { income: 'Income Statement', balance: 'Balance Sheet', cashflow: 'Cash Flow' }[statement]
  const block = { periods: ['TTM'], items }
  return `${JSON.stringify(
    {
      ticker: 'TICKER',
      statement: title,
      source: 'Edit the ticker, the units and the periods; fill the values you have.',
      units: { default: 'thousands', shares: 'thousands' },
      annual: block,
      quarterly: block,
    },
    null,
    2,
  )}\n`
}

const quote = (cell: string) => (/[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)

/** UTF-8 with a byte-order mark and CRLF, like the stock template. */
export function templateCsv(statement: Statement): Buffer {
  const lines = [['key', 'label', 'parent', 'TTM'], ...STARTER_TREES[statement].map((i) => [i.key, i.label, '', ''])]
  return Buffer.from(`﻿${lines.map((l) => l.map(quote).join(',')).join('\r\n')}\r\n`, 'utf8')
}
