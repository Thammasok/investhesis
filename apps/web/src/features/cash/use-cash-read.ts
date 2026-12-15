import { useEffect, useState } from 'react'
import type { CashRead } from './cash-types'

export type CashState = { status: 'loading'; read: null } | { status: 'ready'; read: CashRead } | { status: 'error'; read: null }

type Settled = { promise: Promise<CashRead>; read: CashRead | null; last: CashRead | null }

/**
 * Reads the loader's promise once and shows the answer. A failure is this state's `error`, never the route's. While a
 * re-read is pending the last log stays on screen, so a save does not flash a skeleton.
 */
export function useCashRead(promise: Promise<CashRead> | undefined): CashState {
  const [settled, setSettled] = useState<Settled | null>(null)
  useEffect(() => {
    if (!promise) return
    let current = true
    promise.then(
      (read) => current && setSettled((prev) => ({ promise, read, last: read ?? prev?.last ?? null })),
      () => current && setSettled((prev) => ({ promise, read: null, last: prev?.last ?? null })),
    )
    return () => {
      current = false
    }
  }, [promise])
  const fresh = settled !== null && settled.promise === promise
  const read = fresh ? settled.read : null
  if (read) return { status: 'ready', read }
  if (fresh) return { status: 'error', read: null }
  if (settled?.last) return { status: 'ready', read: settled.last }
  return { status: 'loading', read: null }
}
