import type { ColumnPinningState, RowData } from '@tanstack/react-table'
import type { CSSProperties } from 'react'
import type { DataTableColumnOf, DataTableInstance } from './data-table-features'

/** Which columns stay at the start of the box: `always`, then `fromSm` from 640 px up (data-tables D-4). */
export type PinSpec = { readonly always: readonly string[]; readonly fromSm?: readonly string[] }

export const SM_WIDTH = 640

export function pinningState(spec: PinSpec, wide: boolean): ColumnPinningState {
  return { start: [...spec.always, ...(wide ? (spec.fromSm ?? []) : [])], end: [] }
}

/**
 * Sticky position and a fixed width for a pinned column, so its offset (the sum of the visible pinned
 * columns before it) is exact whatever the cells hold (data-tables ADR-002). `undefined` when not pinned.
 */
export function pinnedStyle<T extends RowData>(column: DataTableColumnOf<T>): CSSProperties | undefined {
  if (column.getIsPinned() !== 'start') return undefined
  const size = column.getSize()
  return { position: 'sticky', insetInlineStart: column.getStart('start'), width: size, minWidth: size, maxWidth: size }
}

/** Width of the pinned area: the box's scroll padding, so a focused control is scrolled clear of it. */
export function pinnedWidth<T extends RowData>(table: DataTableInstance<T>): number {
  return table.getStartVisibleLeafColumns().reduce((sum, column) => sum + column.getSize(), 0)
}

/** The last visible pinned column, which carries the divider. */
export function lastPinnedId<T extends RowData>(table: DataTableInstance<T>): string | null {
  return table.getStartVisibleLeafColumns().at(-1)?.id ?? null
}

/**
 * Pinned body cells are opaque: the row's translucent hover and expanded tints are mixed over the
 * background instead of shown through (data-tables FR-004). Full class strings only: Tailwind cannot see
 * a class built from parts.
 */
export const PINNED_CELL =
  'sticky z-10 bg-background group-hover/row:bg-[color-mix(in_oklab,var(--color-muted)_50%,var(--color-background))] group-has-aria-expanded/row:bg-[color-mix(in_oklab,var(--color-muted)_50%,var(--color-background))]'
export const PINNED_HEAD = 'sticky z-20 bg-background'
/** A pinned header cell under a header that stays on top in vertical scroll (the import preview, FR-006). */
export const PINNED_STICKY_HEAD = 'sticky top-0 z-30 bg-background'
export const STICKY_HEAD = 'sticky top-0 z-20 bg-background'
/** Shown on the last pinned column only while the box is scrolled away from its start. */
export const PINNED_DIVIDER =
  'group-data-[scrolled=true]/box:shadow-[1px_0_0_0_var(--color-border),6px_0_8px_-6px_rgb(0_0_0/0.25)] dark:group-data-[scrolled=true]/box:shadow-[1px_0_0_0_var(--color-border),6px_0_8px_-6px_rgb(0_0_0/0.6)]'
/** The opaque version of the import preview's error tint, for its pinned cells. */
export const PINNED_ERROR = 'bg-[color-mix(in_oklab,var(--color-destructive)_5%,var(--color-background))]'
