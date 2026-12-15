import { functionalUpdate, useTable, type PaginationState, type RowData, type ColumnVisibilityState } from '@tanstack/react-table'
import { useMemo, useSyncExternalStore } from 'react'
import { useMinWidth } from '@/hooks/use-min-width'
import {
  getPrefs,
  resetHidden,
  setHidden,
  setPageSize,
  subscribePrefs,
  type PageSize,
  type TableId,
} from './data-table-store'
import { dataTableFeatures, type DataTableColumn, type DataTableInstance } from './data-table-features'
import { pinningState, SM_WIDTH, type PinSpec } from './pinning'

const NO_HIDDEN: readonly string[] = []

/** Device preferences: rows per page (shared) and this table's hidden columns (data-tables ADR-004). */
export function useDataTablePrefs(tableId?: TableId) {
  const prefs = useSyncExternalStore(subscribePrefs, getPrefs, getPrefs)
  return {
    pageSize: prefs.pageSize,
    hidden: (tableId && prefs.hidden[tableId]) || NO_HIDDEN,
    setPageSize: (size: PageSize) => setPageSize(size),
    setHidden: (columns: readonly string[]) => {
      if (tableId) setHidden(tableId, columns)
    },
    resetHidden: () => {
      if (tableId) resetHidden(tableId)
    },
  }
}

export type UseDataTableOptions<T extends RowData> = {
  data: readonly T[]
  /** Keep this stable (useMemo): each `cell` is a component type, so new columns remount every cell. */
  columns: DataTableColumn<T>[]
  getRowId: (row: T) => string
  pin: PinSpec
  /** Which hidden-columns set to read and write; a table without one never hides columns. */
  tableId?: TableId
  /** Columns hidden until the device has chosen its own set for this table (Columns menu or Reset columns). */
  hiddenByDefault?: readonly string[]
  /** Controlled page (0-based) and size. Absent: one page of every row, so no pagination bar. */
  pagination?: PaginationState
  onPaginationChange?: (next: PaginationState) => void
}

/** A data table over rows already in the feature's order: pinning, hidden columns and the page slice. */
export function useDataTable<T extends RowData>({ data, columns, getRowId, pin, tableId, hiddenByDefault, pagination, onPaginationChange }: UseDataTableOptions<T>): DataTableInstance<T> {
  const wide = useMinWidth(SM_WIDTH)
  const prefs = useDataTablePrefs(tableId)
  // A device that has not chosen yet gets the table's default; once it has, its own list (even an empty one) rules.
  const chosen = tableId !== undefined && getPrefs().hidden[tableId] !== undefined
  const hidden = chosen ? prefs.hidden : (hiddenByDefault ?? prefs.hidden)
  // Only hideable columns of this table; an unknown or locked id in storage is ignored (FR-009).
  const columnVisibility = useMemo<ColumnVisibilityState>(() => {
    const hideable = new Set(columns.filter((c) => c.enableHiding !== false && c.id).map((c) => c.id as string))
    return Object.fromEntries(hidden.filter((id) => hideable.has(id)).map((id) => [id, false]))
  }, [columns, hidden])
  const pinKey = `${pin.always.join(',')}|${(pin.fromSm ?? []).join(',')}`
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- pinKey stands for the spec's contents
  const columnPinning = useMemo(() => pinningState(pin, wide), [pinKey, wide])
  const page = pagination ?? { pageIndex: 0, pageSize: Math.max(1, data.length) }

  return useTable({
    features: dataTableFeatures,
    columns,
    data: data as T[],
    getRowId,
    state: { columnVisibility, columnPinning, pagination: page },
    onColumnVisibilityChange: (updater) => {
      if (!tableId) return
      const next = functionalUpdate(updater, columnVisibility)
      setHidden(
        tableId,
        Object.entries(next)
          .filter(([, visible]) => visible === false)
          .map(([id]) => id),
      )
    },
    onColumnPinningChange: () => {},
    onPaginationChange: (updater) => onPaginationChange?.(functionalUpdate(updater, page)),
    autoResetPageIndex: false,
  })
}
