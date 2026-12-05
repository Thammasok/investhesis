import { RELATION_LIMITS, RelationInput, SEGMENTS, WatchPointText, companyKey } from './relations.ts'
import type { Criticality, RelationKind, Segment } from './relations.ts'
import { TICKER_PATTERN, normaliseTicker } from './vocabulary.ts'

export type PasteSection = 'suppliers' | 'customers' | 'channel' | 'competitors' | 'tier2'

export interface PasteEntry {
  /** Position in the paste, counting entries of every section in file order. */
  index: number
  section: PasteSection
  kind: RelationKind
  /** Which end of the relation the entry is; the other end is this stock (tier-2: a chosen supplier). */
  end: 'from' | 'to'
  name: string
  tickerText: string | null
  role: string | null
  criticality: Criticality | null
  segment: Segment | null
  note: string | null
  /** The `relation` text of a tier-2 or competitor entry, used to guess which suppliers it reaches. */
  relationText: string | null
  errors: { path: string; message: string }[]
}

export type PasteError =
  | { code: 'tooLarge'; message: string }
  | { code: 'tooManyEntries'; message: string }
  | { code: 'notObject'; message: string }
  | { code: 'invalidJson'; line: number; column: number; message: string }

export type PasteResult =
  | {
      entries: PasteEntry[]
      watchPoints: string[]
      focalTicker: string | null
      /** Unknown keys, each named once. */
      ignored: string[]
      problems: { path: string; message: string }[]
    }
  | { error: PasteError }

const SECTIONS: { key: string; section: PasteSection; kind: RelationKind; end: 'from' | 'to' }[] = [
  { key: 'suppliers', section: 'suppliers', kind: 'supplies', end: 'from' },
  { key: 'tier2_suppliers', section: 'tier2', kind: 'supplies', end: 'from' },
  { key: 'customers', section: 'customers', kind: 'supplies', end: 'to' },
  { key: 'channel_partners_server_oem', section: 'channel', kind: 'supplies', end: 'to' },
  { key: 'competitors_or_substitutes', section: 'competitors', kind: 'competes', end: 'to' },
]
const TOP_KEYS = ['focal', 'edges_to_watch', ...SECTIONS.map((s) => s.key)]
const ENTRY_KEYS = ['name', 'ticker', 'role', 'criticality', 'type', 'note', 'relation']

const DUMMY_ID = '00000000-0000-4000-8000-000000000000'

const bytes = (s: string) => new TextEncoder().encode(s).length

/** Line and column of a JSON.parse failure, from whichever message the engine gives. */
function jsonPosition(text: string, error: unknown): { line: number; column: number } {
  const message = error instanceof Error ? error.message : ''
  const lc = /line (\d+) column (\d+)/.exec(message)
  if (lc) return { line: Number(lc[1]), column: Number(lc[2]) }
  const pos = /position (\d+)/.exec(message)
  if (pos) {
    const before = text.slice(0, Number(pos[1]))
    const lines = before.split('\n')
    return { line: lines.length, column: (lines[lines.length - 1] as string).length + 1 }
  }
  return { line: 1, column: 1 }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const asText = (v: unknown) => (typeof v === 'string' ? v : undefined)
const keyOf = (s: string) => s.trim().toLowerCase().replace(/[\s-]+/g, '_')

function mapEntry(
  raw: unknown,
  index: number,
  spec: (typeof SECTIONS)[number],
  ignored: Set<string>,
): PasteEntry {
  const entry: PasteEntry = {
    index,
    section: spec.section,
    kind: spec.kind,
    end: spec.end,
    name: '',
    tickerText: null,
    role: null,
    criticality: null,
    segment: null,
    note: null,
    relationText: null,
    errors: [],
  }
  if (!isRecord(raw)) {
    entry.errors.push({ path: 'name', message: 'is required' })
    return entry
  }
  for (const k of Object.keys(raw)) if (!ENTRY_KEYS.includes(k)) ignored.add(k)

  const supplies = spec.kind === 'supplies'
  const criticalityText = asText(raw.criticality)
  const typeText = asText(raw.type)?.trim() || undefined
  const relationText = asText(raw.relation)?.trim() || null
  let segment: string | undefined
  let note = asText(raw.note)
  if (spec.section === 'channel') segment = 'oem_channel'
  else if (spec.section === 'customers' && typeText) {
    const k = keyOf(typeText)
    if ((SEGMENTS as readonly string[]).includes(k)) segment = k
    else {
      segment = 'other'
      note = `type: ${typeText}${note?.trim() ? `\n${note}` : ''}`
    }
  }
  if (spec.section === 'competitors' || spec.section === 'tier2') note = relationText ?? note
  entry.relationText = relationText

  // The relation schema is the one rule set: validate through it and read the cleaned values back.
  const party = { newCompany: { name: raw.name, tickerText: raw.ticker ?? null } }
  const input = {
    kind: spec.kind,
    from: spec.end === 'from' ? party : { stockId: DUMMY_ID },
    to: spec.end === 'to' ? party : spec.section === 'tier2' ? { companyId: DUMMY_ID } : { stockId: DUMMY_ID },
    ...(supplies
      ? {
          role: raw.role ?? undefined,
          criticality: criticalityText === undefined ? raw.criticality : keyOf(criticalityText),
          segment,
        }
      : {}),
    note: note ?? undefined,
  }
  const parsed = RelationInput.safeParse(input)
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.includes('name') ? 'name' : issue.path.includes('tickerText') ? 'tickerText' : String(issue.path[0] ?? 'name')
      entry.errors.push({ path, message: issue.message })
    }
    return entry
  }
  const data = parsed.data
  const ref = (spec.end === 'from' ? data.from : data.to) as { newCompany: { name: string; tickerText?: string | null } }
  entry.name = ref.newCompany.name
  entry.tickerText = ref.newCompany.tickerText ?? null
  entry.role = data.role ?? null
  entry.criticality = data.criticality ?? null
  entry.segment = data.segment ?? null
  entry.note = data.note ?? null
  return entry
}

function watchPointText(raw: unknown): string | undefined {
  if (typeof raw === 'string') return raw
  if (isRecord(raw)) for (const k of ['text', 'edge', 'name', 'description']) if (typeof raw[k] === 'string') return raw[k]
  return undefined
}

/** Reads the owner's research block (FR-313). Pure; runs in the browser and in Node. */
export function parsePaste(text: string): PasteResult {
  if (bytes(text) > RELATION_LIMITS.pasteBytes) {
    return { error: { code: 'tooLarge', message: 'The text is larger than 100 KB.' } }
  }
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (e) {
    return { error: { code: 'invalidJson', ...jsonPosition(text, e), message: 'This is not valid JSON.' } }
  }
  if (!isRecord(json)) return { error: { code: 'notObject', message: 'The text must be a JSON object.' } }

  const ignored = new Set<string>()
  const problems: { path: string; message: string }[] = []
  for (const k of Object.keys(json)) if (!TOP_KEYS.includes(k)) ignored.add(k)

  const lists = SECTIONS.map((spec) => {
    const value = json[spec.key]
    if (value === undefined || value === null) return { spec, items: [] as unknown[] }
    if (!Array.isArray(value)) {
      problems.push({ path: spec.key, message: 'must be a list' })
      return { spec, items: [] as unknown[] }
    }
    return { spec, items: value as unknown[] }
  })
  const total = lists.reduce((n, l) => n + l.items.length, 0)
  if (total > RELATION_LIMITS.pasteEntries) {
    return { error: { code: 'tooManyEntries', message: 'The text has more than 200 entries.' } }
  }

  const entries: PasteEntry[] = []
  for (const { spec, items } of lists) for (const raw of items) entries.push(mapEntry(raw, entries.length, spec, ignored))

  const watchPoints: string[] = []
  const edges = json.edges_to_watch
  if (edges !== undefined && edges !== null) {
    if (!Array.isArray(edges)) problems.push({ path: 'edges_to_watch', message: 'must be a list' })
    else {
      edges.forEach((raw, i) => {
        const parsed = WatchPointText.safeParse(watchPointText(raw))
        if (parsed.success) watchPoints.push(parsed.data)
        else problems.push({ path: `edges_to_watch.${i}`, message: parsed.error.issues[0]?.message ?? 'is not valid' })
      })
    }
  }

  const focal = isRecord(json.focal) ? json.focal.ticker : json.focal
  const focalTicker = typeof focal === 'string' ? (tickerParts(focal)[0]?.ticker ?? null) : null

  return { entries, watchPoints, focalTicker, ignored: [...ignored], problems }
}

// ---- Tickers and matching (FR-314) ----

export interface TickerPart {
  ticker: string
  /** `TH` for a `.BK` suffix (removed from `ticker`), otherwise null. */
  market: 'TH' | null
}

/** Splits on `/`, `,` and spaces, normalises, reads `.BK`, and drops parts that cannot be a ticker. */
export function tickerParts(text: string | null | undefined): TickerPart[] {
  if (!text) return []
  const parts: TickerPart[] = []
  for (const piece of text.split(/[/,\s]+/)) {
    let ticker = normaliseTicker(piece)
    let market: 'TH' | null = null
    if (ticker.endsWith('.BK')) {
      ticker = ticker.slice(0, -3)
      market = 'TH'
    }
    if (TICKER_PATTERN.test(ticker)) parts.push({ ticker, market })
  }
  return parts
}

export interface MatchStock {
  id: string
  market: string
  ticker: string
  name: string
}
export interface MatchCompany {
  id: string
  name: string
  tickerText: string | null
}
export type Match =
  | { kind: 'stock'; stock: MatchStock }
  | { kind: 'ambiguous'; candidates: MatchStock[] }
  | { kind: 'company'; company: MatchCompany }
  | { kind: 'new' }

export function matchEntry(
  entry: { name: string; tickerText: string | null },
  stocks: readonly MatchStock[],
  companies: readonly MatchCompany[],
): Match {
  const parts = tickerParts(entry.tickerText)
  const hits = stocks.filter((s) => parts.some((p) => p.ticker === s.ticker && (p.market === null || p.market === s.market)))
  if (hits.length === 1) return { kind: 'stock', stock: hits[0] as MatchStock }
  if (hits.length > 1) return { kind: 'ambiguous', candidates: hits }

  const key = companyKey(entry.name)
  const byName = companies.find((c) => companyKey(c.name) === key)
  if (byName) return { kind: 'company', company: byName }
  const byTicker = companies.find((c) => tickerParts(c.tickerText).some((cp) => parts.some((p) => p.ticker === cp.ticker)))
  return byTicker ? { kind: 'company', company: byTicker } : { kind: 'new' }
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Suppliers whose whole name or a ticker part stands alone in the entry's relation text (OQ-304). */
export function guessTier2<S extends { name: string; tickerText: string | null }>(
  entry: { relationText: string | null },
  suppliers: readonly S[],
): S[] {
  const text = (entry.relationText ?? '').toUpperCase()
  if (!text) return []
  const found = (word: string) => new RegExp(`(?<![A-Z0-9])${escapeRe(word.toUpperCase())}(?![A-Z0-9])`).test(text)
  return suppliers.filter((s) => found(s.name.trim()) || tickerParts(s.tickerText).some((p) => found(p.ticker)))
}
