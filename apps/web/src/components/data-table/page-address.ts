// The page number of a paged table in the address (data-tables FR-012, ADR-003, ADR-006). Pure; no i18n:
// notes are data, worded at render by `pageNoteText`.

export type PageNote =
  | { kind: 'badPage'; raw: string }
  | { kind: 'pageTwice' }
  | { kind: 'pagePastEnd'; page: number; last: number }

export type PageRead = { page: number; note: PageNote | null }

const WHOLE = /^[1-9][0-9]*$/

/** Reads `name` (1-based). Absent is page 1 with no note; a bad value or two values are page 1 with a note. */
export function readPage(params: URLSearchParams, name = 'page'): PageRead {
  const values = params.getAll(name)
  if (values.length === 0) return { page: 1, note: null }
  if (values.length > 1) return { page: 1, note: { kind: 'pageTwice' } }
  const raw = values[0] as string
  const page = WHOLE.test(raw) ? Number(raw) : NaN
  return Number.isSafeInteger(page) ? { page, note: null } : { page: 1, note: { kind: 'badPage', raw } }
}

/** The address pair for a page; page 1 is the default and is not written. */
export function pagePairs(page: number, name = 'page'): [string, string][] {
  return page > 1 ? [[name, String(page)]] : []
}

export const pageCountOf = (rows: number, size: number) => Math.max(1, Math.ceil(rows / size))

/**
 * The page to show for an address page. A page past the last shows the last; it is an address problem
 * (a note) unless the rows shrank through the investor's own action, when the address should follow
 * (`rewrite`, the 1-based page to write) with no note. With no rows there is nothing to page.
 */
export function clampPage(
  page: number,
  rows: number,
  size: number,
  shrank: boolean,
): { pageIndex: number; note: PageNote | null; rewrite: number | null } {
  const last = pageCountOf(rows, size)
  if (page <= last) return { pageIndex: page - 1, note: null, rewrite: null }
  if (rows === 0) return { pageIndex: 0, note: null, rewrite: null }
  if (shrank) return { pageIndex: last - 1, note: null, rewrite: last }
  return { pageIndex: last - 1, note: { kind: 'pagePastEnd', page, last }, rewrite: null }
}
