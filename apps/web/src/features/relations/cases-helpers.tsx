import { within } from '@testing-library/react'
import { makeList, makeStock } from '@/test/stock-fixtures'
import type { Criticality, Party, Relation, Segment } from './types'

/** Shared fixtures of the relations component cases: the NVDA page, its parties and relations, and the routes it reads. */
export const nvda = makeStock({ ticker: 'NVDA', name: 'NVIDIA Corporation', gicsSector: 'Information Technology', listIds: [] })
export const STAMP = '2026-12-04T00:00:00.000Z'

let n = 0
export const company = (name: string, tickerText: string | null = null): Party => ({ type: 'company', id: `c-${name}`, name, tickerText, note: null })
export const stockParty = (ticker: string, name = ticker, held = false): Party => ({ type: 'stock', id: `s-${ticker}`, market: 'US', ticker, name, held })
export const rel = (
  from: { id: string },
  to: { id: string },
  extra: { kind?: 'supplies' | 'competes'; criticality?: Criticality; segment?: Segment; role?: string; note?: string } = {},
): Relation => ({
  id: `r-${n++}`,
  kind: extra.kind ?? 'supplies',
  fromId: from.id,
  toId: to.id,
  role: extra.role ?? null,
  criticality: extra.criticality ?? null,
  segment: extra.segment ?? null,
  note: extra.note ?? null,
  createdAt: STAMP,
  updatedAt: STAMP,
})
export const self = { id: nvda.id }
export const read = (parties: Party[], relations: Relation[]) => ({
  parties: Object.fromEntries(parties.map((p) => [p.id, p])),
  relations,
  watchPoints: [],
})

/** The NVDA dataset of TC-U-1506 plus ASML as a tier-2 supplier through TSMC and Samsung Electronics. */
export function dataset() {
  const [tsmc, mu, fab, wis, samsung, asml] = ['TSMC', 'MU', 'Fabrinet', 'Wistron', 'Samsung Electronics', 'ASML'].map((x) => company(x)) as [Party, Party, Party, Party, Party, Party]
  const [msft, smci, tesla, amd] = [stockParty('MSFT', 'Microsoft'), stockParty('SMCI', 'Super Micro'), stockParty('TSLA', 'Tesla'), stockParty('AMD', 'Advanced Micro Devices', true)]
  const parties = [tsmc, mu, fab, wis, samsung, asml, msft, smci, tesla, amd]
  const relations = [
    rel(tsmc, self, { criticality: 'very_high', role: 'Wafers + CoWoS' }),
    rel(mu, self, { criticality: 'high' }),
    rel(fab, self, { criticality: 'medium' }),
    rel(wis, self),
    rel(samsung, self, { criticality: 'high' }),
    rel(self, msft, { segment: 'hyperscaler' }),
    rel(self, smci, { segment: 'oem_channel' }),
    rel(self, tesla),
    rel(amd, self, { kind: 'competes' }),
    rel(asml, tsmc, { note: 'Sells EUV machines' }),
    rel(asml, samsung),
  ]
  return { parties, relations, tsmc, msft }
}

export const base = (extra: Record<string, unknown> = {}) => ({
  'GET /lists': { items: [makeList('core', 'Core')] },
  'GET /stocks': { items: [nvda] },
  [`GET /stocks/${nvda.id}`]: nvda,
  [`GET /stocks/${nvda.id}/theses`]: { items: [] },
  ...extra,
})
export const section = () => document.querySelector('[data-relations-section]') as HTMLElement
export const entryOf = (name: string) => within(section()).getByText(name).closest('li') as HTMLElement

