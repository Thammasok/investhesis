import { STOCK_FILTERS, type FilterKey, type FilterState, type StockFilter } from '@investhesis/domain'
import { i18n } from '@/i18n/i18n'
import { lensLabels } from '@/i18n/labels'
import { loose, type AnyT } from '@/i18n/loose-t'
import { filterLabel, orderedValues } from './filter-address'

export { filterLabel }

const FILTER_BY_KEY = new Map<FilterKey, StockFilter>(STOCK_FILTERS.map((f) => [f.key, f]))

export const filterOf = (key: FilterKey): StockFilter => FILTER_BY_KEY.get(key) as StockFilter

/** What a value is called on screen: "Not set" for `null`, "Held" / "Not held" for the held filter, lens values by catalogue. */
export function valueLabel(
  key: FilterKey,
  value: string | null,
  t: AnyT = i18n.t,
  chainNames: ReadonlyMap<string, string> = NO_NAMES,
  portfolioNames: ReadonlyMap<string, string> = NO_NAMES,
): string {
  const labels = lensLabels(t)
  if (key === 'portfolio') return value === null || value === '' ? loose(t)('filters:notHeldAnywhere') : (portfolioNames.get(value) ?? value)
  if (value === null) return labels.notSet
  if (key === 'valueChain' || key === 'valueChainPosition') return labels.chainValue(key, value, chainNames)
  if (key === 'held') return labels.holdingState(value === 'yes' ? 'held' : 'notHeld')
  if (key === 'favorite') return loose(t)(`filters:yesNo.${value === 'yes' ? 'yes' : 'no'}`)
  if (key === 'exchange') return value
  return labels.lensValue(key, value)
}

const NO_NAMES: ReadonlyMap<string, string> = new Map()

export type ActiveFilter = { key: FilterKey; label: string; text: string }

/** The active filters as removable items, in sheet order: `Market: TH`, `Economic cycle: Cyclical, Not set`. */
export function activeFilters(
  state: FilterState,
  t: AnyT = i18n.t,
  chainNames: ReadonlyMap<string, string> = NO_NAMES,
  portfolioNames: ReadonlyMap<string, string> = NO_NAMES,
): ActiveFilter[] {
  const out: ActiveFilter[] = []
  for (const filter of STOCK_FILTERS) {
    const picked = state.picks.get(filter.key)
    if (!picked || picked.size === 0) continue
    const values = orderedValues(filter, picked).map((v) => valueLabel(filter.key, v, t, chainNames, portfolioNames))
    const label = filterLabel(filter.key, t)
    out.push({ key: filter.key, label, text: loose(t)('filters:toolbar.activeFilter', { label, values: values.join(', ') }) })
  }
  return out
}
