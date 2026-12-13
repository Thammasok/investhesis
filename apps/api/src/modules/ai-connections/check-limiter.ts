export const CHECKS_PER_WINDOW = 10
export const WINDOW_MS = 60_000

export type CheckLimiter = { take(userId: string): { ok: true } | { ok: false; retryAfterSeconds: number } }

/** Rolling window per investor, in memory (the API runs as one process in v1). A call counts at `now - WINDOW_MS` exactly as expired. */
export function createCheckLimiter(now: () => Date): CheckLimiter {
  const taken = new Map<string, number[]>()
  return {
    take(userId) {
      const at = now().getTime()
      const live = (taken.get(userId) ?? []).filter((t) => t > at - WINDOW_MS)
      if (live.length >= CHECKS_PER_WINDOW) {
        taken.set(userId, live)
        const wait = Math.ceil(((live[0] as number) + WINDOW_MS - at) / 1000)
        return { ok: false, retryAfterSeconds: Math.min(60, Math.max(1, wait)) }
      }
      live.push(at)
      taken.set(userId, live)
      return { ok: true }
    },
  }
}
