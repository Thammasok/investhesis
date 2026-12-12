import type { NoteSummary } from '@investhesis/domain'

/** What the address of `/notes` says: the search text and one stock id (`?q=&stock=`). The open note is the path. */
export type NotesView = { q: string; stock: string | null; notes: NotesNote[] }
/** A part of the address that was dropped; worded at render (`notes:page.<key>`) so it follows a language switch. */
export type NotesNote = 'badStock'

/** The longest search the API accepts (`GET /notes?q=`). */
export const SEARCH_MAX = 200

/**
 * Reads the address. `q` is trimmed; the first `stock` wins; a stock that is not in `known` (the stocks that have
 * notes, when the caller has them) is dropped with one note. The address itself is never rewritten.
 */
export function readNotesView(params: URLSearchParams, known?: readonly string[]): NotesView {
  const q = [...(params.get('q') ?? '').trim()].slice(0, SEARCH_MAX).join('')
  const wanted = params.getAll('stock')[0] ?? ''
  const notes: NotesNote[] = []
  let stock: string | null = wanted === '' ? null : wanted
  if (stock !== null && known && !known.includes(stock)) {
    stock = null
    notes.push('badStock')
  }
  return { q, stock, notes }
}

/** The query string (no `?`) after a change: `q` is trimmed and removed when empty, `stock` is `null` to clear. Other names are kept. */
export function notesSearch(params: URLSearchParams, change: { q?: string; stock?: string | null }): string {
  const next = new URLSearchParams(params)
  if (change.q !== undefined) {
    const q = change.q.trim()
    if (q === '') next.delete('q')
    else next.set('q', q)
  }
  if (change.stock !== undefined) {
    next.delete('stock')
    if (change.stock !== null && change.stock !== '') next.set('stock', change.stock)
  }
  return next.toString()
}

export type StockOption = { id: string; ticker: string; name: string; count: number }

/** The stocks that have notes, by ticker, with their counts (the Stock select's options). */
export function stockOptions(items: readonly NoteSummary[]): StockOption[] {
  const byId = new Map<string, StockOption>()
  for (const n of items) {
    const found = byId.get(n.stockId)
    if (found) found.count += 1
    else byId.set(n.stockId, { id: n.stockId, ticker: n.stock.ticker, name: n.stock.name, count: 1 })
  }
  return [...byId.values()].sort((a, b) => (a.ticker < b.ticker ? -1 : a.ticker > b.ticker ? 1 : a.id < b.id ? -1 : 1))
}

/** The same query for the links of the list and the Back link: only `q` and `stock` travel. */
export const keptSearch = (params: URLSearchParams): string => {
  const kept = new URLSearchParams()
  const q = params.get('q')
  const stock = params.getAll('stock')[0]
  if (q) kept.set('q', q)
  if (stock) kept.set('stock', stock)
  const text = kept.toString()
  return text === '' ? '' : `?${text}`
}
