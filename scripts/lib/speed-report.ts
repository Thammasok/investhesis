/**
 * Pure parts of `pnpm test:report:speed` (test-speed T-010, NFR-004, test-cases.md TC-A-1212, TC-E-1200, TC-E-1201):
 * the verdict of every TC id in a set of Vitest and Playwright JSON reports, and its comparison with
 * `baseline-verdicts.json`. `scripts/test-speed-report.mjs` reads the files and passes plain data in.
 */

export type Verdict = 'pass' | 'fail' | 'expected-fail' | 'skip'

/** Worst first, as the feature report scripts rank (test-cases.md §0 "Verdict of an id"). */
export const RANK: Record<Verdict, number> = { fail: 3, skip: 2, 'expected-fail': 1, pass: 0 }

/** A pinned finding in a title: `[F-2]`, `[F-VC-4]`, `[F-I18N-4]`, `[HF-8]`. */
export const PINNED = /\[[A-Z]*F-[\w-]+\]/

const ID = /TC-[UACE]-\d+/g

export type IdResult = { verdict: Verdict; tests: number; files: string[] }

export function worst(verdicts: readonly Verdict[]): Verdict {
  return verdicts.reduce<Verdict>((w, v) => (RANK[v] > RANK[w] ? v : w), 'pass')
}

type VitestJson = { testResults: { name: string; assertionResults: { title: string; fullName?: string; status: string }[] }[] }
type PwTest = { status: string; expectedStatus: string; results: { status?: string; retry?: number }[]; projectName?: string }
type PwSuite = { file?: string; title?: string; specs?: { title: string; file?: string; tests: PwTest[] }[]; suites?: PwSuite[] }
export type PlaywrightJson = { suites: PwSuite[]; stats?: Record<string, unknown> }

/** Vitest reports an `it.fails` case as passed; a pinned finding is named in the title, so a passed pinned case is an expected failure. */
export function vitestVerdict(title: string, status: string): Verdict {
  if (status === 'passed') return PINNED.test(title) ? 'expected-fail' : 'pass'
  return status === 'failed' ? 'fail' : 'skip'
}

/** Playwright: `expected` with `expectedStatus: failed` is a `test.fail` that failed as pinned; a test with no result never ran. */
export function playwrightVerdict(test: PwTest): Verdict {
  if (test.results.length === 0 || test.status === 'skipped') return 'skip'
  if (test.status === 'expected') return test.expectedStatus === 'failed' ? 'expected-fail' : 'pass'
  return 'fail'
}

/** Every id with its worst verdict, the number of tests carrying it and the files they are in. */
export function collectVerdicts(input: { vitest?: readonly VitestJson[]; playwright?: PlaywrightJson | null; root?: string }): Record<string, IdResult> {
  const seen = new Map<string, { verdicts: Verdict[]; files: Set<string> }>()
  const add = (file: string, title: string, verdict: Verdict) => {
    for (const id of new Set(title.match(ID) ?? [])) {
      const entry = seen.get(id) ?? { verdicts: [], files: new Set<string>() }
      entry.verdicts.push(verdict)
      entry.files.add(file)
      seen.set(id, entry)
    }
  }
  const prefix = input.root ? `${input.root.replace(/\/$/, '')}/` : ''
  for (const json of input.vitest ?? [])
    for (const suite of json.testResults)
      for (const t of suite.assertionResults) {
        const title = t.fullName ?? t.title
        add(suite.name.replace(prefix, ''), title, vitestVerdict(title, t.status))
      }
  const walk = (suite: PwSuite, file: string) => {
    for (const spec of suite.specs ?? []) for (const t of spec.tests) add(`e2e/${file}`, spec.title, playwrightVerdict(t))
    for (const s of suite.suites ?? []) walk(s, file)
  }
  for (const s of input.playwright?.suites ?? []) walk(s, s.file ?? s.title ?? '')
  const out: Record<string, IdResult> = {}
  for (const id of [...seen.keys()].sort(byId)) {
    const { verdicts, files } = seen.get(id)!
    out[id] = { verdict: worst(verdicts), tests: verdicts.length, files: [...files].sort() }
  }
  return out
}

/** Numeric id order: `TC-A-2` before `TC-A-10`, then by letter. */
export function byId(a: string, b: string): number {
  return a.localeCompare(b, 'en', { numeric: true })
}

/** A verdict change the owner decided on, documented in `intended-verdict-changes.json`. */
export type IntendedChange = { id: string; from: Verdict; to: Verdict; reason: string }

export type ParityRow =
  | { id: string; status: 'same'; verdict: Verdict; tests: number }
  | { id: string; status: 'intended'; from: Verdict; to: Verdict; tests: number; reason: string }
  | { id: string; status: 'changed'; from: Verdict; to: Verdict; tests: number; expected?: Verdict }
  | { id: string; status: 'missing'; from: Verdict }
  | { id: string; status: 'new'; verdict: Verdict; tests: number }

/**
 * Compares the current verdicts with the baseline (NFR-004). Every baseline id must be present with the same verdict,
 * unless an intended change names that id, its baseline verdict and the verdict it now has. Ids newer than the
 * baseline are listed as `new` and do not fail the comparison. `ok` is false on any `missing` or `changed` row.
 */
export function compareWithBaseline(
  baseline: Readonly<Record<string, { verdict: Verdict }>>,
  current: Readonly<Record<string, IdResult>>,
  intended: readonly IntendedChange[] = [],
): { rows: ParityRow[]; ok: boolean } {
  const planned = new Map(intended.map((c) => [c.id, c]))
  const rows: ParityRow[] = []
  for (const id of Object.keys(baseline).sort(byId)) {
    const from = baseline[id]!.verdict
    const now = current[id]
    if (!now) {
      rows.push({ id, status: 'missing', from })
      continue
    }
    const plan = planned.get(id)
    if (plan && plan.from === from) {
      if (now.verdict === plan.to) rows.push({ id, status: 'intended', from, to: now.verdict, tests: now.tests, reason: plan.reason })
      else rows.push({ id, status: 'changed', from, to: now.verdict, tests: now.tests, expected: plan.to })
      continue
    }
    if (now.verdict === from) rows.push({ id, status: 'same', verdict: from, tests: now.tests })
    else rows.push({ id, status: 'changed', from, to: now.verdict, tests: now.tests })
  }
  for (const id of Object.keys(current).sort(byId))
    if (!(id in baseline)) rows.push({ id, status: 'new', verdict: current[id]!.verdict, tests: current[id]!.tests })
  return { rows, ok: rows.every((r) => r.status !== 'missing' && r.status !== 'changed') }
}

/** One output line per row, starting with the id (TC-A-1212). */
export function parityLine(row: ParityRow): string {
  switch (row.status) {
    case 'same':
      return `${row.id} same ${row.verdict} (tests ${row.tests})`
    case 'intended':
      return `${row.id} intended ${row.from} -> ${row.to} (tests ${row.tests}): ${row.reason}`
    case 'changed':
      return `${row.id} ${row.from} -> ${row.to}${row.expected ? ` (intended -> ${row.expected})` : ''} (tests ${row.tests})`
    case 'missing':
      return `${row.id} missing (was ${row.from})`
    case 'new':
      return `${row.id} new ${row.verdict} (tests ${row.tests})`
  }
}

/**
 * The verdict a feature report script prints in its result column, read back as a baseline verdict (TC-E-1201).
 * `pass (withheld part: F-1)` is a pass: the withheld part is a finding listed in that feature's report, not a test.
 * `NOT AUTOMATED` and `FINDING ... (case withheld)` mean no test carries the id: `null`.
 */
export function featureVerdict(text: string): Verdict | null {
  const t = text.trim()
  if (t.startsWith('pass + expected failure')) return 'expected-fail'
  if (/^pass\b/.test(t)) return 'pass'
  if (/^FAIL\b/.test(t)) return 'fail'
  if (/^SKIPPED\b/.test(t)) return 'skip'
  return null
}

/** The `| id | tests | result | files |` rows of a feature report's output. */
export function featureRows(output: string): { id: string; tests: number; result: string; verdict: Verdict | null }[] {
  return output
    .split('\n')
    .map((line) => /^\|\s*(TC-[UACE]-\d+)\s*\|\s*(\d+)\s*\|\s*([^|]+?)\s*\|/.exec(line))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ id: m[1]!, tests: Number(m[2]), result: m[3]!, verdict: featureVerdict(m[3]!) }))
}

/** The median of a list (the middle value of an odd count, the mean of the two middle values of an even count). */
export function median(xs: readonly number[]): number {
  if (xs.length === 0) return Number.NaN
  const s = [...xs].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2
}
