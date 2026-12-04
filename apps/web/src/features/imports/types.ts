export type RowProblem = { path: string; message: string }

export type PreviewStatus = 'new' | 'duplicate' | 'error'

export type PreviewRow = {
  rowNumber: number
  ticker: string
  market: string
  name: string
  status: PreviewStatus
  existingStockId?: string
  errors: RowProblem[]
  /** Notes that do not stop the row, such as two different positions for one chain. */
  warnings?: string[]
}

/** `POST /imports/preview` (design.md §API Contracts). */
export type PreviewResponse = {
  fileName: string
  format: 'csv' | 'xlsx'
  counts: Record<PreviewStatus, number>
  headerWarnings: string[]
  /** Export-only columns found in the file (lists, held, ...); they are not imported. */
  ignoredColumns: string[]
  /** Chain names in the file that the investor does not have yet; they are created on import. */
  newChains?: string[]
  rows: PreviewRow[]
}

export type ErrorRow = { rowNumber: number; cells: Record<string, string>; errors: RowProblem[] }

/** `POST /imports`. */
export type ImportSummary = {
  targetList: { id: string; name: string }
  created: number
  updated: number
  skipped: number
  failed: number
  addedToList: number
  errorRows: ErrorRow[]
}

export type DuplicateMode = 'skip' | 'update'
