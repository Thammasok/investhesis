import { parseDecimal } from '@investhesis/domain'
import { pagePairs, readPage } from '@/components/data-table/page-address'
import { pageNoteText } from '@/components/data-table/page-note'
import { i18n } from '@/i18n/i18n'
import type { CombinedRow } from './overview-model'

export const COMBINED_SORTS = ['ticker', 'name', 'market', 'shares', 'averageCost', 'costOwn', 'costThb', 'weight'] as const
export type CombinedSort = (typeof COMBINED_SORTS)[number]
export type CombinedSortState = { column: CombinedSort; direction: 'asc' | 'desc' }
/** Biggest cost first; not written to the address. */
export const DEFAULT_COMBINED_SORT: CombinedSortState = { column: 'costThb', direction: 'desc' }

const TEXT: readonly CombinedSort[] = ['ticker', 'name', 'market']
/** Text starts ascending, numbers descending (ADR-006). */
export const defaultCombinedDirection = (column: CombinedSort): 'asc' | 'desc' => (TEXT.includes(column) ? 'asc' : 'desc')

export function nextCombinedSort(current: CombinedSortState, column: CombinedSort): CombinedSortState {
  if (current.column === column) return { column, direction: current.direction === 'asc' ? 'desc' : 'asc' }
  return { column, direction: defaultCombinedDirection(column) }
}

const cmp = (a: bigint | number, b: bigint | number) => (a < b ? -1 : a > b ? 1 : 0)

/**
 * Locale-independent text order: by code point, so the order is the same in Thai and English and in every browser
 * (canonical data does not change with the UI language). `<` on strings compares UTF-16 units and would put an astral
 * character before a later BMP one.
 */
export function cmpText(a: string, b: string): number {
  const x = Array.from(a)
  const y = Array.from(b)
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = (x[i] as string).codePointAt(0)! - (y[i] as string).codePointAt(0)!
    if (d !== 0) return d < 0 ? -1 : 1
  }
  return cmp(x.length, y.length)
}

const dec = (text: string, scale: number) => parseDecimal(text, scale) ?? 0n

/**
 * Sorts the rows. Null Cost THB and Weight (USD without a rate) sort last in both directions; ties break by ticker
 * ascending. Average cost and Cost (own currency) are not comparable across currencies, so USD and THB rows sort as
 * two groups (USD first when ascending) and by exact decimal inside each (R-5).
 */
export function sortCombined(rows: readonly CombinedRow[], sort: CombinedSortState): CombinedRow[] {
  const sign = sort.direction === 'asc' ? 1 : -1
  const byTicker = (a: CombinedRow, b: CombinedRow) => cmpText(a.stock.ticker, b.stock.ticker)
  return [...rows].sort((a, b) => {
    let c = 0
    switch (sort.column) {
      case 'ticker':
        return sign * byTicker(a, b)
      case 'name':
        c = sign * cmpText(a.stock.name, b.stock.name)
        break
      case 'market':
        c = sign * cmpText(a.stock.market, b.stock.market)
        break
      case 'shares':
        c = sign * cmp(dec(a.shares, 4), dec(b.shares, 4))
        break
      case 'averageCost':
      case 'costOwn': {
        const text = (r: CombinedRow) => (sort.column === 'costOwn' ? dec(r.costOwn, 2) : dec(r.averageCost, 4))
        c = sign * (cmp(a.currency === 'USD' ? 0 : 1, b.currency === 'USD' ? 0 : 1) || cmp(text(a), text(b)))
        break
      }
      case 'costThb':
      case 'weight': {
        const known = (r: CombinedRow) => (sort.column === 'costThb' ? r.costThb : r.weight === null ? null : dec(r.weight, 1))
        const x = known(a)
        const y = known(b)
        if (x === null || y === null) {
          if (x === y) break
          return x === null ? 1 : -1
        }
        c = sign * cmp(x, y)
        break
      }
    }
    return c || byTicker(a, b) || cmpText(a.stock.id, b.stock.id)
  })
}

export type CombinedView = { sort: CombinedSortState; /** 1-based. */ page: number; notes: string[] }

/** `sort`, `dir` and `page` of `/portfolios`; other parameters are none of this table's business. Bad parts are notes. */
export function readCombinedView(params: URLSearchParams): CombinedView {
  const notes: string[] = []
  let column = DEFAULT_COMBINED_SORT.column
  const sorts = params.getAll('sort')
  if (sorts.length > 1) notes.push(i18n.t('filters:notes.sortTwice'))
  else if (sorts.length === 1) {
    const found = COMBINED_SORTS.find((c) => c === sorts[0])
    if (found) column = found
    else notes.push(i18n.t('filters:notes.badSort', { raw: sorts[0] ?? '' }))
  }
  let direction = defaultCombinedDirection(column)
  const dirs = params.getAll('dir')
  if (dirs.length > 1) notes.push(i18n.t('filters:notes.dirTwice'))
  else if (dirs.length === 1) {
    if (dirs[0] === 'asc' || dirs[0] === 'desc') direction = dirs[0]
    else notes.push(i18n.t('filters:notes.badDir', { raw: dirs[0] ?? '' }))
  }
  const page = readPage(params)
  if (page.note) notes.push(pageNoteText(page.note))
  return { sort: { column, direction }, page: page.page, notes }
}

/** The pairs for a sort and a page: the default column and each column's own direction are not written, nor page 1. */
export function combinedPairs(sort: CombinedSortState, page: number): [string, string][] {
  const pairs: [string, string][] = []
  if (sort.column !== DEFAULT_COMBINED_SORT.column) pairs.push(['sort', sort.column])
  if (sort.direction !== defaultCombinedDirection(sort.column)) pairs.push(['dir', sort.direction])
  pairs.push(...pagePairs(page))
  return pairs
}
