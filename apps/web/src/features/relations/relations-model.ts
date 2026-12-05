import type { Criticality, Party, Relation, Segment } from './types'

/** The kind of relation, worded from the page stock's point of view. */
export type StockKind = 'supplier' | 'customer' | 'competitor'

export type PartyChoice =
  | { type: 'stock'; id: string; name: string }
  | { type: 'company'; id: string; name: string }
  | { type: 'new'; name: string }

export type RelationValues = {
  kind: StockKind
  party: PartyChoice | null
  tickerText: string
  role: string
  criticality: Criticality | ''
  segment: Segment | ''
  note: string
}

const refOf = (choice: PartyChoice, tickerText: string) =>
  choice.type === 'stock'
    ? { stockId: choice.id }
    : choice.type === 'company'
      ? { companyId: choice.id }
      : { newCompany: { name: choice.name, ...(tickerText.trim() ? { tickerText } : {}) } }

/** The `POST /relations` body: the page stock is one end, the chosen party the other (competes: the order is the API's). */
export function createBody(stockId: string, v: RelationValues & { party: PartyChoice }) {
  const other = refOf(v.party, v.tickerText)
  const self = { stockId }
  const supplies = v.kind !== 'competitor'
  return {
    kind: supplies ? 'supplies' : 'competes',
    from: v.kind === 'supplier' ? other : self,
    to: v.kind === 'supplier' ? self : other,
    ...(supplies && v.role.trim() ? { role: v.role } : {}),
    ...(supplies && v.criticality ? { criticality: v.criticality } : {}),
    ...(v.kind === 'customer' && v.segment ? { segment: v.segment } : {}),
    ...(v.note.trim() ? { note: v.note } : {}),
  }
}

/** Only the changed optional fields; `null` clears one. Competes has the note only. */
export function patchBody(original: Relation, v: Pick<RelationValues, 'role' | 'criticality' | 'segment' | 'note'>) {
  const clean = (s: string) => {
    const t = s.replaceAll('\r\n', '\n').trim()
    return t === '' ? null : t
  }
  const next = { role: clean(v.role), criticality: v.criticality || null, segment: v.segment || null, note: clean(v.note) }
  const keys = original.kind === 'competes' ? (['note'] as const) : (['role', 'criticality', 'segment', 'note'] as const)
  const body: Record<string, unknown> = {}
  for (const key of keys) if (next[key] !== original[key]) body[key] = next[key]
  return body
}

export const valuesOfRelation = (r: Relation): Pick<RelationValues, 'role' | 'criticality' | 'segment' | 'note'> => ({
  role: r.role ?? '',
  criticality: r.criticality ?? '',
  segment: r.segment ?? '',
  note: r.note ?? '',
})

/** What a delete or add toast calls the entry: "TSMC as a supplier". */
export const roleOf = (kind: StockKind | 'tier2') => kind

export const partyName = (party: Party) => party.name

/** Ticker line of a party: a stock's `US · MU`, a company's free text. */
export const tickerLine = (party: Party): string | null => (party.type === 'stock' ? `${party.market} · ${party.ticker}` : party.tickerText)

/** Case-insensitive match of a typed text against the party fields (cmdk's own fuzzy filter would match `pt` in `Microsoft`). */
export const partyMatches = (text: string, ...fields: (string | null | undefined)[]) => {
  const q = text.trim().toLocaleLowerCase()
  return q === '' || fields.some((f) => (f ?? '').toLocaleLowerCase().includes(q))
}

export const NOTE_LIMIT = 1000
export const ROLE_LIMIT = 200
export const NAME_LIMIT = 120
export const TICKER_LIMIT = 40

/** Cuts input at a limit in code points, as the chain dialog does (no `maxLength`, which counts UTF-16 units). */
export const cut = (value: string, limit: number) => {
  const chars = [...value]
  return chars.length <= limit ? value : chars.slice(0, limit).join('')
}
