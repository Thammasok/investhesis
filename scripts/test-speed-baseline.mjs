// Writes docs/features/test-speed/v1.0/baseline-verdicts.json (test-speed T-001, NFR-004's reference): every TC id in
// the Vitest JSON (e2e/.output/vitest/*.json, from `pnpm test:report:unit`) and the Playwright JSON
// (e2e/.output/report.json, from `pnpm test:e2e`) with its worst verdict over all its tests, the files it comes from,
// and the E2E test count and wall time.
//   node scripts/test-speed-baseline.mjs [--sha <sha>] [--gate <json of step times>]
// An id can be reused by two features (User Auth and Stock Lists share TC-U-001..042), so `byFile` keeps the
// verdict of each id per file as well.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const out = join(root, 'e2e/.output')
const arg = (name) => {
  const i = process.argv.indexOf(name)
  return i === -1 ? undefined : process.argv[i + 1]
}

const rank = { fail: 3, skip: 2, 'expected-fail': 1, pass: 0 }
/** @type {Map<string, Map<string, string[]>>} id -> file -> statuses */
const seen = new Map()
const add = (file, title, status) => {
  for (const id of new Set(title.match(/TC-[UACE]-\d+/g) ?? [])) {
    const files = seen.get(id) ?? new Map()
    files.set(file, [...(files.get(file) ?? []), status])
    seen.set(id, files)
  }
}

// Vitest reports an `it.fails` case as passed; the repo names every pinned finding `[F-...]` in the title.
const vitestDir = join(out, 'vitest')
const vitest = {}
for (const f of existsSync(vitestDir) ? readdirSync(vitestDir).filter((x) => x.endsWith('.json')) : []) {
  const json = JSON.parse(readFileSync(join(vitestDir, f), 'utf8'))
  vitest[f.replace(/\.json$/, '')] = { total: json.numTotalTests, passed: json.numPassedTests, failed: json.numFailedTests, skipped: json.numPendingTests + (json.numTodoTests ?? 0) }
  for (const suite of json.testResults)
    for (const t of suite.assertionResults) {
      const title = t.fullName ?? t.title
      const status = t.status === 'passed' ? (/\[F-[\w-]+\]/.test(title) ? 'expected-fail' : 'pass') : t.status === 'failed' ? 'fail' : 'skip'
      add(suite.name.replace(`${root}/`, ''), title, status)
    }
}

const pwFile = join(out, 'report.json')
let e2e = null
if (existsSync(pwFile)) {
  const report = JSON.parse(readFileSync(pwFile, 'utf8'))
  let tests = 0
  const walk = (suite, file) => {
    for (const spec of suite.specs ?? [])
      for (const t of spec.tests) {
        tests++
        const last = t.results.at(-1)?.status
        const status = last === undefined || t.status === 'skipped' ? 'skip' : t.status === 'expected' ? (t.expectedStatus === 'failed' ? 'expected-fail' : 'pass') : 'fail'
        add(`e2e/${spec.file ?? file}`, spec.title, status)
      }
    for (const s of suite.suites ?? []) walk(s, suite.file ?? file)
  }
  for (const s of report.suites) walk(s, s.file)
  e2e = { tests, stats: report.stats, wallSeconds: Math.round((report.stats?.duration ?? 0) / 1000) }
}

const worst = (statuses) => statuses.reduce((w, s) => (rank[s] > rank[w] ? s : w), 'pass')
const ids = {}
for (const id of [...seen.keys()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) {
  const files = seen.get(id)
  const all = [...files.values()].flat()
  ids[id] = {
    verdict: worst(all),
    tests: all.length,
    byFile: Object.fromEntries([...files].sort(([a], [b]) => a.localeCompare(b, 'en')).map(([file, s]) => [file, worst(s)])),
  }
}

const counts = Object.values(ids).reduce((c, { verdict }) => ({ ...c, [verdict]: (c[verdict] ?? 0) + 1 }), {})
const result = {
  description: 'test-speed v1.0 T-001 baseline: every TC id of the gate run on the commit below, with its worst verdict (NFR-004).',
  commit: arg('--sha') ?? null,
  date: new Date().toISOString(),
  gate: arg('--gate') ? JSON.parse(arg('--gate')) : null,
  e2e,
  vitest,
  idCount: Object.keys(ids).length,
  verdictCounts: counts,
  ids,
}
const target = join(root, 'docs/features/test-speed/v1.0/baseline-verdicts.json')
writeFileSync(target, `${JSON.stringify(result, null, 2)}\n`)
console.log(`${result.idCount} ids (${JSON.stringify(counts)}), e2e ${e2e?.tests ?? 'n/a'} tests in ${e2e?.wallSeconds ?? 'n/a'} s -> ${target}`)
