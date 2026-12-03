/**
 * Pure checks over whole-suite runs (test-speed T-010, test-cases.md TC-E-1204, 1207, 1208, 1210, 1213, 1214): they
 * read a Playwright JSON report (and the mock API log) and say what is wrong. `scripts/test-speed-report.mjs` feeds
 * them the reports `scripts/gate-timing.mjs` kept for each run.
 */

type PwResult = { status?: string; retry?: number; startTime?: string; duration?: number; stdout?: { text?: string }[] }
type PwTest = { status: string; expectedStatus: string; projectName?: string; results: PwResult[] }
type PwSpec = { title: string; tags?: string[]; tests: PwTest[] }
type PwSuite = { file?: string; title?: string; specs?: PwSpec[]; suites?: PwSuite[] }
export type RunReport = {
  config?: { projects?: { name: string; retries?: number }[] }
  suites: PwSuite[]
  stats?: { startTime?: string; duration?: number; expected?: number; unexpected?: number; flaky?: number; skipped?: number }
}

export type FlatTest = { file: string; title: string; project: string; tags: string[]; status: string; expectedStatus: string; results: PwResult[] }

/** Every test of a report, one entry per project it ran in. */
export function flatTests(report: RunReport): FlatTest[] {
  const out: FlatTest[] = []
  const walk = (suite: PwSuite, file: string) => {
    for (const spec of suite.specs ?? [])
      for (const t of spec.tests)
        out.push({ file, title: spec.title, project: t.projectName ?? '', tags: spec.tags ?? [], status: t.status, expectedStatus: t.expectedStatus, results: t.results })
    for (const s of suite.suites ?? []) walk(s, file)
  }
  for (const s of report.suites) walk(s, s.file ?? s.title ?? '')
  return out
}

export type Interval = { name: string; start: number; end: number }

/** The time span of each test that ran (first result's start to last result's end), in ms since the epoch. */
export function intervals(tests: readonly FlatTest[]): Interval[] {
  return tests.flatMap((t) => {
    const ran = t.results.filter((r) => r.startTime !== undefined)
    if (ran.length === 0) return []
    const start = Math.min(...ran.map((r) => Date.parse(r.startTime!)))
    const end = Math.max(...ran.map((r) => Date.parse(r.startTime!) + (r.duration ?? 0)))
    return [{ name: `${t.file}: ${t.title}`, start, end }]
  })
}

/** Pairs of intervals that overlap in time (touching ends do not overlap). */
export function overlapping(list: readonly Interval[]): [string, string][] {
  const sorted = [...list].sort((a, b) => a.start - b.start)
  const pairs: [string, string][] = []
  for (let i = 0; i < sorted.length; i++)
    for (let j = i + 1; j < sorted.length && sorted[j]!.start < sorted[i]!.end; j++) pairs.push([sorted[i]!.name, sorted[j]!.name])
  return pairs
}

/** NFR-003 (TC-E-1204): a run is green with no retry and no flaky test. Returns what breaks that, empty when it holds. */
export function retryProblems(report: RunReport): string[] {
  const problems: string[] = []
  for (const p of report.config?.projects ?? []) if ((p.retries ?? 0) !== 0) problems.push(`project ${p.name} has retries ${p.retries}`)
  for (const t of flatTests(report)) {
    if (t.results.some((r) => (r.retry ?? 0) > 0)) problems.push(`retried: ${t.file}: ${t.title}`)
    if (t.status === 'flaky') problems.push(`flaky: ${t.file}: ${t.title}`)
    if (t.status === 'unexpected') problems.push(`failed: ${t.file}: ${t.title}`)
  }
  if ((report.stats?.flaky ?? 0) > 0 && !problems.some((p) => p.startsWith('flaky'))) problems.push(`stats.flaky ${report.stats!.flaky}`)
  return problems
}

/**
 * TC-E-1207: every `final` test starts at or after the end of every `parallel` and `serial` test, and no two `final`
 * tests overlap. Also fails when `final` did not run at all.
 */
export function finalProblems(report: RunReport): string[] {
  const tests = flatTests(report)
  const final = intervals(tests.filter((t) => t.project === 'final'))
  const before = intervals(tests.filter((t) => t.project === 'parallel' || t.project === 'serial'))
  if (final.length === 0) return ['no final test ran']
  const problems: string[] = []
  const lastEnd = Math.max(...before.map((i) => i.end))
  for (const f of final) if (f.start < lastEnd) problems.push(`${f.name} started ${lastEnd - f.start} ms before the last parallel/serial test ended`)
  for (const [a, b] of overlapping(final)) problems.push(`final tests overlap: ${a} | ${b}`)
  return problems
}

/** TC-E-1210: the tests of the `serial` project never overlap each other, and every `@serial`-tagged test is in it. */
export function serialProblems(report: RunReport): string[] {
  const tests = flatTests(report)
  const problems = overlapping(intervals(tests.filter((t) => t.project === 'serial'))).map(([a, b]) => `serial tests overlap: ${a} | ${b}`)
  for (const t of tests) if (t.tags.includes('serial') && t.project !== 'serial') problems.push(`@serial test in ${t.project}: ${t.file}: ${t.title}`)
  return problems
}

/** The verdict of each test whose title starts with one of the ids, per project (TC-E-1208). */
export function outcomesOf(report: RunReport, ids: readonly string[]): { id: string; project: string; ok: boolean; title: string }[] {
  return flatTests(report)
    .filter((t) => ids.some((id) => t.title.startsWith(`${id}:`) || t.title.startsWith(`${id} `)))
    .map((t) => ({ id: ids.find((id) => t.title.startsWith(id))!, project: t.project, ok: t.status === 'expected', title: t.title }))
}

/** The `n` longest tests (by the sum of their results) with their project (TC-E-1213). */
export function longestTests(report: RunReport, n = 10): { ms: number; project: string; name: string }[] {
  return flatTests(report)
    .map((t) => ({ ms: t.results.reduce((s, r) => s + (r.duration ?? 0), 0), project: t.project, name: `${t.title} (${t.file})` }))
    .sort((a, b) => b.ms - a.ms)
    .slice(0, n)
}

/** The lines a test printed (its `console.log`), joined. */
export function stdoutOf(report: RunReport, id: string): string {
  return flatTests(report)
    .filter((t) => t.title.startsWith(id))
    .flatMap((t) => t.results.flatMap((r) => (r.stdout ?? []).map((s) => s.text ?? '')))
    .join('')
}

// The API's pino-pretty lines: `[HH:MM:SS.mmm] INFO (pid): incoming request`, then the request object with `"method": "..."`.
const REQUEST = /^\[(\d\d):(\d\d):(\d\d)\.(\d{3})\][^\n]*incoming request\n(?:[^[\n][^\n]*\n){0,6}?\s*"method": "([A-Z]+)",\n\s*"url": "([^"]*)"/gm

/** Every request line of a mock-server.log with its local time of day in ms, method and url. */
export function logRequests(log: string): { msOfDay: number; method: string; url: string }[] {
  // The log keeps the terminal colours; strip them before matching.
  // oxlint-disable-next-line no-control-regex
  const clean = log.replace(/\u001b\[[0-9;]*m/g, '')
  return [...clean.matchAll(REQUEST)].map((m) => ({
    msOfDay: ((Number(m[1]) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number(m[4]),
    method: m[5]!,
    url: m[6]!,
  }))
}

const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/**
 * TC-E-1214: the writes to the mock API that fall outside every `serial` test's time window. `dayStart` is the epoch
 * ms of local midnight of the run's day (the log has local times of day only). `slackMs` covers the gap between the
 * browser's or node's request and the test's recorded start or end (a test's start is recorded before its fixtures).
 */
export function writesOutside(
  requests: readonly { msOfDay: number; method: string; url: string }[],
  windows: readonly Interval[],
  dayStart: number,
  slackMs = 1000,
): string[] {
  return requests
    .filter((r) => WRITES.has(r.method))
    .filter((r) => {
      const at = dayStart + r.msOfDay
      return !windows.some((w) => at >= w.start - slackMs && at <= w.end + slackMs)
    })
    .map((r) => `${r.method} ${r.url} at ${new Date(dayStart + r.msOfDay).toISOString()}`)
}
