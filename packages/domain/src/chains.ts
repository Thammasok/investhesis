import { z } from 'zod'
import { VALUE_SCALE, valueAtCost } from './concentration.ts'
import type { GroupableStock } from './concentration.ts'
import { formatDecimal, percentOneDecimal } from './decimal.ts'
import { fields, oneOf } from './fields.ts'
import { foldText } from './filters.ts'
import { MESSAGES } from './messages.ts'
import { rejectUnknownKeys } from './reject-unknown.ts'
import { charLength } from './vocabulary.ts'

/** Chain names match when they differ only in case or surrounding spaces. */
export const chainKey = (name: string): string => foldText(name.trim())

export const CHAIN_AREAS = ['Upstream', 'Midstream', 'Downstream', 'Integrated', 'NoPosition'] as const
export type ChainArea = (typeof CHAIN_AREAS)[number]

export type ChainStockInput = GroupableStock & { ticker: string; name: string; createdAt: string }

export interface ChainAreaStock {
  id: string
  held: boolean
  value: string | null
}

export interface ChainAreaGroup {
  position: ChainArea
  stocks: ChainAreaStock[]
  count: number
  held: number
  /** THB, two decimals. */
  value: string
  /** Of the chain's value, one decimal; null when the chain value is 0. */
  valueShare: string | null
}

export interface Chain {
  id: string
  key: string
  title: string
  description: string | null
  order: number
  count: number
  held: number
  value: string
  leftOut: { noAmount: number; needsRate: number }
  areas: ChainAreaGroup[]
}

export interface ChainsResult {
  chains: Chain[]
  noChainIds: string[]
  needsRate: boolean
  /** Chains with no stock in view that are left out because the view is narrowed (0 when not narrowed). */
  hiddenEmpty: number
}

/** A chain of the investor's list, in order. */
export interface ChainListItem {
  id: string
  name: string
  description: string | null
  order: number
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

const areaOf = (position: string | null): ChainArea =>
  position === 'Upstream' || position === 'Midstream' || position === 'Downstream' || position === 'Integrated'
    ? position
    : 'NoPosition'

interface Entry {
  stock: ChainStockInput
  position: string | null
  value: bigint | null
  reason: 'not-held' | 'no-amount' | 'needs-rate' | null
}

/**
 * Groups the stocks in view by the investor's chains (a stock in two chains counts in each). The result
 * follows the list order. A chain with no stock in view is returned with empty areas, or, when `narrowed`,
 * left out and counted in `hiddenEmpty`.
 */
export function groupChains(args: {
  chains: readonly ChainListItem[]
  stocks: readonly ChainStockInput[]
  usdThbRate: string | null
  narrowed: boolean
}): ChainsResult {
  const noChainIds: string[] = []
  const byId = new Map<string, Entry[]>()
  let needsRate = false
  const known = new Set(args.chains.map((c) => c.id))

  for (const stock of args.stocks) {
    const memberships = stock.chains.filter((m) => known.has(m.chainId))
    if (memberships.length === 0) {
      noChainIds.push(stock.id)
      continue
    }
    const result = valueAtCost(stock.holding, args.usdThbRate)
    if ('reason' in result && result.reason === 'needs-rate') needsRate = true
    for (const m of memberships) {
      const entries = byId.get(m.chainId) ?? []
      entries.push({
        stock,
        position: m.position,
        value: 'value' in result ? result.value : null,
        reason: 'reason' in result ? result.reason : null,
      })
      byId.set(m.chainId, entries)
    }
  }

  let hiddenEmpty = 0
  const chains: Chain[] = []
  for (const item of args.chains) {
    const entries = byId.get(item.id) ?? []
    if (entries.length === 0 && args.narrowed) {
      hiddenEmpty += 1
      continue
    }
    const chainValue = entries.reduce((sum, e) => sum + (e.value ?? 0n), 0n)

    const lanes: Record<ChainArea, Entry[]> = { Upstream: [], Midstream: [], Downstream: [], Integrated: [], NoPosition: [] }
    for (const e of entries) lanes[areaOf(e.position)].push(e)

    const areas = CHAIN_AREAS.filter(
      (a) => a === 'Upstream' || a === 'Midstream' || a === 'Downstream' || lanes[a].length > 0,
    ).map((position): ChainAreaGroup => {
      const members = lanes[position]
      const tier = (e: Entry) => (e.value !== null ? 0 : e.stock.holding ? 1 : 2)
      members.sort(
        (a, b) =>
          tier(a) - tier(b) ||
          (a.value !== null && b.value !== null && a.value !== b.value ? (a.value > b.value ? -1 : 1) : 0) ||
          compare(a.stock.ticker, b.stock.ticker),
      )
      const areaValue = members.reduce((sum, e) => sum + (e.value ?? 0n), 0n)
      return {
        position,
        stocks: members.map((e) => ({
          id: e.stock.id,
          held: e.stock.holding !== null,
          value: e.value === null ? null : formatDecimal(e.value, VALUE_SCALE, 2),
        })),
        count: members.length,
        held: members.filter((e) => e.stock.holding !== null).length,
        value: formatDecimal(areaValue, VALUE_SCALE, 2),
        valueShare: chainValue > 0n ? percentOneDecimal(areaValue, chainValue) : null,
      }
    })

    const heldCount = entries.filter((e) => e.stock.holding !== null).length
    const missing = (reason: Entry['reason']) => entries.filter((e) => e.reason === reason).length

    chains.push({
      id: item.id,
      key: chainKey(item.name),
      title: item.name,
      description: item.description,
      order: item.order,
      count: entries.length,
      held: heldCount,
      value: formatDecimal(chainValue, VALUE_SCALE, 2),
      leftOut: { noAmount: missing('no-amount'), needsRate: missing('needs-rate') },
      areas,
    })
  }
  return { chains, noChainIds, needsRate, hiddenEmpty }
}

// ---- Managed chains (value-chains v2.0) ----

export const CHAIN_POSITIONS = ['Upstream', 'Midstream', 'Downstream', 'Integrated'] as const
export type Position = (typeof CHAIN_POSITIONS)[number]

export const CHAIN_LIMITS = { chainsPerUser: 200, chainsPerStock: 20, descriptionMax: 500, addMax: 200 } as const

const hasNul = (s: string) => s.includes('\u0000')

/** The v1.0 value-chain name rule (trimmed, 1..60 code points) without NUL. */
export const ChainName = fields.valueChain.refine((s) => !hasNul(s), { error: MESSAGES.valueChainLength })

/** CRLF to LF, trimmed, 0..500 code points, empty becomes null, no NUL. */
export const ChainDescription = z
  .string({ error: () => MESSAGES.required })
  .transform((s) => s.replaceAll('\r\n', '\n').trim())
  .check((ctx) => {
    if (charLength(ctx.value) > CHAIN_LIMITS.descriptionMax || hasNul(ctx.value)) {
      ctx.issues.push({ code: 'custom', message: MESSAGES.chainDescriptionLength, input: ctx.value })
    }
  })
  .transform((s) => (s === '' ? null : s))

const PositionField = oneOf(CHAIN_POSITIONS).nullable()

/** A strict object: unknown keys fail with the key as the issue path. */
const strict = <T extends z.ZodRawShape>(shape: T) =>
  z.looseObject(shape).superRefine((v, ctx) => {
    rejectUnknownKeys(v, Object.keys(shape), ctx)
  })

export const ChainInput = strict({ name: ChainName, description: ChainDescription.nullish() })
export type ChainInput = z.output<typeof ChainInput>

export const ChainPatch = strict({
  name: ChainName.optional(),
  description: ChainDescription.nullable().optional(),
  merge: z.boolean().optional(),
}).superRefine((v, ctx) => {
  if (v.name === undefined && v.description === undefined) {
    ctx.addIssue({ code: 'custom', path: ['name'], message: MESSAGES.required })
  }
})
export type ChainPatch = z.output<typeof ChainPatch>

export const ChainMove = strict({ direction: z.enum(['up', 'down']) })
export type ChainMove = z.output<typeof ChainMove>

const stockIds = z
  .array(z.uuid(), { error: () => MESSAGES.required })
  .min(1, { error: MESSAGES.required })
  .max(CHAIN_LIMITS.addMax, { error: `at most ${CHAIN_LIMITS.addMax} stocks` })
  .refine((ids) => new Set(ids).size === ids.length, { error: MESSAGES.chainDuplicateRef })

export const ChainAddStocks = strict({ stockIds, position: PositionField })
export type ChainAddStocks = z.output<typeof ChainAddStocks>

export const ChainRemoveStocks = strict({ stockIds })
export type ChainRemoveStocks = z.output<typeof ChainRemoveStocks>

export const MembershipPatch = strict({ position: PositionField })
export type MembershipPatch = z.output<typeof MembershipPatch>

const iso = z.iso.datetime()
export const ChainRestore = strict({
  chain: strict({
    id: z.uuid(),
    name: ChainName,
    description: ChainDescription.nullable(),
    order: z.number().int().min(0),
    createdAt: iso,
  }),
  members: z.array(strict({ stockId: z.uuid(), position: PositionField, addedAt: iso })),
})
export type ChainRestore = z.output<typeof ChainRestore>

const chainRefShape = { chainId: z.uuid().optional(), name: ChainName.optional(), position: PositionField }

/** A chain by id or by name (exactly one of them), with a position. A bad part is reported at its own key. */
export const StockChainRef = strict(chainRefShape)
  .superRefine((v, ctx) => {
    const hasId = v.chainId !== undefined
    const hasName = v.name !== undefined
    if (hasId === hasName) {
      ctx.addIssue({ code: 'custom', path: [hasId ? 'name' : 'chainId'], message: hasId ? MESSAGES.chainRefBoth : MESSAGES.required })
    }
  })
  .transform((v) => v as { chainId: string; position: Position | null } | { name: string; position: Position | null })
export type StockChainRef = z.output<typeof StockChainRef>

/** 0..20 refs; no two refs may name the same chain (by id, or by `chainKey` of the name). */
export const StockChains = z
  .array(StockChainRef)
  .max(CHAIN_LIMITS.chainsPerStock, { error: MESSAGES.stockChainLimit })
  .superRefine((refs, ctx) => {
    const seen = new Set<string>()
    refs.forEach((ref, index) => {
      // An element that already failed (neither id nor name) is reported by its own issue.
      const key = 'chainId' in ref && ref.chainId !== undefined ? `id:${ref.chainId}` : 'name' in ref && typeof ref.name === 'string' ? `key:${chainKey(ref.name)}` : null
      if (key === null) return
      if (seen.has(key)) ctx.addIssue({ code: 'custom', path: [index], message: MESSAGES.chainDuplicateRef })
      seen.add(key)
    })
  })
export type StockChains = z.output<typeof StockChains>

/** What a stock carries in API responses, sorted by `order`. */
export interface StockChain {
  chainId: string
  name: string
  order: number
  position: Position | null
}

// ---- Cell format ----

export interface ChainCellRef {
  name: string
  position: Position | null
}

const positionOf = (text: string): { ok: true; position: Position | null } | { ok: false } => {
  const folded = text.toLowerCase()
  if (folded === 'none' || folded === '') return { ok: true, position: null }
  const hit = CHAIN_POSITIONS.find((p) => p.toLowerCase() === folded)
  return hit ? { ok: true, position: hit } : { ok: false }
}

/** `Name > Position; Name; Name > None`: the position follows the last `>`. */
export function parseChainCell(text: string): { refs: ChainCellRef[]; errors: string[] } {
  const refs: ChainCellRef[] = []
  const errors: string[] = []
  for (const raw of text.split(';')) {
    const part = raw.trim()
    if (part === '') continue
    const at = part.lastIndexOf('>')
    const name = (at < 0 ? part : part.slice(0, at)).trim()
    const tail = at < 0 ? '' : part.slice(at + 1).trim()
    if (name === '') {
      errors.push(MESSAGES.required)
      continue
    }
    const checked = ChainName.safeParse(name)
    if (!checked.success) {
      errors.push(checked.error.issues[0]?.message ?? MESSAGES.valueChainLength)
      continue
    }
    const parsed = positionOf(tail)
    if (!parsed.ok) {
      errors.push(MESSAGES.chainUnknownPosition(tail))
      continue
    }
    refs.push({ name, position: parsed.position })
  }
  return { refs, errors }
}

export function formatChainCell(chains: readonly ChainCellRef[]): string {
  return chains.map((c) => (c.position ? `${c.name} > ${c.position}` : c.name)).join('; ')
}

// ---- Edit decision ----

export interface ChainEditSubject {
  id: string
  name: string
  description: string | null
}

export interface ChainEditTarget extends ChainEditSubject {
  stockCount: number
  /** Member ids, when known (the API has the locked rows; the web has the loaded stocks). */
  stockIds?: readonly string[]
}

export type ChainEditDecision<T extends ChainEditTarget = ChainEditTarget> =
  | { kind: 'invalid' }
  | { kind: 'unchanged' }
  | { kind: 'edit' }
  | { kind: 'merge'; target: T; targetCount: number; overlap: number }

/**
 * What submitting `name` and `description` does to `chain`: a name that folds to another chain's key
 * is a merge, a case-only change or a new description is an edit, the same values are unchanged.
 */
export function decideEdit<T extends ChainEditTarget>(args: {
  chain: ChainEditSubject & { stockIds?: readonly string[] }
  name: string
  description: string | null
  chains: readonly T[]
}): ChainEditDecision<T> {
  const name = ChainName.safeParse(args.name)
  const description = args.description === null ? { success: true as const, data: null } : ChainDescription.safeParse(args.description)
  if (!name.success || !description.success) return { kind: 'invalid' }
  const key = chainKey(name.data)
  const other = args.chains.find((c) => c.id !== args.chain.id && chainKey(c.name) === key)
  if (other) {
    const mine = new Set(args.chain.stockIds ?? [])
    const overlap = (other.stockIds ?? []).filter((id) => mine.has(id)).length
    return { kind: 'merge', target: other, targetCount: other.stockCount, overlap }
  }
  if (name.data === args.chain.name && description.data === args.chain.description) return { kind: 'unchanged' }
  return { kind: 'edit' }
}
