import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'

type SortHeaderProps = {
  /** The column's name: shown, or screen-reader only when `icon` is given. */
  label: string
  /** The button's accessible name, e.g. "Sort by Ticker" (each feature words it). */
  name: string
  active: boolean
  direction: 'asc' | 'desc'
  onSort: () => void
  /** Shown instead of the label (the star column); the label stays for screen readers. */
  icon?: ReactNode
}

/** The sort button of a header cell; the cell's `aria-sort` comes from the column meta (`ariaSortOf`). */
export function SortHeader({ label, name, active, direction, onSort, icon }: SortHeaderProps) {
  const Arrow = !active ? ArrowUpDownIcon : direction === 'asc' ? ArrowUpIcon : ArrowDownIcon
  return (
    <Button type="button" variant="ghost" size="sm" className="-ml-2 h-auto min-h-8 whitespace-normal text-left" aria-label={name} onClick={onSort}>
      {icon ? (
        <>
          {icon}
          <span className="sr-only">{label}</span>
        </>
      ) : (
        label
      )}
      <Arrow className="size-3.5" aria-hidden="true" />
    </Button>
  )
}
