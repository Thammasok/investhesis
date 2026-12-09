import { createContext } from 'react'
import type { View } from '../concentration-model'

/** What the group cells read from the page, so the column definitions stay the same while a group opens or closes. */
export type GroupTableContextValue = {
  view: View
  isValue: boolean
  threshold: number
  chainNames: ReadonlyMap<string, string>
  /** The ids of the sub-rows, by group index. */
  subId: (index: number) => string
  open: ReadonlySet<string>
  toggle: (label: string) => void
}

export const GroupTableContext = createContext<GroupTableContextValue | null>(null)
