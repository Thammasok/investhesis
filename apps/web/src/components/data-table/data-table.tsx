import type { RowData } from '@tanstack/react-table'
import { Fragment, useEffect, useId, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import type { DataTableInstance, DataTableRow } from './data-table-features'
import {
  lastPinnedId,
  PINNED_CELL,
  PINNED_DIVIDER,
  PINNED_HEAD,
  PINNED_STICKY_HEAD,
  pinnedStyle,
  pinnedWidth,
  STICKY_HEAD,
} from './pinning'

export type DataTableRowProps = {
  className?: string
  /** Classes for this row's pinned cells (for example an opaque version of a row tint). */
  pinnedClassName?: string
  onClick?: () => void
  attrs?: Record<`data-${string}` | `aria-${string}`, string>
}

type DataTableProps<T extends RowData> = {
  table: DataTableInstance<T>
  /** Screen-reader caption; it also names the scroll box (a region). */
  caption: string
  rowProps?: (row: DataTableRow<T>) => DataTableRowProps
  /** A full-width row after `row` (the expanded part of a concentration group), or null. */
  renderSubRow?: (row: DataTableRow<T>) => ReactNode
  /** `aria-sort` of a sortable column's header cell, by column id; it follows the page's sort, so it is not in the column definitions. */
  ariaSort?: (columnId: string) => 'ascending' | 'descending' | 'none' | undefined
  /** The header stays on top in vertical scroll (the box must also limit its height). */
  stickyHeader?: boolean
  /** The scroll box, which the pagination bar focuses after a page change (FR-014). */
  boxRef?: RefObject<HTMLDivElement | null>
  boxClassName?: string
  /** The box is a tab stop while its content overflows (for a table with nothing focusable inside, so a keyboard can scroll it). */
  keyboardScroll?: boolean
}

const stop = (event: MouseEvent) => event.stopPropagation()

/**
 * The shared table of every page (data-tables design §Components): its own scroll box, so a page never
 * scrolls sideways; pinned columns stick at the start with a divider once the box is scrolled; a focused
 * control is scrolled clear of the pinned area (`scroll-padding-inline-start`).
 */
export function DataTable<T extends RowData>({ table, caption, rowProps, renderSubRow, ariaSort, stickyHeader = false, boxRef, boxClassName, keyboardScroll = false }: DataTableProps<T>) {
  const captionId = useId()
  const ownBox = useRef<HTMLDivElement | null>(null)
  const box = boxRef ?? ownBox
  const [scrolled, setScrolled] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const last = lastPinnedId(table)

  // The box's width, for sub-row blocks that stay at the start of the box (--dt-box-width).
  useEffect(() => {
    const node = box.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const setWidth = () => node.style.setProperty('--dt-box-width', `${node.clientWidth}px`)
    setWidth()
    // Everything that follows a resize is done a frame later: a change made inside the observer's own callback (the
    // sub-row blocks follow the variable and can change the box's height, a state change redraws) makes the browser
    // report "ResizeObserver loop completed with undelivered notifications".
    let frame = 0
    const measure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        setWidth()
        if (keyboardScroll) setOverflows(node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1)
      })
    }
    if (keyboardScroll) measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    // The rows change the content's size, not the box's.
    if (keyboardScroll && node.firstElementChild) observer.observe(node.firstElementChild)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [box, keyboardScroll])

  return (
    <div
      ref={box}
      role="region"
      aria-labelledby={captionId}
      tabIndex={keyboardScroll && overflows ? 0 : -1}
      data-slot="data-table"
      data-scrolled={scrolled ? 'true' : 'false'}
      onScroll={(event) => setScrolled(event.currentTarget.scrollLeft !== 0)}
      className={cn(
        'group/box relative w-full min-w-0 overflow-x-auto rounded-lg border outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
        boxClassName,
      )}
      style={{ scrollPaddingInlineStart: pinnedWidth(table) }}
    >
      <table data-slot="table" className="w-full caption-bottom text-sm">
        <TableCaption id={captionId} className="sr-only">
          {caption}
        </TableCaption>
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => {
                const column = header.column
                const meta = column.columnDef.meta
                const pinned = column.getIsPinned() === 'start'
                return (
                  <TableHead
                    key={header.id}
                    scope="col"
                    aria-sort={ariaSort?.(column.id)}
                    className={cn(
                      'bg-background',
                      stickyHeader && STICKY_HEAD,
                      pinned && (stickyHeader ? PINNED_STICKY_HEAD : PINNED_HEAD),
                      pinned && column.id === last && PINNED_DIVIDER,
                      meta?.headClassName,
                    )}
                    style={pinnedStyle(column)}
                  >
                    {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                  </TableHead>
                )
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => {
            const props = rowProps?.(row)
            return (
              <Fragment key={row.id}>
                <TableRow className={cn('group/row', props?.className)} onClick={props?.onClick} {...props?.attrs}>
                  {row.getVisibleCells().map((cell) => {
                    const column = cell.column
                    const meta = column.columnDef.meta
                    const pinned = column.getIsPinned() === 'start'
                    return (
                      <TableCell
                        key={cell.id}
                        className={cn(
                          meta?.cellClassName,
                          pinned && PINNED_CELL,
                          pinned && props?.pinnedClassName,
                          pinned && column.id === last && PINNED_DIVIDER,
                        )}
                        style={pinnedStyle(column)}
                        onClick={meta?.stopRowClick ? stop : undefined}
                      >
                        <table.FlexRender cell={cell} />
                      </TableCell>
                    )
                  })}
                </TableRow>
                {renderSubRow?.(row)}
              </Fragment>
            )
          })}
        </TableBody>
      </table>
    </div>
  )
}
