import {
  canonicaliseRow,
  chainKey,
  EXPORT_ONLY_HEADERS,
  resolveEconomicCycle,
  TEMPLATE_COLUMNS,
  type FieldError,
  type StockChainRef,
  type StockInput,
} from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { uuidv7 } from '../../lib/ids.ts'
import * as listRepo from '../lists/lists.repository.ts'
import * as stocks from '../stocks/stocks.repository.ts'
import { chainsRepo, replaceMemberships, resolveChains } from '../chains/chain-refs.ts'
import { lockChains } from '../chains/chain-lock.ts'
import { sourcesFor, toNewStock } from '../stocks/stocks.service.ts'
import { readImportFile, type FileRow } from './file-reader.ts'

const REQUIRED = ['ticker', 'market', 'exchange', 'name']
const KNOWN = new Set<string>(TEMPLATE_COLUMNS.map((c) => c.header))
/** Written by the export; recognised and skipped, never imported (FR-014). */
const EXPORT_ONLY = new Set<string>(EXPORT_ONLY_HEADERS)

export type PreviewRow = {
  rowNumber: number
  ticker: string
  market: string
  name: string
  status: 'new' | 'duplicate' | 'error'
  existingStockId?: string
  errors: Pick<FieldError, 'path' | 'message'>[]
  /** Notes that do not fail the row (a chain named twice with two positions); absent when there are none. */
  warnings?: string[]
}

export type Preview = {
  fileName: string
  format: 'csv' | 'xlsx'
  counts: { new: number; duplicate: number; error: number }
  headerWarnings: string[]
  /** Export-only columns found in the file, as written and in file order; they are not imported. */
  ignoredColumns: string[]
  /** Chain names no chain of the user matches by `chainKey`, first spelling, in file order (rows that can be imported). */
  newChains: string[]
  rows: PreviewRow[]
}

/**
 * Template header → column index. First of a repeated header wins. Export-only columns (lists, held,
 * shares, average_cost, cost_currency) are known but unmapped: no "Unknown column" warning, the first
 * one is reported in `ignoredColumns`, a repeat is a duplicate like any other.
 */
export function mapHeaders(header: readonly string[]): {
  index: Map<string, number>
  warnings: string[]
  ignoredColumns: string[]
} {
  const index = new Map<string, number>()
  const warnings: string[] = []
  const ignoredColumns: string[] = []
  const seenIgnored = new Set<string>()
  header.forEach((raw, i) => {
    const name = raw.trim()
    if (name === '') return
    const key = name.toLowerCase()
    if (EXPORT_ONLY.has(key)) {
      if (seenIgnored.has(key)) warnings.push(`Duplicate column "${name}" ignored`)
      else {
        seenIgnored.add(key)
        ignoredColumns.push(name)
      }
    } else if (!KNOWN.has(key)) warnings.push(`Unknown column "${name}" ignored`)
    else if (index.has(key)) warnings.push(`Duplicate column "${name}" ignored`)
    else index.set(key, i)
  })
  const missing = REQUIRED.filter((h) => !index.has(h))
  if (missing.length > 0) {
    throw new AppError({
      status: 422,
      code: 'file_missing_headers',
      detail: `Missing columns: ${missing.join(', ')}`,
      errors: missing.map((path) => ({ path, message: 'column is missing' })),
    })
  }
  return { index, warnings, ignoredColumns }
}

export const cellsOf = (row: FileRow, index: ReadonlyMap<string, number>): Record<string, string> =>
  Object.fromEntries([...index].map(([header, i]) => [header, row.cells[i] ?? '']))

type RowError = Pick<FieldError, 'path' | 'message'>
type Analysed = { row: FileRow; cells: Record<string, string>; input?: StockInput; chains: StockChainRef[]; warnings: string[]; errors: RowError[] }

/** Reads the file and validates every row, including repeats of an earlier row's (market, ticker) (FR-016..FR-019). */
async function analyseFile(fileName: string, bytes: Buffer) {
  const file = await readImportFile(fileName, bytes)
  const { index, warnings, ignoredColumns } = mapHeaders(file.header)
  if (file.rows.length === 0) throw new AppError({ status: 422, code: 'file_empty', detail: 'The file has no data rows' })
  const firstSeen = new Map<string, number>()
  const rows = file.rows.map((row): Analysed => {
    const cells = cellsOf(row, index)
    const result = canonicaliseRow(cells)
    if (!result.ok) return { row, cells, chains: [], warnings: [], errors: result.errors.map(({ path, message }) => ({ path, message })) }
    const key = `${result.input.market}/${result.input.ticker}`
    const earlier = firstSeen.get(key)
    if (earlier !== undefined) return { row, cells, chains: [], warnings: [], errors: [{ path: 'ticker', message: `repeats row ${earlier} in this file` }] }
    firstSeen.set(key, row.rowNumber)
    return { row, cells, input: result.input, chains: result.chains, warnings: result.warnings, errors: [] }
  })
  return { file, warnings, ignoredColumns, rows }
}

/** Validates every row and compares it with the user's saved stocks. Reads only; nothing is written (NFR-005). */
export async function previewImport(db: Db, userId: string, fileName: string, bytes: Buffer): Promise<Preview> {
  const { file, warnings, ignoredColumns, rows: analysed } = await analyseFile(fileName, bytes)
  const saved = new Map(
    (await stocks.findByMarketTickers(db, userId, analysed.flatMap((a) => (a.input ? [a.input] : [])))).map((s) => [`${s.market}/${s.ticker}`, s.id]),
  )
  const known = new Set((await chainsRepo.listChains(db, userId)).map((c) => c.nameKey))
  const newChains: string[] = []
  for (const { chains } of analysed) {
    for (const ref of chains) {
      const name = String((ref as { name?: string }).name ?? '')
      const key = chainKey(name)
      if (name === '' || known.has(key)) continue
      known.add(key)
      newChains.push(name)
    }
  }
  const counts = { new: 0, duplicate: 0, error: 0 }
  const rows = analysed.map(({ row, cells, input, errors, warnings: rowWarnings }): PreviewRow => {
    if (!input) {
      counts.error++
      const trimmed = (h: string) => (cells[h] ?? '').trim()
      return { rowNumber: row.rowNumber, ticker: trimmed('ticker'), market: trimmed('market'), name: trimmed('name'), status: 'error', errors }
    }
    const { ticker, market, name } = input
    const base = { rowNumber: row.rowNumber, ticker, market, name, errors: [], ...(rowWarnings.length > 0 && { warnings: rowWarnings }) }
    const existingStockId = saved.get(`${market}/${ticker}`)
    if (existingStockId) {
      counts.duplicate++
      return { ...base, status: 'duplicate', existingStockId }
    }
    counts.new++
    return { ...base, status: 'new' }
  })
  return { fileName, format: file.format, counts, headerWarnings: warnings, ignoredColumns, newChains, rows }
}

export type ImportOptions = { duplicateMode: 'skip' | 'update'; listId: string } | { duplicateMode: 'skip' | 'update'; newListName: string }

export type ImportResult = {
  targetList: { id: string; name: string }
  created: number
  updated: number
  skipped: number
  failed: number
  addedToList: number
  chainsCreated: number
  errorRows: { rowNumber: number; cells: Record<string, string>; errors: RowError[] }[]
}

/** The repository calls the confirm transaction makes; tests replace them to inject failures (NFR-006). */
export type ImportRepo = {
  insertMany: typeof stocks.insertMany
  updateStock: typeof stocks.updateStock
  addMemberships: typeof listRepo.addMemberships
}
export const importRepo: ImportRepo = { insertMany: stocks.insertMany, updateStock: stocks.updateStock, addMemberships: listRepo.addMemberships }

const BATCH = 200
const SCALARS = ['exchange', 'name', 'gicsSector', 'setIndustryGroup', 'size', 'style', 'lynchType', 'lifeCycle', 'moat', 'volatility'] as const
const MULTI = ['indexMembership', 'customers', 'revenueTypes', 'themes'] as const
const isSet = (v: unknown) => (Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined)

const sortedSources = (m: Record<string, string>) => JSON.stringify(Object.entries(m).sort(([a], [b]) => a.localeCompare(b)))

/**
 * Update mode (FR-021, FR-024): a row's non-empty cells replace the saved value (a multi-value cell replaces the
 * whole list) and become manual; empty cells keep it. Returns undefined when nothing would change.
 */
function mergeUpdate(saved: stocks.StockRow, input: StockInput): stocks.StockChanges | undefined {
  const merged: Record<string, unknown> = { ...saved }
  const touched = new Set<string>()
  for (const key of [...SCALARS, ...MULTI]) {
    if (isSet(input[key])) {
      merged[key] = input[key]
      touched.add(key)
    }
  }
  const cycle = resolveEconomicCycle({
    gicsSector: merged['gicsSector'] as StockInput['gicsSector'],
    input: input.economicCycle ?? undefined,
    current: { economicCycle: saved.economicCycle as never, source: saved.lensSources['economicCycle'] },
  })
  merged['economicCycle'] = cycle.economicCycle
  const lensSources = sourcesFor(merged as never, cycle.source, saved.lensSources, touched)

  const changes: stocks.StockChanges = { lensSources }
  let changed = sortedSources(lensSources) !== sortedSources(saved.lensSources)
  for (const key of [...SCALARS, ...MULTI, 'economicCycle'] as const) {
    ;(changes as Record<string, unknown>)[key] = merged[key]
    if (JSON.stringify(merged[key]) !== JSON.stringify(saved[key])) changed = true
  }
  return changed ? changes : undefined
}

type ChainRef = StockChainRef
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
const refKey = (ref: ChainRef): string => ('chainId' in ref ? `id:${String(ref.chainId)}` : `n:${chainKey(String(ref.name))}`)

/** New stocks start with no memberships: insert per chain (ids already resolved) and mirror the old columns once. */
async function writeNewMemberships(tx: Tx, userId: string, rows: readonly { stockId: string; chainId: string; position: ChainRef['position'] }[]): Promise<void> {
  if (rows.length === 0) return
  const byChain = new Map<string, { stockId: string; position: ChainRef['position'] }[]>()
  for (const { stockId, chainId, position } of rows) byChain.set(chainId, [...(byChain.get(chainId) ?? []), { stockId, position }])
  for (const [chainId, members] of byChain) await chainsRepo.insertMembers(tx, userId, chainId, members)
  await chainsRepo.mirrorLegacyColumns(tx, userId, [...new Set(rows.map((r) => r.stockId))])
}

const chunks = <T>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, (i + 1) * n))

/** FR-021..FR-024: the whole confirm is one transaction; any failure writes nothing (NFR-006). */
export async function confirmImport(
  db: Db,
  userId: string,
  fileName: string,
  bytes: Buffer,
  options: ImportOptions,
  repo: ImportRepo = importRepo,
): Promise<ImportResult> {
  const { rows } = await analyseFile(fileName, bytes)
  const errorRows = rows.flatMap((r) => (r.input ? [] : [{ rowNumber: r.row.rowNumber, cells: r.cells, errors: r.errors }]))
  const valid = rows.flatMap((r) => (r.input ? [r.input] : []))
  const refsByKey = new Map<string, StockChainRef[]>(rows.flatMap((r) => (r.input ? [[`${r.input.market}/${r.input.ticker}`, r.chains] as const] : [])))
  if (valid.length === 0) throw new AppError({ status: 422, code: 'nothing_to_import', detail: 'Every row has an error, so nothing was imported' })
  const key = (s: { market: string; ticker: string }) => `${s.market}/${s.ticker}`

  return await db.transaction(async (tx) => {
    let targetList: { id: string; name: string }
    if ('listId' in options) {
      const found = await listRepo.findOwnedList(tx, userId, options.listId)
      if (!found) throw new AppError({ status: 404, code: 'not_found' })
      targetList = { id: found.id, name: found.name }
    } else {
      targetList = { id: uuidv7(), name: options.newListName }
      try {
        await listRepo.createList(tx, userId, targetList.id, targetList.name)
      } catch (e) {
        if (listRepo.pgError(e)?.constraint === listRepo.LIST_NAME_UNIQUE) {
          throw new AppError({ status: 409, code: 'list_name_taken', detail: 'You already have a list with this name' })
        }
        throw e
      }
    }

    const saved = new Map((await stocks.findByMarketTickers(tx, userId, valid, { lock: true })).map((s) => [key(s), s]))
    const fresh = valid.filter((v) => !saved.has(key(v)))
    const refsOf = (input: StockInput): StockChainRef[] => refsByKey.get(key(input)) ?? []

    // Chains the writing rows name (new stocks, and duplicates in update mode), resolved or created once in file order.
    // The stock rows are locked first, as every other write does, so the two locks are always taken in the same order.
    const writing = new Set([...fresh, ...(options.duplicateMode === 'update' ? valid.filter((v) => saved.has(key(v))) : [])])
    const distinct = new Map<string, ChainRef>()
    for (const input of valid) if (writing.has(input)) for (const ref of refsOf(input)) if (!distinct.has(refKey(ref))) distinct.set(refKey(ref), ref)
    await lockChains(tx, userId)
    const chainsBefore = (await chainsRepo.listChains(tx, userId)).length
    const ids = await resolveChains(tx, userId, [...distinct.values()])
    const chainsCreated = (await chainsRepo.listChains(tx, userId)).length - chainsBefore
    const idOf = new Map([...distinct.keys()].map((k, i) => [k, ids[i] as string]))
    const idFor = (ref: ChainRef) => idOf.get(refKey(ref)) as string
    // A row saved by someone else between the read and the insert becomes an update row; its chains are resolved here.
    const idForLate = async (ref: ChainRef): Promise<string> => {
      const known = idOf.get(refKey(ref))
      if (known) return known
      const [id] = await resolveChains(tx, userId, [ref])
      idOf.set(refKey(ref), id as string)
      return id as string
    }

    const created = new Set<string>()
    const memberIds: string[] = []
    const newChainRows: { stockId: string; chainId: string; position: ChainRef['position'] }[] = []
    const inputByKey = new Map(fresh.map((v) => [key(v), v]))
    for (const batch of chunks(fresh, BATCH)) {
      for (const row of await repo.insertMany(tx, userId, batch.map(toNewStock))) {
        created.add(key(row))
        memberIds.push(row.id)
        const input = inputByKey.get(key(row))
        for (const ref of input ? refsOf(input) : []) newChainRows.push({ stockId: row.id, chainId: idFor(ref), position: ref.position })
      }
    }
    await writeNewMemberships(tx, userId, newChainRows)
    // Saved between preview and confirm: the insert skipped them, so they are duplicates now.
    const late = fresh.filter((v) => !created.has(key(v)))
    for (const s of await stocks.findByMarketTickers(tx, userId, late, { lock: true })) saved.set(key(s), s)

    let updated = 0
    let skipped = 0
    for (const input of valid) {
      const existing = created.has(key(input)) ? undefined : saved.get(key(input))
      if (!existing) continue
      memberIds.push(existing.id)
      if (options.duplicateMode === 'skip') {
        skipped++
        continue
      }
      const changes = mergeUpdate(existing, input)
      if (changes && !(await repo.updateStock(tx, userId, existing.id, changes))) throw new Error('stock vanished under lock')
      // A non-empty chain cell replaces the stock's whole set of chains.
      const refs = refsOf(input)
      if (refs.length > 0) {
        const wanted = []
        for (const r of refs) wanted.push({ chainId: await idForLate(r), position: r.position })
        const { changed } = await replaceMemberships(tx, userId, existing.id, wanted)
        if (changed && !changes) await stocks.touchStock(tx, userId, existing.id)
      }
      updated++
    }

    const addedToList = await repo.addMemberships(tx, userId, targetList.id, memberIds)
    return { targetList, created: created.size, updated, skipped, failed: errorRows.length, addedToList, chainsCreated, errorRows }
  })
}
