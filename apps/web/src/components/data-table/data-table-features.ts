import {
  columnPinningFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  createColumnHelper,
  createPaginatedRowModel,
  rowPaginationFeature,
  tableFeatures,
  type Column,
  type ColumnDef,
  type ReactTable,
  type Row,
  type RowData,
} from '@tanstack/react-table'

/** What a column tells the shared table and the Columns menu (data-tables design §Components). */
export type DataTableColumnMeta = {
  /** The column's name in the Columns menu; a column without one is never listed there. */
  label?: string
  /** `aria-sort` of the header cell, for a sortable column. */
  ariaSort?: 'ascending' | 'descending' | 'none'
  headClassName?: string
  cellClassName?: string
  /** A click in this cell does not reach the row (the row opens something; the cell has its own control). */
  stopRowClick?: boolean
}

/**
 * The one feature set of every data table, so `DataTable` is typed once. The library is the column and
 * page engine only: no sorting or filtering feature, the rows arrive in the feature's own order
 * (data-tables ADR-001). Column sizing is here because pinned offsets come from `getStart`/`getSize`.
 */
export const dataTableFeatures = tableFeatures({
  columnPinningFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
  columnMeta: {} as DataTableColumnMeta,
})

export type DataTableFeatures = typeof dataTableFeatures
// oxlint-disable-next-line no-explicit-any -- a column list mixes value types; each cell reads its own row
export type DataTableColumn<T extends RowData> = ColumnDef<DataTableFeatures, T, any>
export type DataTableRow<T extends RowData> = Row<DataTableFeatures, T>
export type DataTableInstance<T extends RowData> = ReactTable<DataTableFeatures, T>
export type DataTableColumnOf<T extends RowData> = Column<DataTableFeatures, T, unknown>

/** A typed column helper for a table's row type. */
export const dataTableColumns = <T extends RowData>() => createColumnHelper<DataTableFeatures, T>()
