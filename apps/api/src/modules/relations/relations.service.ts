import {
  MESSAGES,
  RELATION_LIMITS,
  companyKey,
  type OutsideCompanyPatch,
  type PartyRef,
  type RelationInput,
  type RelationPatch,
} from '@investhesis/domain'
import type { Db, DbOrTx } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { uuidv7 } from '../../lib/ids.ts'
import { lockRelations } from './relation-lock.ts'
import * as repo from './relations.repository.ts'
import { sweepOrphanCompanies } from './sweep.ts'

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
type End = { type: 'stock' | 'company'; id: string }

export type CompanyParty = { type: 'company'; id: string; name: string; tickerText: string | null; note: string | null }
export type PartyOut = { type: 'stock'; id: string; market: string; ticker: string; name: string; held: boolean } | CompanyParty
export type RelationOut = Omit<repo.RelationRow, 'fromStock' | 'toStock'>
export type CompanyOut = { id: string; name: string; tickerText: string | null; note: string | null; createdAt: string; updatedAt: string }
export type Snapshot = { relations: RelationOut[]; companies: CompanyOut[] }

/** A row read under the lock a moment ago is still there; anything else is a bug, not a client error. */
const must = <T>(v: T | undefined): T => {
  if (v === undefined) throw new Error('row vanished under the relation lock')
  return v
}
const notFound = () => new AppError({ status: 404, code: 'not_found' })

const relationOut = ({ fromStock: _f, toStock: _t, ...rest }: repo.RelationRow): RelationOut => rest
const companyParty = (c: repo.CompanyRow): CompanyParty => ({ type: 'company', id: c.id, name: c.name, tickerText: c.tickerText, note: c.note })
const companyOut = (c: repo.CompanyRow): CompanyOut => ({ id: c.id, name: c.name, tickerText: c.tickerText, note: c.note, createdAt: c.createdAt, updatedAt: c.updatedAt })

/** The stocks and companies named by the given relations, by id. */
async function partiesOf(db: DbOrTx, userId: string, relations: readonly repo.RelationRow[], extraIds: readonly string[] = []): Promise<Record<string, PartyOut>> {
  const stockIds = new Set<string>()
  const companyIds = new Set<string>()
  for (const r of relations) {
    ;(r.fromStock ? stockIds : companyIds).add(r.fromId)
    ;(r.toStock ? stockIds : companyIds).add(r.toId)
  }
  for (const id of extraIds) if (!stockIds.has(id)) companyIds.add(id)
  const [stocks, companies] = await Promise.all([repo.listStockParties(db, userId, [...stockIds]), repo.listCompaniesByIds(db, userId, [...companyIds])])
  return Object.fromEntries([...stocks.map((s): [string, PartyOut] => [s.id, s]), ...companies.map((c): [string, PartyOut] => [c.id, companyParty(c)])])
}

// ---- Reads ----

export async function readStockRelations(db: Db, userId: string, stockId: string) {
  if (!(await repo.stockExists(db, userId, stockId))) throw notFound()
  const direct = await repo.listRelationsTouching(db, userId, [stockId])
  const supplierIds = direct.filter((r) => r.kind === 'supplies' && r.toId === stockId).map((r) => r.fromId)
  const tier2 = (await repo.listSuppliesInto(db, userId, supplierIds)).filter((r) => r.fromId !== stockId)
  const seen = new Set(direct.map((r) => r.id))
  const relations = [...direct, ...tier2.filter((r) => !seen.has(r.id))]
  const [parties, watchPoints] = await Promise.all([partiesOf(db, userId, relations), repo.listWatchPoints(db, userId, stockId)])
  return { parties, relations: relations.map(relationOut), watchPoints }
}

export async function listRelations(db: Db, userId: string) {
  const [relations, outsideCounts] = await Promise.all([repo.listStockToStockRelations(db, userId), repo.outsideCountsByStock(db, userId)])
  return { relations: relations.map(relationOut), outsideCounts }
}

export async function listOutsideCompanies(db: Db, userId: string) {
  return { companies: (await repo.listCompanies(db, userId)).map((c) => ({ ...companyParty(c), relationCount: c.relationCount })) }
}

// ---- Writes ----

const limitError = (code: 'relation_limit' | 'company_limit') => new AppError({ status: 409, code })

async function resolveEnd(tx: Tx, userId: string, ref: PartyRef): Promise<End> {
  if ('stockId' in ref) {
    if (!(await repo.stockExists(tx, userId, ref.stockId))) throw notFound()
    return { type: 'stock', id: ref.stockId }
  }
  if ('companyId' in ref) {
    if (!(await repo.findCompany(tx, userId, ref.companyId))) throw notFound()
    return { type: 'company', id: ref.companyId }
  }
  const key = companyKey(ref.newCompany.name)
  const same = await repo.findCompanyByKey(tx, userId, key)
  if (same) return { type: 'company', id: same.id }
  if ((await repo.countCompanies(tx, userId)) >= RELATION_LIMITS.companiesPerUser) throw limitError('company_limit')
  const id = uuidv7()
  await repo.insertCompany(tx, { id, userId, name: ref.newCompany.name, nameKey: key, tickerText: ref.newCompany.tickerText ?? null, note: null })
  return { type: 'company', id }
}

const relationExists = (existing: repo.RelationRow) =>
  new AppError({ status: 409, code: 'relation_exists', extensions: { existingRelationId: existing.id } })

export async function createRelation(db: Db, userId: string, input: RelationInput) {
  return await db.transaction(async (tx) => {
    await lockRelations(tx, userId)
    let from = await resolveEnd(tx, userId, input.from)
    let to = await resolveEnd(tx, userId, input.to)
    if (input.kind === 'competes' && from.id > to.id) [from, to] = [to, from]

    if (from.type === 'company' && to.type === 'company') {
      if (input.kind === 'competes') {
        throw new AppError({ status: 400, code: 'validation_failed', errors: [{ path: 'to', message: MESSAGES.relationNeedsStock }] })
      }
      if (!(await repo.companyHasStockLink(tx, userId, to.id))) throw new AppError({ status: 409, code: 'tier2_unreachable' })
    }

    const existing = await repo.findRelationByPair(tx, userId, input.kind, from.id, to.id)
    if (existing) throw relationExists(existing)

    if ((await repo.countRelations(tx, userId)) >= RELATION_LIMITS.relationsPerUser) throw limitError('relation_limit')
    for (const end of [from, to]) {
      if ((await repo.countRelationsOfParty(tx, userId, end.id)) >= RELATION_LIMITS.relationsPerParty) throw limitError('relation_limit')
    }

    const id = uuidv7()
    await repo.insertRelation(tx, {
      id,
      userId,
      kind: input.kind,
      from,
      to,
      role: input.kind === 'supplies' ? (input.role ?? null) : null,
      criticality: input.kind === 'supplies' ? (input.criticality ?? null) : null,
      segment: input.kind === 'supplies' ? (input.segment ?? null) : null,
      note: input.note ?? null,
    })
    const row = must(await repo.findRelation(tx, userId, id))
    return { relation: relationOut(row), parties: await partiesOf(tx, userId, [row]) }
  })
}

export async function patchRelation(db: Db, userId: string, id: string, patch: RelationPatch) {
  return await db.transaction(async (tx) => {
    await lockRelations(tx, userId)
    const row = await repo.findRelation(tx, userId, id)
    if (!row) throw notFound()
    if (row.kind === 'competes') {
      const errors = (['role', 'criticality', 'segment'] as const)
        .filter((k) => patch[k] != null)
        .map((k) => ({ path: k, message: MESSAGES.relationCompetesField }))
      if (errors.length > 0) throw new AppError({ status: 400, code: 'validation_failed', errors })
    }
    const set: Parameters<typeof repo.updateRelation>[3] = {}
    for (const key of ['role', 'criticality', 'segment', 'note'] as const) {
      if (patch[key] !== undefined && patch[key] !== row[key]) Object.assign(set, { [key]: patch[key] })
    }
    await repo.updateRelation(tx, userId, id, set)
    return { relation: relationOut(must(await repo.findRelation(tx, userId, id))) }
  })
}

export async function deleteRelation(db: Db, userId: string, id: string): Promise<{ snapshot: Snapshot }> {
  return await db.transaction(async (tx) => {
    await lockRelations(tx, userId)
    const row = await repo.findRelation(tx, userId, id)
    if (!row) throw notFound()
    await repo.deleteRelation(tx, userId, id)
    const swept = await sweepOrphanCompanies(tx, userId)
    const relations = [row, ...swept.relations.filter((r) => r.id !== row.id)]
    return { snapshot: { relations: relations.map(relationOut), companies: swept.companies.map(companyOut) } }
  })
}

export async function restoreRelations(db: Db, userId: string, snapshot: Snapshot): Promise<{ restored: { relations: number; companies: number } }> {
  return await db.transaction(async (tx) => {
    await lockRelations(tx, userId)
    const incoming = new Set(snapshot.companies.map((c) => c.id))

    // An end that is neither in the snapshot nor a saved stock or company of this investor is gone: 404.
    const typeOf = new Map<string, 'stock' | 'company'>(snapshot.companies.map((c) => [c.id, 'company']))
    const outside = [...new Set(snapshot.relations.flatMap((r) => [r.fromId, r.toId]))].filter((id) => !incoming.has(id))
    const [stocks, companies] = await Promise.all([repo.listStockParties(tx, userId, outside), repo.listCompaniesByIds(tx, userId, outside)])
    for (const s of stocks) typeOf.set(s.id, 'stock')
    for (const c of companies) typeOf.set(c.id, 'company')
    if (outside.some((id) => !typeOf.has(id))) throw notFound()

    const conflict = () => new AppError({ status: 409, code: 'restore_conflict' })
    const restoring = snapshot.companies.map((c) => ({ ...c, nameKey: companyKey(c.name) }))
    if (new Set(restoring.map((c) => c.nameKey)).size !== restoring.length) throw conflict()
    for (const c of restoring) {
      if ((await repo.companyIdTaken(tx, c.id)) || (await repo.findCompanyByKey(tx, userId, c.nameKey))) throw conflict()
    }
    const pairs = new Set<string>()
    for (const r of snapshot.relations) {
      const pair = `${r.kind}:${r.fromId}:${r.toId}`
      if (pairs.has(pair) || (await repo.relationIdTaken(tx, r.id)) || (await repo.findRelationByPair(tx, userId, r.kind, r.fromId, r.toId))) throw conflict()
      pairs.add(pair)
    }

    for (const c of restoring) await repo.insertCompany(tx, { ...c, userId })
    for (const r of snapshot.relations) {
      await repo.insertRelation(tx, { ...r, userId, from: { type: must(typeOf.get(r.fromId)), id: r.fromId }, to: { type: must(typeOf.get(r.toId)), id: r.toId } })
    }
    return { restored: { relations: snapshot.relations.length, companies: snapshot.companies.length } }
  })
}

export async function patchCompany(db: Db, userId: string, id: string, patch: OutsideCompanyPatch): Promise<{ company: CompanyParty }> {
  return await db.transaction(async (tx) => {
    await lockRelations(tx, userId)
    const company = await repo.findCompany(tx, userId, id)
    if (!company) throw notFound()
    const set: Parameters<typeof repo.updateCompany>[3] = {}
    if (patch.name !== undefined && patch.name !== company.name) {
      const key = companyKey(patch.name)
      const clash = key === company.nameKey ? undefined : await repo.findCompanyByKey(tx, userId, key)
      if (clash) throw new AppError({ status: 409, code: 'company_name_taken' })
      Object.assign(set, { name: patch.name, nameKey: key })
    }
    if (patch.tickerText !== undefined && patch.tickerText !== company.tickerText) set.tickerText = patch.tickerText
    if (patch.note !== undefined && patch.note !== company.note) set.note = patch.note
    await repo.updateCompany(tx, userId, id, set)
    return { company: companyParty(must(await repo.findCompany(tx, userId, id))) }
  })
}

/** FR-308: moves every relation of the company to the stock, merging duplicates and dropping self-joins. */
export async function linkCompany(db: Db, userId: string, id: string, stockId: string, dryRun: boolean) {
  return await db.transaction(async (tx) => {
    await lockRelations(tx, userId)
    const company = await repo.findCompany(tx, userId, id)
    if (!company || !(await repo.stockExists(tx, userId, stockId))) throw notFound()

    const mine = await repo.listRelationsTouching(tx, userId, [id])
    const counts = { moved: 0, merged: 0, dropped: 0 }
    for (const r of mine) {
      const fromCompany = r.fromId === id
      const other: End = fromCompany ? { type: r.toStock ? 'stock' : 'company', id: r.toId } : { type: r.fromStock ? 'stock' : 'company', id: r.fromId }
      if (other.id === stockId) {
        counts.dropped += 1
        continue
      }
      const stockEnd: End = { type: 'stock', id: stockId }
      let [from, to] = fromCompany ? [stockEnd, other] : [other, stockEnd]
      if (r.kind === 'competes' && from.id > to.id) [from, to] = [to, from]
      const twin = await repo.findRelationByPair(tx, userId, r.kind, from.id, to.id)
      if (twin) {
        counts.merged += 1
        if (!dryRun) {
          const fill: Parameters<typeof repo.updateRelation>[3] = {}
          for (const key of ['role', 'criticality', 'segment', 'note'] as const) if (twin[key] === null && r[key] !== null) Object.assign(fill, { [key]: r[key] })
          await repo.updateRelation(tx, userId, twin.id, fill)
        }
      } else {
        counts.moved += 1
        if (!dryRun) await repo.setRelationEnds(tx, userId, r.id, { from, to })
      }
    }
    if (!dryRun) {
      await repo.deleteCompanies(tx, userId, [id])
      await sweepOrphanCompanies(tx, userId)
    }
    return counts
  })
}
