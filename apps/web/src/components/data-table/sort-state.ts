/** `aria-sort` of a sortable header cell. */
export function ariaSortOf(active: boolean, direction: 'asc' | 'desc'): 'ascending' | 'descending' | 'none' {
  if (!active) return 'none'
  return direction === 'asc' ? 'ascending' : 'descending'
}
