// Device preferences of the data tables (data-tables ADR-004): rows per page, shared by every paged
// table, and the hidden columns of each table. One versioned key; every storage call is try/caught, as in
// theme.ts. No React here; `useDataTablePrefs` reads it through useSyncExternalStore.

export const DATA_TABLE_STORAGE_KEY = 'investhesis.dataTable'
export const PAGE_SIZES = [25, 50, 100] as const
export type PageSize = (typeof PAGE_SIZES)[number]
export const DEFAULT_PAGE_SIZE: PageSize = 50

export const TABLE_IDS = ['stocks', 'list', 'holdings', 'transactions', 'cash', 'overview'] as const
export type TableId = (typeof TABLE_IDS)[number]

export type DataTablePrefs = {
  readonly pageSize: PageSize
  readonly hidden: Readonly<Partial<Record<TableId, readonly string[]>>>
}

const DEFAULTS: DataTablePrefs = { pageSize: DEFAULT_PAGE_SIZE, hidden: {} }

export const isPageSize = (value: unknown): value is PageSize => (PAGE_SIZES as readonly unknown[]).includes(value)

/** Keeps only what this version understands; anything else falls back to the default, part by part. */
export function parsePrefs(raw: string | null): DataTablePrefs {
  if (!raw) return DEFAULTS
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return DEFAULTS
  }
  if (!value || typeof value !== 'object' || (value as { v?: unknown }).v !== 1) return DEFAULTS
  const { pageSize, hidden } = value as { pageSize?: unknown; hidden?: unknown }
  const kept: Partial<Record<TableId, string[]>> = {}
  if (hidden && typeof hidden === 'object') {
    for (const id of TABLE_IDS) {
      const list = (hidden as Record<string, unknown>)[id]
      if (Array.isArray(list)) kept[id] = list.filter((c): c is string => typeof c === 'string')
    }
  }
  return { pageSize: isPageSize(pageSize) ? pageSize : DEFAULT_PAGE_SIZE, hidden: kept }
}

function read(): DataTablePrefs {
  try {
    return parsePrefs(localStorage.getItem(DATA_TABLE_STORAGE_KEY))
  } catch {
    return DEFAULTS
  }
}

function write(prefs: DataTablePrefs): void {
  try {
    localStorage.setItem(DATA_TABLE_STORAGE_KEY, JSON.stringify({ v: 1, ...prefs }))
  } catch {
    // Storage may be blocked; the choice still applies until the page is left.
  }
}

let state: DataTablePrefs | null = null
const listeners = new Set<() => void>()
let storageBound = false

const onStorage = (event: StorageEvent) => {
  if (event.key !== DATA_TABLE_STORAGE_KEY && event.key !== null) return
  state = read()
  for (const listener of [...listeners]) listener()
}

export function getPrefs(): DataTablePrefs {
  state ??= read()
  return state
}

export function subscribePrefs(listener: () => void): () => void {
  if (!storageBound && typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage)
    storageBound = true
  }
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function commit(next: DataTablePrefs): void {
  state = next
  write(next)
  for (const listener of [...listeners]) listener()
}

export function setPageSize(pageSize: PageSize): void {
  if (pageSize !== getPrefs().pageSize) commit({ ...getPrefs(), pageSize })
}

export function setHidden(tableId: TableId, columns: readonly string[]): void {
  const current = getPrefs()
  commit({ ...current, hidden: { ...current.hidden, [tableId]: [...columns] } })
}

export function resetHidden(tableId: TableId): void {
  const { [tableId]: _dropped, ...rest } = getPrefs().hidden
  commit({ ...getPrefs(), hidden: rest })
}

/** Forgets the cached value so the next read goes to storage (tests start clean). */
export function resetPrefsForTests(): void {
  state = null
}
