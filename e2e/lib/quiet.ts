/**
 * Waits for a quiet machine before a wall-clock measurement (the `final` perf specs).
 *
 * Why (2026-12-14): on this Mac (4 performance and 6 efficiency cores) every perf figure doubled when other
 * processes (Spotlight indexing, an editor helper, suggestd) held the performance cores, because the browser's
 * renderer then ran on an efficiency core. The same commit measured 133 ms on a quiet machine and 263 ms on a busy
 * one (an editor helper near 100 %, Spotlight near 50 %, suggestd near 100 %). Budgets measure the app, so the specs
 * wait until the CPU is quiet, and log what kept it busy when it never is.
 */
import { execFileSync } from 'node:child_process'
import { cpus } from 'node:os'

/**
 * Busy share of all cores at or under which the machine counts as quiet. Docker's VM (the Supabase stack) alone keeps
 * about 6 % busy; at 18-29 % (a browser window, the editor) the figures were still the quiet ones, so 20 % (2026-12-14); 30 % since 2026-12-15 (owner decision: this machine idles at 15-19 % and the guard kept waiting).
 */
export const QUIET_BUSY_SHARE = 0.3
/** How long one sample looks at the CPU. */
export const SAMPLE_MS = 3_000
/** Quiet samples in a row before measuring. */
export const QUIET_SAMPLES = 2
/** The longest a spec waits; after that it measures anyway and says why the figures may be high. */
export const MAX_WAIT_MS = 90_000

export type CpuTimes = { user: number; nice: number; sys: number; idle: number; irq: number }

/** The busy share of all cores between two `os.cpus()` readings (0..1); 0 when no time passed. */
export function busyShare(before: CpuTimes[], after: CpuTimes[]): number {
  let total = 0
  let idle = 0
  after.forEach((t, i) => {
    const b = before[i]
    if (!b) return
    const spent = t.user - b.user + (t.nice - b.nice) + (t.sys - b.sys) + (t.idle - b.idle) + (t.irq - b.irq)
    total += spent
    idle += t.idle - b.idle
  })
  return total > 0 ? Math.min(1, Math.max(0, (total - idle) / total)) : 0
}

/** Whether the last `needed` samples are all at or under the quiet share. */
export function isQuiet(samples: readonly number[], needed = QUIET_SAMPLES, limit = QUIET_BUSY_SHARE): boolean {
  return samples.length >= needed && samples.slice(-needed).every((s) => s <= limit)
}

/** The busiest processes, for the log line when the machine never got quiet (best effort, empty on failure). */
export function busiestProcesses(count = 5): string[] {
  try {
    const out = execFileSync('ps', ['-Ao', 'pcpu=,comm='], { encoding: 'utf8', timeout: 5_000 })
    return out
      .split('\n')
      .map((line) => line.trim().match(/^([\d.]+)\s+(.*)$/))
      .filter((m): m is RegExpMatchArray => m !== null)
      .map((m) => ({ cpu: Number(m[1]), name: m[2]!.split('/').at(-1)! }))
      .sort((a, b) => b.cpu - a.cpu)
      .slice(0, count)
      .map((p) => `${p.name} ${p.cpu.toFixed(0)}%`)
  } catch {
    return []
  }
}

const read = (): CpuTimes[] => cpus().map((c) => c.times)
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Samples the CPU until it is quiet or `maxWaitMs` has passed, logs the result and returns it. Call it in a
 * `test.beforeAll` with a hook timeout above `maxWaitMs`.
 */
export async function waitForQuietMachine(label: string, maxWaitMs = MAX_WAIT_MS): Promise<{ quiet: boolean; busy: number; waitedMs: number }> {
  const start = Date.now()
  const samples: number[] = []
  while (true) {
    const before = read()
    await pause(SAMPLE_MS)
    samples.push(busyShare(before, read()))
    const waitedMs = Date.now() - start
    const busy = samples.at(-1)!
    if (isQuiet(samples)) {
      console.log(`${label}: machine quiet (CPU ${(busy * 100).toFixed(0)}% busy) after ${Math.round(waitedMs / 1000)} s`)
      return { quiet: true, busy, waitedMs }
    }
    if (waitedMs >= maxWaitMs) {
      console.log(`${label}: machine still busy after ${Math.round(waitedMs / 1000)} s (CPU ${(busy * 100).toFixed(0)}% busy; ${busiestProcesses().join(', ')}); measuring anyway, figures may be high`)
      return { quiet: false, busy, waitedMs }
    }
  }
}

/** Measuring rounds of a timing spec (owner decision 2026-12-14): a desktop's other apps burst on the performance cores
 * even when the CPU as a whole reads quiet, and one burst inside a round moved a p95 by 20-50 %. */
export const ROUNDS = 3
/** How long to wait for a quiet CPU before a further round. */
export const ROUND_WAIT_MS = 30_000

/**
 * Measures up to `rounds` times and returns the figures of the first round that `within` accepts, or of the last round when
 * none does: the caller then asserts on them as before, so a real slowdown misses every round and still fails. Before each
 * further round it waits for a quiet CPU again. `measure` must leave the page where the next round can start.
 */
export async function bestOf<T>(
  label: string,
  measure: (round: number) => Promise<T>,
  within: (figures: T) => boolean,
  { rounds = ROUNDS, wait = (name: string) => waitForQuietMachine(name, ROUND_WAIT_MS) }: { rounds?: number; wait?: (name: string) => Promise<unknown> } = {},
): Promise<T> {
  let figures = await measure(1)
  for (let round = 1; ; round++) {
    const ok = within(figures)
    console.log(`${label}: round ${round} of ${rounds} ${ok ? 'within budget' : 'over budget'}`)
    if (ok || round === rounds) return figures
    await wait(`${label} round ${round + 1}`)
    figures = await measure(round + 1)
  }
}
