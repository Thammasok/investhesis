import { useCallback, useEffect, useState } from 'react'
import { useBlocker, type Location } from 'react-router'

type ShouldBlock = (current: Location, next: Location) => boolean

/** Default rule: a navigation to another path (a tab or other query change on the same page does not ask). */
const pathChanges: ShouldBlock = (current, next) => current.pathname !== next.pathname

/**
 * FR-013: while a note form holds changes, a router navigation (link, Back, `navigate`) and a reload ask first.
 * The sheet's close and the Cancel button ask through `ask`, which runs `then` at once when nothing is unsaved.
 * `open` is true while the Discard changes dialog should show; `keep` and `discard` answer it.
 */
export function useUnsavedGuard(shouldBlock: ShouldBlock = pathChanges) {
  const [dirty, setDirty] = useState(false)
  const [pending, setPending] = useState<(() => void) | null>(null)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && shouldBlock(currentLocation, nextLocation))

  useEffect(() => {
    if (!dirty) return
    const onUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [dirty])

  const ask = useCallback(
    (then: () => void) => {
      if (dirty) setPending(() => then)
      else then()
    },
    [dirty],
  )

  const open = blocker.state === 'blocked' || pending !== null
  const keep = () => {
    if (blocker.state === 'blocked') blocker.reset()
    setPending(null)
  }
  const discard = () => {
    const then = pending
    setPending(null)
    setDirty(false)
    if (blocker.state === 'blocked') blocker.proceed()
    else then?.()
  }
  return { dirty, setDirty, ask, open, keep, discard }
}
