import {
  MESSAGES,
  RELATION_LIMITS,
  canonicalCompetes,
  guessTier2,
  matchEntry,
  parsePaste,
  tickerParts,
  type Match,
  type PartyRef,
  type PasteEntry,
  type PasteError,
} from '@investhesis/domain'
import type { Db, DbOrTx } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { uuidv7 } from '../../lib/ids.ts'
import { lockRelations } from './relation-lock.ts'
import * as repo from './relations.repository.ts'
import { notFound, resolveEnd, writeRelation, type End, type LimitState } from './relations.service.ts'

export type PasteChoice = { index: number; include: boolean; match?: PartyRef | undefined; tier2Customers?: string[] | undefined }

const pasteProblem = (e: PasteError) => {
  if (e.code === 'tooLarge') return new AppError({ status: 413, code: 'paste_too_large', detail: e.message })
  if (e.code === 'tooManyEntries') return new AppError({ status: 400, code: 'paste_too_many_entries', detail: e.message })
  if (e.code === 'notObject') return new AppError({ status: 400, code: 'paste_not_object', detail: e.message })
  return new AppError({ status: 400, code: 'paste_invalid_json', detail: e.message, extensions: { line: e.line, column: e.column } })
}

async function load(db: DbOrTx, userId: string, stockId: string, text: string) {
  if (!(await repo.stockExists(db, userId, stockId))) throw notFound()
  const parsed = parsePaste(text)
  if ('error' in parsed) throw pasteProblem(parsed.error)
  const stocks = await repo.listAllStockParties(db, userId)
  const companies = await repo.listCompanies(db, userId)
  const touching = await repo.listRelationsTouching(db, userId, [stockId])
  return { parsed, stocks, companies, touching }
}

type Loaded = Awaited<ReturnType<typeof load>>

const matchOf = (e: PasteEntry, l: Loaded): Match => matchEntry(e, l.stocks, l.companies)

const partyOfMatch = (m: Match): End | undefined =>
  m.kind === 'stock' ? { type: 'stock', id: m.stock.id } : m.kind === 'company' ? { type: 'company', id: m.company.id } : undefined

/** The pair an entry would write, with this stock at the other end (tier-2 entries have no fixed pair). */
function pairOf(e: PasteEntry, stockId: string, party: string): { kind: 'supplies' | 'competes'; from: string; to: string } | undefined {
  if (e.section === 'tier2') return undefined
  if (e.kind === 'competes') {
    const [from, to] = canonicalCompetes(stockId, party)
    return { kind: 'competes', from, to }
  }
  return e.end === 'from' ? { kind: 'supplies', from: party, to: stockId } : { kind: 'supplies', from: stockId, to: party }
}

type SupplierOption = { key: string; name: string; tickerText: string | null }

/** Suppliers a tier-2 entry may supply: this stock's direct suppliers and the suppliers of the paste itself. */
function supplierOptions(stockId: string, l: Loaded): SupplierOption[] {
  const options = new Map<string, SupplierOption>()
  const stockById = new Map(l.stocks.map((s) => [s.id, s]))
  const companyById = new Map(l.companies.map((c) => [c.id, c]))
  const describe = (id: string): SupplierOption | undefined => {
    const s = stockById.get(id)
    if (s) return { key: id, name: s.name, tickerText: s.ticker }
    const c = companyById.get(id)
    return c ? { key: id, name: c.name, tickerText: c.tickerText } : undefined
  }
  for (const r of l.touching) {
    if (r.kind !== 'supplies' || r.toId !== stockId) continue
    const o = describe(r.fromId)
    if (o) options.set(o.key, o)
  }
  for (const e of l.parsed.entries) {
    if (e.section !== 'suppliers' || e.errors.length > 0) continue
    const end = partyOfMatch(matchOf(e, l))
    const o = end ? describe(end.id) : { key: `entry:${e.index}`, name: e.name, tickerText: e.tickerText }
    if (o && o.key !== stockId) options.set(o.key, o)
  }
  return [...options.values()]
}

export async function previewPaste(db: Db, userId: string, stockId: string, text: string) {
  const l = await load(db, userId, stockId, text)
  const stock = l.stocks.find((s) => s.id === stockId)
  const taken = new Set(l.touching.map((r) => `${r.kind}:${r.fromId}:${r.toId}`))
  const options = supplierOptions(stockId, l)

  const entries = l.parsed.entries.map((e) => {
    const base = {
      index: e.index,
      section: e.section,
      kind: e.kind,
      end: e.end,
      name: e.name,
      tickerText: e.tickerText,
      role: e.role,
      criticality: e.criticality,
      segment: e.segment,
      note: e.note,
      relationText: e.relationText,
    }
    if (e.errors.length > 0) return { ...base, outcome: 'error' as const, errors: e.errors }
    const m = matchOf(e, l)
    if (m.kind === 'stock' && m.stock.id === stockId) {
      return { ...base, outcome: 'error' as const, errors: [{ path: 'name', message: MESSAGES.relationSelf }] }
    }
    const tier2 = e.section === 'tier2' ? { tier2Guess: guessTier2(e, options).map((o) => o.key) } : {}
    if (m.kind === 'ambiguous') return { ...base, outcome: 'ambiguous' as const, candidates: m.candidates.map((c) => ({ type: 'stock' as const, ...c })), ...tier2 }
    if (m.kind === 'new') return { ...base, outcome: 'new' as const, ...tier2 }
    const partyId = m.kind === 'stock' ? m.stock.id : m.company.id
    const pair = pairOf(e, stockId, partyId)
    const exists = pair !== undefined && taken.has(`${pair.kind}:${pair.from}:${pair.to}`)
    const match =
      m.kind === 'stock'
        ? { type: 'stock' as const, id: m.stock.id, market: m.stock.market, ticker: m.stock.ticker, name: m.stock.name }
        : { type: 'company' as const, id: m.company.id, name: m.company.name, tickerText: m.company.tickerText }
    return { ...base, outcome: exists ? ('exists' as const) : m.kind, match, ...tier2 }
  })

  const focal = l.parsed.focalTicker
  const focalMismatch = focal !== null && stock !== undefined && !tickerParts(stock.ticker).some((p) => p.ticker === focal)
  return { entries, suppliers: options, watchPoints: l.parsed.watchPoints, focalMismatch, ignored: l.parsed.ignored, problems: l.parsed.problems }
}

export async function savePaste(db: Db, userId: string, stockId: string, text: string, choices: PasteChoice[], includeWatchPoints: boolean) {
  return await db.transaction(async (tx) => {
    await lockRelations(tx, userId)
    const l = await load(tx, userId, stockId, text)
    const entries = l.parsed.entries
    const seen = new Set<number>()
    const bad = choices
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => c.index >= entries.length || seen.size === seen.add(c.index).size)
      .map(({ i }) => ({ path: `choices.${i}.index`, message: MESSAGES.oneOf(['an entry of the text']) }))
    if (bad.length > 0) throw new AppError({ status: 400, code: 'validation_failed', errors: bad })

    const chosen = new Map(choices.filter((c) => c.include).map((c) => [c.index, c]))
    const resolved = new Map<number, End>()
    const stockEnd: End = { type: 'stock', id: stockId }
    let added = 0
    let companiesCreated = 0
    let skipped = 0
    const state: LimitState = { parties: new Map(), fresh: new Set(), companyKeys: new Map(l.companies.map((c) => [c.nameKey, c.id])) }

    const targetOf = async (key: string): Promise<End | undefined> => {
      if (key.startsWith('entry:')) return resolved.get(Number(key.slice(6)))
      if (await repo.stockExists(tx, userId, key)) return { type: 'stock', id: key }
      if (await repo.findCompany(tx, userId, key)) return { type: 'company', id: key }
      throw notFound()
    }

    for (const e of entries) {
      const choice = chosen.get(e.index)
      if (!choice) continue
      if (e.errors.length > 0) {
        skipped += 1
        continue
      }
      const targets: End[] = []
      if (e.section === 'tier2') {
        for (const key of choice.tier2Customers ?? []) {
          const t = await targetOf(key)
          if (t && t.id !== stockId) targets.push(t)
        }
        if (targets.length === 0) {
          skipped += 1
          continue
        }
      }
      const auto = matchOf(e, l)
      const ref: PartyRef | undefined =
        choice.match ?? (auto.kind === 'stock' ? { stockId: auto.stock.id } : auto.kind === 'company' ? { companyId: auto.company.id } : auto.kind === 'new' ? { newCompany: { name: e.name, tickerText: e.tickerText } } : undefined)
      if (!ref) {
        skipped += 1
        continue
      }
      const { end, created } = await resolveEnd(tx, userId, ref, state)
      if (created) companiesCreated += 1
      resolved.set(e.index, end)
      if (end.id === stockId) {
        skipped += 1
        continue
      }
      const fields = { role: e.role, criticality: e.criticality, segment: e.segment, note: e.note }
      if (e.section === 'tier2') {
        for (const t of targets) {
          const w = await writeRelation(tx, userId, 'supplies', end, t, { ...fields, segment: null }, state)
          if (w.existing) skipped += 1
          else added += 1
        }
        continue
      }
      const [a, b] = e.end === 'from' ? [end, stockEnd] : [stockEnd, end]
      const w = await writeRelation(tx, userId, e.kind, a, b, fields, state)
      if (w.existing) skipped += 1
      else added += 1
    }

    let watchPointsAdded = 0
    if (includeWatchPoints && l.parsed.watchPoints.length > 0) {
      const count = await repo.countWatchPoints(tx, userId, stockId)
      if (count + l.parsed.watchPoints.length > RELATION_LIMITS.watchPointsPerStock) throw new AppError({ status: 409, code: 'watch_point_limit' })
      for (const [i, text] of l.parsed.watchPoints.entries()) {
        await repo.insertWatchPoint(tx, { id: uuidv7(), userId, stockId, text, order: count + i })
        watchPointsAdded += 1
      }
    }
    return { added, companiesCreated, watchPointsAdded, skipped }
  })
}
