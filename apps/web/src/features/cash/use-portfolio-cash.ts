import { useCallback, useEffect, useRef, useState } from 'react'
import type { CashRead } from './cash-types'

/** Reads one portfolio's cash log (`GET /portfolios/:id/cash`), bound to the API client by a route loader. */
export type CashReader = (portfolioId: string) => Promise<CashRead>

export type PortfolioCash = { status: 'loading'; read: CashRead | null } | { status: 'ready'; read: CashRead } | { status: 'error'; read: null }

/**
 * The cash of the portfolios a dialog names, read once each and kept for as long as the dialog is mounted. `reload` reads one
 * again (after a deposit); the last log stays on screen while it is read. A failed read is `error`: the dialog then says nothing
 * about cash and the server decides.
 */
export function usePortfolioCash(read: CashReader | undefined, ids: readonly string[]): { of: (id: string) => PortfolioCash; reload: (id: string) => void } {
  const [state, setState] = useState<Record<string, PortfolioCash>>({})
  const asked = useRef(new Set<string>())
  const generation = useRef(new Map<string, number>())

  const fetchOne = useCallback(
    (id: string) => {
      if (!read) return
      const n = (generation.current.get(id) ?? 0) + 1
      generation.current.set(id, n)
      setState((s) => ({ ...s, [id]: { status: 'loading', read: s[id]?.read ?? null } }))
      read(id).then(
        (log) => generation.current.get(id) === n && setState((s) => ({ ...s, [id]: { status: 'ready', read: log } })),
        () => generation.current.get(id) === n && setState((s) => ({ ...s, [id]: { status: 'error', read: null } })),
      )
    },
    [read],
  )

  const key = ids.join('|')
  useEffect(() => {
    for (const id of key ? key.split('|') : []) {
      if (id && !asked.current.has(id)) {
        asked.current.add(id)
        fetchOne(id)
      }
    }
  }, [key, fetchOne])

  const of = (id: string): PortfolioCash => state[id] ?? { status: 'loading', read: null }
  return { of, reload: fetchOne }
}
