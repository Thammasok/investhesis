import type { ChainArea } from '@investhesis/domain'

/** What a lane entry and an area heading can do to a chain's stocks; the page owns the requests. */
export type StockActions = {
  /** No stock is saved at all: adding is disabled. */
  canAdd: boolean
  onAdd: (chain: { id: string; name: string }, area: ChainArea, button: HTMLButtonElement) => void
  onMove: (chain: { id: string; name: string }, stock: { id: string; ticker: string }, from: ChainArea, to: ChainArea) => void
  onRemove: (chain: { id: string; name: string }, stock: { id: string; ticker: string }, area: ChainArea) => void
}
