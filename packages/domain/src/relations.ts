import { z } from 'zod'
import { foldText } from './filters.ts'
import { MESSAGES } from './messages.ts'
import { rejectUnknownKeys } from './reject-unknown.ts'
import { charLength } from './vocabulary.ts'

export const RELATION_KINDS = ['supplies', 'competes'] as const
export type RelationKind = (typeof RELATION_KINDS)[number]

/** Display order: very high first. */
export const CRITICALITIES = ['very_high', 'high', 'medium', 'low'] as const
export type Criticality = (typeof CRITICALITIES)[number]

/** Customer segments in the order of OQ-303; "not set" is shown after them. */
export const SEGMENTS = [
  'hyperscaler',
  'cloud',
  'neocloud',
  'enterprise',
  'consumer',
  'government',
  'oem_channel',
  'other',
] as const
export type Segment = (typeof SEGMENTS)[number]

/** OQ-301 and the field lengths of FR-302, FR-311, FR-313. */
export const RELATION_LIMITS = {
  companiesPerUser: 500,
  relationsPerUser: 3000,
  relationsPerParty: 150,
  watchPointsPerStock: 20,
  pasteEntries: 200,
  pasteBytes: 102_400,
  nameMax: 120,
  tickerTextMax: 40,
  roleMax: 200,
  noteMax: 1000,
  watchPointMax: 300,
} as const

/** Outside companies match when they differ only in case or surrounding spaces (the chainKey rule). */
export const companyKey = (name: string): string => foldText(name.trim())

/** Orders two party ids by code unit, as Postgres orders the uuid text of one case. */
export const canonicalCompetes = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a])

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

const hasNul = (s: string) => s.includes('\u0000')

const oneOfKeys = <const T extends readonly [string, ...string[]]>(values: T) =>
  z.enum(values, { error: () => MESSAGES.oneOf(values) })

/** CRLF to LF, trimmed, length in code points, no NUL. */
const cleaned = (min: number, max: number, message: string) =>
  z
    .string({ error: () => MESSAGES.required })
    .transform((s) => s.replaceAll('\r\n', '\n').trim())
    .check((ctx) => {
      const n = charLength(ctx.value)
      if (n < min || n > max || hasNul(ctx.value)) ctx.issues.push({ code: 'custom', message, input: ctx.value })
    })

/** Optional text: an empty text becomes null. */
const optionalText = (max: number, message: string) => cleaned(0, max, message).transform((s) => (s === '' ? null : s))

const Name = cleaned(1, RELATION_LIMITS.nameMax, MESSAGES.relationNameLength)
const TickerText = optionalText(RELATION_LIMITS.tickerTextMax, MESSAGES.relationTickerTextLength)
const Role = optionalText(RELATION_LIMITS.roleMax, MESSAGES.relationRoleLength)
const Note = optionalText(RELATION_LIMITS.noteMax, MESSAGES.relationNoteLength)
const CriticalityField = oneOfKeys(CRITICALITIES)
const SegmentField = oneOfKeys(SEGMENTS)

/** A strict object: unknown keys fail with the key as the issue path. */
const strict = <T extends z.ZodRawShape>(shape: T) =>
  z.looseObject(shape).superRefine((v, ctx) => {
    rejectUnknownKeys(v, Object.keys(shape), ctx)
  })

const atLeastOne = (v: Record<string, unknown>, ctx: z.RefinementCtx) => {
  if (Object.values(v).every((x) => x === undefined)) {
    ctx.addIssue({ code: 'custom', path: [], message: MESSAGES.relationPatchEmpty })
  }
}

export type PartyRef =
  | { stockId: string }
  | { companyId: string }
  | { newCompany: { name: string; tickerText?: string | null } }

const NewCompany = strict({ name: Name, tickerText: TickerText.nullish() })

/** Exactly one of `stockId`, `companyId`, `newCompany`. */
export const PartyRef = strict({
  stockId: z.uuid().optional(),
  companyId: z.uuid().optional(),
  newCompany: NewCompany.optional(),
}).superRefine((v, ctx) => {
  const given = [v.stockId, v.companyId, v.newCompany].filter((x) => x !== undefined).length
  if (given !== 1) ctx.addIssue({ code: 'custom', path: [], message: MESSAGES.relationPartyOne })
}) as unknown as z.ZodType<PartyRef>

const sameRef = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  (a.stockId !== undefined && a.stockId === b.stockId) || (a.companyId !== undefined && a.companyId === b.companyId)

export const RelationInput = strict({
  kind: oneOfKeys(RELATION_KINDS),
  from: PartyRef,
  to: PartyRef,
  role: Role.nullish(),
  criticality: CriticalityField.nullish(),
  segment: SegmentField.nullish(),
  note: Note.nullish(),
}).superRefine((v, ctx) => {
  if (v.kind === 'competes') {
    for (const key of ['role', 'criticality', 'segment'] as const) {
      if (v[key] != null) ctx.addIssue({ code: 'custom', path: [key], message: MESSAGES.relationCompetesField })
    }
  }
  const from = v.from as Record<string, unknown> | undefined
  const to = v.to as Record<string, unknown> | undefined
  if (!from || !to) return
  if (from.newCompany !== undefined && to.newCompany !== undefined) {
    ctx.addIssue({ code: 'custom', path: ['to'], message: MESSAGES.relationTwoNew })
  } else if (sameRef(from, to)) {
    ctx.addIssue({ code: 'custom', path: ['to'], message: MESSAGES.relationSelf })
  }
})
export type RelationInput = {
  kind: RelationKind
  from: PartyRef
  to: PartyRef
  role?: string | null
  criticality?: Criticality | null
  segment?: Segment | null
  note?: string | null
}

/** `null` clears a field; at least one field. */
export const RelationPatch = strict({
  role: Role.nullable().optional(),
  criticality: CriticalityField.nullable().optional(),
  segment: SegmentField.nullable().optional(),
  note: Note.nullable().optional(),
}).superRefine(atLeastOne)
export type RelationPatch = z.output<typeof RelationPatch>

export const OutsideCompanyPatch = strict({
  name: Name.optional(),
  tickerText: TickerText.nullable().optional(),
  note: Note.nullable().optional(),
}).superRefine(atLeastOne)
export type OutsideCompanyPatch = z.output<typeof OutsideCompanyPatch>

export const WatchPointText = cleaned(1, RELATION_LIMITS.watchPointMax, MESSAGES.watchPointLength)
export const WatchPointInput = strict({ text: WatchPointText })
export type WatchPointInput = z.output<typeof WatchPointInput>

// ---- Read shapes (the API's answers) ----

export interface StockParty {
  type: 'stock'
  id: string
  market: string
  ticker: string
  name: string
  held: boolean
}
export interface CompanyParty {
  type: 'company'
  id: string
  name: string
  tickerText: string | null
  note: string | null
}
export type Party = StockParty | CompanyParty

export interface Relation {
  id: string
  kind: RelationKind
  fromId: string
  toId: string
  role: string | null
  criticality: Criticality | null
  segment: Segment | null
  note: string | null
  createdAt: string
  updatedAt: string
}

export interface WatchPoint {
  id: string
  text: string
  order: number
  createdAt: string
  updatedAt: string
}

export interface StockRelationsRead {
  parties: Record<string, Party>
  relations: Relation[]
  watchPoints: WatchPoint[]
}

// ---- Undo snapshot ----

const iso = z.iso.datetime({ offset: true })
const SnapshotCompany = strict({
  id: z.uuid(),
  name: z.string(),
  tickerText: z.string().nullable(),
  note: z.string().nullable(),
  createdAt: iso,
  updatedAt: iso,
})
const SnapshotRelation = strict({
  id: z.uuid(),
  kind: oneOfKeys(RELATION_KINDS),
  fromId: z.uuid(),
  toId: z.uuid(),
  role: z.string().nullable(),
  criticality: CriticalityField.nullable(),
  segment: SegmentField.nullable(),
  note: z.string().nullable(),
  createdAt: iso,
  updatedAt: iso,
})
/** What DELETE /relations/{id} answers: the relation and whatever the sweep removed. */
export const RelationRestore = strict({
  snapshot: strict({
    relations: z.array(SnapshotRelation).max(RELATION_LIMITS.relationsPerUser),
    companies: z.array(SnapshotCompany).max(RELATION_LIMITS.companiesPerUser),
  }),
})
export type RelationRestore = z.output<typeof RelationRestore>

// ---- Grouping (FR-303, FR-306) ----

export interface RelationEntry {
  party: Party
  relation: Relation
}
export interface CustomerGroup {
  segment: Segment | null
  entries: RelationEntry[]
}
export interface Tier2Entry {
  party: Party
  /** The direct suppliers it reaches this stock through, by name. */
  via: Party[]
  /** The supplies relation to each `via`, in the same order. */
  relations: Relation[]
}
export interface GroupedRelations {
  suppliers: RelationEntry[]
  customers: CustomerGroup[]
  competitors: RelationEntry[]
  tier2: Tier2Entry[]
  counts: { suppliers: number; customers: number; competitors: number; tier2: number }
}

const criticalityRank = (c: Criticality | null) => (c === null ? CRITICALITIES.length : CRITICALITIES.indexOf(c))
const segmentRank = (s: Segment | null) => (s === null ? SEGMENTS.length : SEGMENTS.indexOf(s))

const byName = <T extends { party: Party }>(a: T, b: T) =>
  compare(a.party.name, b.party.name) || compare(a.party.id, b.party.id)

export function groupStockRelations(stockId: string, read: StockRelationsRead): GroupedRelations {
  const { parties, relations } = read
  const entry = (relation: Relation, otherId: string): RelationEntry | null => {
    const party = parties[otherId]
    return party ? { party, relation } : null
  }
  const present = (e: RelationEntry | null): e is RelationEntry => e !== null

  const suppliers = relations
    .filter((r) => r.kind === 'supplies' && r.toId === stockId)
    .map((r) => entry(r, r.fromId))
    .filter(present)
    .sort((a, b) => criticalityRank(a.relation.criticality) - criticalityRank(b.relation.criticality) || byName(a, b))

  const customerEntries = relations
    .filter((r) => r.kind === 'supplies' && r.fromId === stockId)
    .map((r) => entry(r, r.toId))
    .filter(present)
  const customers: CustomerGroup[] = []
  for (const e of customerEntries.sort(
    (a, b) => segmentRank(a.relation.segment) - segmentRank(b.relation.segment) || byName(a, b),
  )) {
    const last = customers[customers.length - 1]
    if (last && last.segment === e.relation.segment) last.entries.push(e)
    else customers.push({ segment: e.relation.segment, entries: [e] })
  }

  const competitors = relations
    .filter((r) => r.kind === 'competes' && (r.fromId === stockId || r.toId === stockId))
    .map((r) => entry(r, r.fromId === stockId ? r.toId : r.fromId))
    .filter(present)
    .sort(byName)

  // Two hops only: a party that supplies a direct supplier and does not supply this stock itself.
  const direct = new Map(suppliers.map((s) => [s.party.id, s.party]))
  const reached = new Map<string, Tier2Entry>()
  for (const r of relations) {
    if (r.kind !== 'supplies' || r.fromId === stockId) continue
    const via = direct.get(r.toId)
    const party = parties[r.fromId]
    if (!via || !party || direct.has(r.fromId)) continue
    const item = reached.get(party.id) ?? { party, via: [], relations: [] }
    item.via.push(via)
    item.relations.push(r)
    reached.set(party.id, item)
  }
  const tier2: Tier2Entry[] = [...reached.values()].map((item) => {
    const pairs = item.via.map((via, i) => ({ via, relation: item.relations[i] as Relation }))
    pairs.sort((x, y) => compare(x.via.name, y.via.name) || compare(x.via.id, y.via.id))
    return { party: item.party, via: pairs.map((x) => x.via), relations: pairs.map((x) => x.relation) }
  })
  tier2.sort(byName)

  return {
    suppliers,
    customers,
    competitors,
    tier2,
    counts: {
      suppliers: suppliers.length,
      customers: customerEntries.length,
      competitors: competitors.length,
      tier2: tier2.length,
    },
  }
}

// ---- Chains page (FR-310, FR-312) ----

export interface ChainRelationsResult<T> {
  /** Relations whose two ends are both stocks in view. */
  drawn: T[]
  /** Relations of stocks in view that lead out of the view, plus their relations with outside companies. */
  leaveChain: number
  /** Drawn relation counts per stock; stocks with none are absent. */
  countsByStock: Record<string, { suppliers: number; customers: number; competitors: number }>
}

export function chainRelations<T extends { kind: RelationKind; fromId: string; toId: string }>(
  relations: readonly T[],
  stockIds: readonly string[],
  outsideCounts: Readonly<Record<string, number>>,
): ChainRelationsResult<T> {
  const inView = new Set(stockIds)
  const drawn: T[] = []
  const countsByStock: ChainRelationsResult<T>['countsByStock'] = {}
  const bump = (id: string, key: 'suppliers' | 'customers' | 'competitors') => {
    const counts = (countsByStock[id] ??= { suppliers: 0, customers: 0, competitors: 0 })
    counts[key] += 1
  }
  let leaveChain = 0
  for (const r of relations) {
    const from = inView.has(r.fromId)
    const to = inView.has(r.toId)
    if (from && to) {
      drawn.push(r)
      if (r.kind === 'supplies') {
        bump(r.fromId, 'customers')
        bump(r.toId, 'suppliers')
      } else {
        bump(r.fromId, 'competitors')
        bump(r.toId, 'competitors')
      }
    } else if (from || to) {
      leaveChain += 1
    }
  }
  for (const id of inView) leaveChain += outsideCounts[id] ?? 0
  return { drawn, leaveChain, countsByStock }
}

// ---- Backup rows (format version 4) ----

const text = z.string().nullable()
export const BackupOutsideCompany = strict({
  id: z.uuid(),
  name: z.string(),
  tickerText: text,
  note: text,
  createdAt: iso,
  updatedAt: iso,
})
export const BackupRelation = strict({
  id: z.uuid(),
  kind: z.enum(RELATION_KINDS),
  fromId: z.uuid(),
  toId: z.uuid(),
  role: text,
  criticality: z.enum(CRITICALITIES).nullable(),
  segment: z.enum(SEGMENTS).nullable(),
  note: text,
  createdAt: iso,
  updatedAt: iso,
})
export const BackupWatchPoint = strict({
  id: z.uuid(),
  stockId: z.uuid(),
  text: z.string(),
  order: z.number().int().min(0),
  createdAt: iso,
  updatedAt: iso,
})
