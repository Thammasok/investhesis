import {
  CHAIN_POSITIONS,
  STOCK_FILTERS,
  type FilterKey,
  type FilterState,
  type StockFilter,
} from '@investhesis/domain'
import { i18n } from '@/i18n/i18n'
import { chainIdByName, type ChainRef } from './chain-names'
import { lensLabels, type LensName } from '@/i18n/labels'
import { loose, type AnyT } from '@/i18n/loose-t'
import { pagePairs, readPage } from '@/components/data-table/page-address'
import { pageNoteText } from '@/components/data-table/page-note'
import { DEFAULT_SORT, SORTABLE_COLUMNS, type SortColumn, type SortState } from '@/features/stocks/sort-stocks'

/** What the address asks for, after the fallbacks. `notes` has one entry per dropped part. */
export type AddressView = { state: FilterState; sort: SortState; /** 1-based; always 1 on a view without a table (`sort: false`). */ page: number; notes: string[] }

/** What a filter is called on screen: the lens name, or "Held" / "Exchange". */
export function filterLabel(key: FilterKey, t: AnyT = i18n.t): string {
  if (key === 'held' || key === 'favorite' || key === 'exchange' || key === 'portfolio') return loose(t)(`filters:labels.${key}`)
  return lensLabels(t).lensName(key as LensName)
}

const collator = new Intl.Collator('en')
const lower = (s: string) => s.toLocaleLowerCase('en')

export const EMPTY_FILTER_STATE: FilterState = { q: '', picks: new Map() }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * A chain value is an id (`valueChain=<id>`, `valueChainPosition=<id>:<position>`). Addresses written before
 * ids carry a chain name or key, or a bare position; a name that matches one of the investor's chains is read
 * as its id for this view (the address is not rewritten), anything else is a note.
 */
function readChainValue(filter: StockFilter, raw: string, chains: readonly ChainRef[], notes: string[]): string | null {
  const label = filterLabel(filter.key)
  if (filter.key === 'valueChainPosition') {
    const at = raw.lastIndexOf(':')
    if (at < 0) {
      notes.push(i18n.t('filters:notes.barePosition', { raw }))
      return null
    }
    const tail = raw.slice(at + 1)
    // `<id>:` is the chain with no position; any other tail must be one of the four positions.
    if (tail !== '' && !(CHAIN_POSITIONS as readonly string[]).includes(tail)) {
      notes.push(i18n.t('filters:notes.badValue', { raw: tail, label }))
      return null
    }
    const id = raw.slice(0, at)
    const known = UUID.test(id) || chains.some((c) => c.chainId === id)
    if (known) return raw
    const byName = chainIdByName(chains, id)
    if (byName === undefined) {
      notes.push(i18n.t('filters:notes.chainGone', { raw: id, label }))
      return null
    }
    return `${byName}${raw.slice(at)}`
  }
  if (UUID.test(raw) || chains.some((c) => c.chainId === raw)) return raw
  const byName = chainIdByName(chains, raw)
  if (byName === undefined) notes.push(i18n.t('filters:notes.chainGone', { raw, label }))
  return byName ?? null
}

function readPicks(
  filter: StockFilter,
  values: string[],
  notes: string[],
  chains: readonly ChainRef[],
  portfolios: readonly { id: string }[] | undefined,
): Set<string | null> | null {
  const picked = new Set<string | null>()
  const fromData = filter.vocabulary === 'fromData'
  const vocabulary = fromData ? [] : (filter.vocabulary as readonly string[])
  for (const raw of values) {
    // An empty value means "Not set": no stored value is empty.
    if (raw === '') {
      if (filter.allowNotSet) picked.add(null)
      else notes.push(i18n.t('filters:notes.emptyValue', { label: filterLabel(filter.key) }))
      continue
    }
    if (filter.key === 'portfolio') {
      if (portfolios && !portfolios.some((p) => p.id === raw)) notes.push(i18n.t('filters:notes.portfolioGone', { raw }))
      else picked.add(raw)
      continue
    }
    if (filter.order) {
      const id = readChainValue(filter, raw, chains, notes)
      if (id !== null) picked.add(id)
      continue
    }
    if (fromData) {
      picked.add(raw)
      continue
    }
    const canonical = vocabulary.find((v) => lower(v) === lower(raw))
    if (canonical !== undefined) picked.add(canonical)
    else notes.push(i18n.t('filters:notes.badValue', { raw, label: filterLabel(filter.key) }))
  }
  return picked.size > 0 ? picked : null
}

/**
 * Reads `?q=&<filter>=…&sort=&dir=` (FR-006). Absent is the default with no note; a known part with a
 * bad value is dropped with one note each; unknown parameter names are ignored silently. Nothing is
 * rewritten in the address.
 */
export function readFilters(
  params: URLSearchParams,
  options: { sort?: boolean; sortColumns?: readonly SortColumn[]; chains?: readonly ChainRef[]; portfolios?: readonly { id: string }[] } = {},
): AddressView {
  const withSort = options.sort ?? true
  const notes: string[] = []

  let q = ''
  const qs = params.getAll('q')
  if (qs.length > 1) notes.push(i18n.t('filters:notes.searchTwice'))
  else if (qs.length === 1) q = (qs[0] as string).trim()

  const picks = new Map<FilterKey, ReadonlySet<string | null>>()
  for (const filter of STOCK_FILTERS) {
    const values = params.getAll(filter.key)
    if (values.length === 0) continue
    const picked = readPicks(filter, values, notes, options.chains ?? [], options.portfolios)
    if (picked) picks.set(filter.key, picked)
  }

  let column: SortColumn = DEFAULT_SORT.column
  let direction = DEFAULT_SORT.direction
  if (withSort) {
    const sorts = params.getAll('sort')
    if (sorts.length > 1) notes.push(i18n.t('filters:notes.sortTwice'))
    else if (sorts.length === 1) {
      const found = (options.sortColumns ?? SORTABLE_COLUMNS).find((c) => c === (sorts[0] as string))
      if (found) column = found
      else notes.push(i18n.t('filters:notes.badSort', { raw: sorts[0] ?? '' }))
    }

    const dirs = params.getAll('dir')
    if (dirs.length > 1) notes.push(i18n.t('filters:notes.dirTwice'))
    else if (dirs.length === 1) {
      if (dirs[0] === 'asc' || dirs[0] === 'desc') direction = dirs[0]
      else notes.push(i18n.t('filters:notes.badDir', { raw: dirs[0] ?? '' }))
    }
  }

  // The page of the table; a view without a table has none.
  let page = 1
  if (withSort) {
    const read = readPage(params, 'page')
    page = read.page
    if (read.note) notes.push(pageNoteText(read.note))
  }

  return { state: { q, picks }, sort: { column, direction }, page, notes }
}

/** A filter's picked values in display order: vocabulary order (free text sorted), "Not set" (`null`) last. */
export function orderedValues(filter: StockFilter, picked: ReadonlySet<string | null>): (string | null)[] {
  const values = [...picked].filter((v): v is string => v !== null)
  if (filter.order) values.sort()
  else if (filter.vocabulary === 'fromData') values.sort((a, b) => collator.compare(a, b))
  else {
    const vocabulary = filter.vocabulary as readonly string[]
    values.sort((a, b) => vocabulary.indexOf(a) - vocabulary.indexOf(b))
  }
  return picked.has(null) ? [...values, null] : values
}

/**
 * The parameters of a view in canonical order: `q`, then each filter in sheet order with its values in
 * vocabulary order, then the sort when one is given (the default sort is not written).
 */
export function filterPairs(state: FilterState, sort?: SortState, page = 1): [string, string][] {
  const pairs: [string, string][] = []
  const q = state.q.trim()
  if (q !== '') pairs.push(['q', q])
  for (const filter of STOCK_FILTERS) {
    const picked = state.picks.get(filter.key)
    if (!picked) continue
    for (const value of orderedValues(filter, picked)) pairs.push([filter.key, value ?? ''])
  }
  if (sort) {
    if (sort.column !== DEFAULT_SORT.column) pairs.push(['sort', sort.column])
    if (sort.direction !== DEFAULT_SORT.direction) pairs.push(['dir', sort.direction])
    pairs.push(...pagePairs(page, 'page'))
  }
  return pairs
}

/**
 * The canonical query string of a view, so equal views have equal addresses. The default sort is not
 * written; a descending sort writes `dir=desc`; page 1 is not written. Returns '' for the bare page.
 */
export function filterSearch(state: FilterState, sort: SortState = DEFAULT_SORT, page = 1): string {
  const text = new URLSearchParams(filterPairs(state, sort, page)).toString()
  return text === '' ? '' : `?${text}`
}
