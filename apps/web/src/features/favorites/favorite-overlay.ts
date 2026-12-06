/**
 * What the server last answered for each stock's star (favorite-stocks ADR-003). A press sends one
 * request and re-reads nothing, so the page keeps the answered value here until a fresher read of
 * its data arrives.
 *
 * An entry starts unbound (the action wrote it) and is bound to the data the page holds the next
 * time a page binds. When the page then holds other data (a later read), the entry is dropped: that
 * read is newer than the answer.
 */
type Entry = { value: boolean; base: unknown }

const entries = new Map<string, Entry>()
const listeners = new Set<() => void>()
let version = 0

const changed = () => {
  version += 1
  for (const listener of listeners) listener()
}

export const favoriteOverlay = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
  version: () => version,
  /** The answered value, or `undefined` when there is none. */
  get: (id: string): boolean | undefined => entries.get(id)?.value,
  /** The route action calls this with the server's answer. */
  answer(id: string, value: boolean) {
    entries.set(id, { value, base: undefined })
    changed()
  },
  /** A page calls this with the data it holds (`stocks` or one `stock`). */
  bind(base: unknown) {
    let touched = false
    for (const [id, entry] of entries) {
      if (entry.base === undefined) {
        entry.base = base
      } else if (entry.base !== base) {
        entries.delete(id)
        touched = true
      }
    }
    if (touched) changed()
  },
  /** For tests. */
  reset() {
    entries.clear()
    changed()
  },
}
