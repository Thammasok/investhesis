import type { MarginId } from '@investhesis/domain'
import type { Kind } from './types'

/** A row of the statement table: a line of the tree, or a margin under the dashed separator. */
export type FinancialRow =
  | {
      type: 'item'
      id: string
      key: string
      label: string
      kind: Kind
      depth: number
      hasChildren: boolean
      expanded: boolean
      /** True for a section header: no period has a value for it, so its cells stay empty. */
      header: boolean
      /** One canonical decimal per period, null = absent. */
      cells: (string | null)[]
      /** Indexes of the periods whose value is from the provider. */
      provider: readonly number[]
    }
  | { type: 'margin'; id: string; margin: MarginId; first: boolean; cells: (string | null)[] }
