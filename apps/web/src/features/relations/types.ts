import type { CompanyParty, Party, Relation, StockRelationsRead } from '@investhesis/domain'

export type { CompanyParty, Criticality, Party, Relation, Segment, StockRelationsRead } from '@investhesis/domain'

/** What `DELETE /relations/{id}` returns and Undo posts back. */
export type RelationSnapshot = {
  relations: Relation[]
  companies: { id: string; name: string; tickerText: string | null; note: string | null; createdAt: string; updatedAt: string }[]
}

/** `GET /stocks/{id}/relations`. */
export type StockRelations = StockRelationsRead

export type SavedStock = { id: string; market: string; ticker: string; name: string; holding?: unknown }

/** The reads the dialogs make on their own, bound to the API client by the stock page loader. */
export type RelationReads = {
  /** Saved stocks and outside companies, for the party combobox and the link picker. */
  readParties: () => Promise<{ stocks: SavedStock[]; companies: (CompanyParty & { relationCount: number })[] }>
  /** The figures of a link (`dryRun`), so the dialog can say what will move before it does. */
  previewLink: (companyId: string, stockId: string) => Promise<{ moved: number; merged: number; dropped: number }>
  /** The paste preview: parses and matches the text against the investor's data, writing nothing. */
  previewPaste: (stockId: string, text: string) => Promise<PastePreview>
}

export type PreviewParty =
  | { type: 'stock'; id: string; market: string; ticker: string; name: string }
  | { type: 'company'; id: string; name: string; tickerText: string | null }

export type PreviewEntry = {
  index: number
  section: 'suppliers' | 'tier2' | 'customers' | 'channel' | 'competitors'
  kind: 'supplies' | 'competes'
  end: 'from' | 'to'
  name: string
  tickerText: string | null
  role: string | null
  criticality: string | null
  segment: string | null
  note: string | null
  relationText: string | null
  outcome: 'stock' | 'ambiguous' | 'company' | 'new' | 'exists' | 'error'
  match?: PreviewParty
  candidates?: PreviewParty[]
  tier2Guess?: string[]
  errors?: { path: string; message: string }[]
}

/** `POST /stocks/{id}/relations/paste/preview`: nothing is written by it. */
export type PastePreview = {
  entries: PreviewEntry[]
  suppliers: { key: string; name: string; tickerText: string | null }[]
  watchPoints: string[]
  focalMismatch: boolean
  ignored: string[]
  problems: { path: string; message: string }[]
}

export type WatchPoint = StockRelationsRead['watchPoints'][number]

export type PartyEntry = { party: Party; relation: Relation }
