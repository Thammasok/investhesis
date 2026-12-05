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
}

export type PartyEntry = { party: Party; relation: Relation }
