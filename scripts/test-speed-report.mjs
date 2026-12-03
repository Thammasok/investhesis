// pnpm test:report:speed — test-speed v1.0 (T-010). Three parts:
//   1. NFR-004 parity (TC-E-1200): every TC id of baseline-verdicts.json is present in the current Vitest and
//      Playwright JSON reports with the same verdict, apart from the changes in intended-verdict-changes.json.
//      Ids newer than the baseline are listed as "new" and never fail it.
//   2. The feature report scripts (TC-E-1201): each prints one row per id, and every row's verdict equals the baseline.
//      A printed "pass (withheld part: F-…)" is a pass; ids a script prints that no test carries (NOT AUTOMATED, a case
//      reused from another id such as TC-A-1000, a manual case such as TC-A-317) are new to the comparison, not a failure,
//      unless the baseline has a test for them.
//   3. The pass/fail table of this feature's own cases, TC-U/A/E-12xx: from the same Vitest and Playwright reports,
//      the scripted checks (e2e/.output/speed/checks.json, scripts/test-speed-checks.mjs) and the recorded runs
//      (e2e/.output/speed/gate-runs.json, scripts/gate-timing.mjs).
// Exit 1 when part 1 or 2 fails (a missing id or a changed verdict). With --strict, also when a 12xx case fails or
// has no result.
//
//   node scripts/test-speed-report.mjs [--playwright <report.json>] [--vitest-dir <dir>] [--no-features] [--all] [--strict]
// Inputs: `pnpm test:report:unit` (e2e/.output/vitest/*.json) and `pnpm test:e2e` (e2e/.output/report.json).
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { byId, collectVerdicts, compareWithBaseline, featureRows, median, parityLine, worst } from './lib/speed-report.ts'
import { finalProblems, flatTests, intervals, logRequests, longestTests, outcomesOf, retryProblems, serialProblems, stdoutOf, writesOutside } from './lib/speed-runs.ts'

const root = join(import.meta.dirname, '..')
// Targets (owner decision 2026-12-03, second relaxation): NFR-001 gate median under 14 min and no run over 15 min,
// NFR-002 E2E median under 700 s.
const GATE_MEDIAN = 840
const GATE_MAX = 900
const E2E_MEDIAN = 700
const feature = join(root, 'docs/features/test-speed/v1.0')
const args = process.argv.slice(2)
const opt = (name, fallback) => (args.includes(name) ? resolve(args[args.indexOf(name) + 1]) : fallback)
const pwFile = opt('--playwright', join(root, 'e2e/.output/report.json'))
const vitestDir = opt('--vitest-dir', join(root, 'e2e/.output/vitest'))
const defaultInputs = !args.includes('--playwright') && !args.includes('--vitest-dir')
const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'))

const baseline = readJson(join(feature, 'baseline-verdicts.json'))
const intended = readJson(join(feature, 'intended-verdict-changes.json')).changes
const vitest = existsSync(vitestDir) ? readdirSync(vitestDir).filter((f) => f.endsWith('.json')).map((f) => readJson(join(vitestDir, f))) : []
const playwright = existsSync(pwFile) ? readJson(pwFile) : null
const current = collectVerdicts({ vitest, playwright, root })

// --- 1. parity ------------------------------------------------------------------------------------------------------
const parity = compareWithBaseline(baseline.ids, current, intended)
const count = (s) => parity.rows.filter((r) => r.status === s).length
console.log(`# test:report:speed\n\nBaseline ${baseline.commit} (${Object.keys(baseline.ids).length} ids). Current: ${vitest.length} Vitest report(s), Playwright ${playwright ? `${flatTests(playwright).length} tests` : 'none'}.\n`)
console.log(`## NFR-004 parity: ${parity.ok ? 'PASS' : 'FAIL'}\n`)
console.log(`same ${count('same')}, intended ${count('intended')}, changed ${count('changed')}, missing ${count('missing')}, new ${count('new')}\n`)
for (const row of parity.rows) if (args.includes('--all') || row.status !== 'same') console.log(parityLine(row))

// --- 2. feature report scripts --------------------------------------------------------------------------------------
const FEATURE_SCRIPTS = ['stock-lists', 'holdings', 'search-filter-export', 'thesis-log', 'value-chains', 'value-chains-graph', 'i18n', 'user-auth']
const planned = new Map(intended.map((c) => [c.id, c]))
let featuresOk = true
if (!args.includes('--no-features') && defaultInputs) {
  console.log('\n## Feature reports (TC-E-1201)\n')
  for (const name of FEATURE_SCRIPTS) {
    const run = spawnSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', join(root, `scripts/${name}-report.mjs`)], { cwd: root, encoding: 'utf8' })
    const rows = featureRows(run.stdout)
    const problems = []
    if (run.status !== 0) problems.push(`exit ${run.status}`)
    const seen = new Set()
    for (const row of rows) {
      if (seen.has(row.id)) problems.push(`${row.id} printed twice`)
      seen.add(row.id)
      const base = baseline.ids[row.id]?.verdict
      if (base === undefined) continue // new to the baseline: reused, manual or newer ids
      const want = planned.get(row.id)?.from === base ? planned.get(row.id).to : base
      if (row.verdict === null) problems.push(`${row.id} has no test (baseline ${base})`)
      else if (row.verdict !== want) problems.push(`${row.id} ${base} -> ${row.verdict}`)
    }
    if (rows.length === 0) problems.push('no rows printed')
    featuresOk &&= problems.length === 0
    console.log(`${problems.length === 0 ? 'pass' : 'FAIL'}  test:report:${name}: ${rows.length} rows${problems.length ? `: ${problems.join('; ')}` : ''}`)
  }
}

// --- 3. the 12xx cases ----------------------------------------------------------------------------------------------
const ids = new Set()
for (const m of readFileSync(join(feature, 'test-cases.md'), 'utf8').matchAll(/^### (TC-[AE]-12\d\d)/gm)) ids.add(m[1])
for (const m of readFileSync(join(feature, 'dev-plan.md'), 'utf8').matchAll(/^\s*- id: (TC-U-12\d\d)/gm)) ids.add(m[1])

/** @type {Map<string, {source: string, verdict: string, detail: string}[]>} */
const results = new Map()
const add = (id, source, verdict, detail = '') => results.set(id, [...(results.get(id) ?? []), { source, verdict, detail }])
for (const id of ids) if (current[id]) add(id, current[id].files.join(', '), current[id].verdict, `${current[id].tests} tests`)

const checksFile = join(root, 'e2e/.output/speed/checks.json')
const checks = existsSync(checksFile) ? readJson(checksFile).checks : {}
for (const [id, c] of Object.entries(checks)) add(id, 'test-speed-checks', c.ok ? 'pass' : 'fail', c.detail)

const runsFile = join(root, 'e2e/.output/speed/gate-runs.json')
// The series is every recorded run at the commit of the latest one, leaving out runs marked `interrupted` (an
// environment stop such as the machine going to sleep, with the reason); commits after it must touch docs/ only.
const recorded = existsSync(runsFile) ? readJson(runsFile).runs : []
const seriesSha = recorded.filter((r) => !r.interrupted).at(-1)?.sha
const allRuns = recorded.filter((r) => !r.interrupted && r.sha === seriesSha)
const sinceSeries = seriesSha ? spawnSync('git', ['diff', '--name-only', `${seriesSha}..HEAD`], { cwd: root, encoding: 'utf8' }).stdout.split('\n').filter(Boolean) : []
const codeSince = sinceSeries.filter((f) => !f.startsWith('docs/'))
if (seriesSha) console.log(`\nRecorded runs: ${allRuns.length} at ${seriesSha}${codeSince.length ? ` (NOT HEAD: ${codeSince.length} non-docs files changed since)` : ' (HEAD, or only docs/ changed since)'}; ${recorded.filter((r) => r.interrupted).length} interrupted run(s) left out.`)
const reportOf = (run) => (existsSync(join(root, run.dir, 'report.json')) ? readJson(join(root, run.dir, 'report.json')) : null)
const stepOf = (run, name) => run.steps.find((s) => s.name === name)
const s = (x) => `${Math.round(x)} s`

add('TC-E-1200', 'parity', parity.ok && allRuns.at(-1)?.green && codeSince.length === 0 ? 'pass' : 'fail', `parity ${parity.ok ? 'ok' : 'failed'}; last recorded run ${allRuns.at(-1)?.id ?? 'none'} ${allRuns.at(-1)?.green ? 'green' : 'not green'}`)
if (defaultInputs && !args.includes('--no-features')) add('TC-E-1201', 'feature reports', featuresOk ? 'pass' : 'fail', `${FEATURE_SCRIPTS.length} scripts`)

const gates = allRuns.filter((r) => r.kind === 'gate').slice(-3)
if (gates.length > 0) {
  const e2e = gates.map((r) => stepOf(r, 'test:e2e')?.seconds ?? NaN)
  const totals = gates.map((r) => r.totalSeconds)
  const green = gates.every((r) => r.green)
  add('TC-E-1202', 'gate-runs', green && gates.length === 3 && median(e2e) < E2E_MEDIAN ? 'pass' : 'fail', `test:e2e ${e2e.map(s).join(', ')}; median ${s(median(e2e))} (target < ${E2E_MEDIAN} s)`)
  add('TC-E-1203', 'gate-runs', green && gates.length === 3 && median(totals) < GATE_MEDIAN && Math.max(...totals) <= GATE_MAX ? 'pass' : 'fail', `totals ${totals.map(s).join(', ')}; median ${s(median(totals))} (< ${GATE_MEDIAN} s), max ${s(Math.max(...totals))} (<= ${GATE_MAX} s); ${gates.filter((r) => r.green).length}/${gates.length} green`)
}

// The E2E runs at the default worker count (gate or e2e-only), most recent last.
const e2eRuns = allRuns.filter((r) => stepOf(r, 'test:e2e') && r.workers.startsWith('default')).map((r) => ({ run: r, report: reportOf(r) })).filter((x) => x.report)
if (e2eRuns.length > 0) {
  let streak = 0
  const notes = []
  for (const { run, report } of e2eRuns) {
    const problems = stepOf(run, 'test:e2e').code === 0 ? retryProblems(report) : [`exit ${stepOf(run, 'test:e2e').code}`, ...retryProblems(report)]
    streak = problems.length === 0 ? streak + 1 : 0
    if (problems.length) notes.push(`${run.id}: ${problems.slice(0, 3).join('; ')}`)
  }
  add('TC-E-1204', 'gate-runs', streak >= 5 ? 'pass' : 'fail', `${streak} green run(s) in a row at the end of ${e2eRuns.length} (need 5)${notes.length ? `; ${notes.join(' | ')}` : ''}`)

  const finals = e2eRuns.map(({ run, report }) => [run.id, finalProblems(report)])
  const perf = e2eRuns.map(({ run, report }) => `${run.id}: ${(stdoutOf(report, 'TC-E-923').match(/[^\n]*median[^\n]*/i) ?? ['(no figure logged)'])[0].trim()}`)
  const perfOk = e2eRuns.every(({ report }) => outcomesOf(report, ['TC-E-923']).every((o) => o.ok && o.project === 'final') && outcomesOf(report, ['TC-E-923']).length > 0)
  add('TC-E-1207', 'gate-runs', finals.every(([, p]) => p.length === 0) && perfOk ? 'pass' : 'fail', `${finals.map(([id, p]) => `${id} ${p.length ? p.slice(0, 2).join('; ') : 'ordered'}`).join(', ')}; TC-E-923 ${perfOk ? 'passed in final every run' : 'NOT passed in final every run'}; ${perf.join(' | ')}`)

  const counts = e2eRuns.flatMap(({ run, report }) => outcomesOf(report, ['TC-E-406', 'TC-E-419', 'TC-E-507']).map((o) => ({ run: run.id, ...o })))
  const countIds = new Set(counts.map((c) => c.id))
  add('TC-E-1208', 'gate-runs', countIds.size === 3 && counts.every((c) => c.ok && c.project === 'parallel') ? 'pass' : 'fail', `${counts.length} results over ${e2eRuns.length} runs, ${counts.filter((c) => !c.ok).length} failed, projects ${[...new Set(counts.map((c) => c.project))].join('/')}`)

  const serial = e2eRuns.map(({ run, report }) => [run.id, serialProblems(report), flatTests(report).filter((t) => t.project === 'serial').length])
  add('TC-E-1210', 'gate-runs', serial.every(([, p, n]) => p.length === 0 && n > 0) ? 'pass' : 'fail', serial.map(([id, p, n]) => `${id} ${n} serial tests, ${p.length ? p.join('; ') : 'no overlap'}`).join(', '))

  const longest = e2eRuns.flatMap(({ report }) => longestTests(report, 50)).filter((t) => t.project !== 'final')
  const max = Math.max(...longest.map((t) => t.ms))
  const top = [...new Map(longest.sort((a, b) => b.ms - a.ms).map((t) => [t.name, t])).values()].slice(0, 10)
  add('TC-E-1213', 'gate-runs', max <= 60_000 ? 'pass' : 'fail', `longest parallel/serial test ${s(max / 1000)} (limit 60 s); top: ${top.map((t) => `${s(t.ms / 1000)} ${t.name}`).join(' | ')}`)

  // TC-E-1214 on the last run that kept its mock snapshots.
  const last = [...e2eRuns].reverse().find(({ run }) => existsSync(join(root, run.dir, 'mock-before.json')) && existsSync(join(root, run.dir, 'mock-server.log')))
  if (last) {
    const before = readJson(join(root, last.run.dir, 'mock-before.json'))
    const after = readJson(join(root, last.run.dir, 'mock-after.json'))
    const problems = []
    if (before.error || after.error) problems.push(`snapshot failed: ${before.error ?? after.error}`)
    else {
      if ((before.settings?.language ?? null) !== (after.settings?.language ?? null)) problems.push(`language ${before.settings?.language} -> ${after.settings?.language}`)
      const windows = intervals(flatTests(last.report).filter((t) => t.project === 'serial'))
      const day = new Date(last.report.stats.startTime)
      day.setHours(0, 0, 0, 0)
      const outside = writesOutside(logRequests(readFileSync(join(root, last.run.dir, 'mock-server.log'), 'utf8')), windows, day.getTime())
      problems.push(...outside.map((w) => `write outside the serial tests: ${w}`))
    }
    // The @serial tests write the mock user's rate and holdings on purpose (a new value each run, CLAUDE.md), so only the
    // language is compared; the stocks and lists they add are listed for the record.
    const grew = (k) => `${k} ${before[k]?.length ?? '?'} -> ${after[k]?.length ?? '?'}`
    add('TC-E-1214', 'gate-runs', problems.length === 0 ? 'pass' : 'fail', `${last.run.id}: ${problems.length ? problems.join('; ') : 'language kept, every mock write inside a serial test'}; ${grew('stocks')}, ${grew('lists')}`)
  }
}

// TC-E-1206: the 6-worker runs of T-007, recorded in timings.md; a failed run needs its cause recorded there.
const timings = readFileSync(join(feature, 'timings.md'), 'utf8')
const sixRuns = [...timings.matchAll(/^\| (m6r\d) \| 6 \| (\d+) s \| \d+ \| (\d+) \| \d+ \| ([^|]*)\|/gm)]
if (sixRuns.length > 0) {
  const causes = timings.split('## Parallel-only failures')[1] ?? ''
  const unexplained = sixRuns.filter((m) => m[3] !== '0').flatMap((m) => (m[4].match(/TC-E-\d+/g) ?? []).filter((id) => !causes.includes(`- ${id} `)))
  add('TC-E-1206', 'timings.md (T-007)', sixRuns.length >= 3 && unexplained.length === 0 ? 'pass' : 'fail', `${sixRuns.length} runs at 6 workers (${sixRuns.map((m) => `${m[1]} ${m[2]} s ${m[3] === '0' ? 'green' : `failed: ${m[4].trim()}`}`).join('; ')}); every failure has its cause and fix recorded${unexplained.length ? `, except ${unexplained.join(', ')}` : ''}`)
}

const LABEL = { pass: 'pass', fail: 'FAIL', 'expected-fail': 'pass + expected failure', skip: 'SKIPPED' }
const table = [...ids].sort(byId).map((id) => {
  const list = results.get(id) ?? []
  const verdict = list.length === 0 ? 'NOT RUN' : LABEL[worst(list.map((r) => r.verdict))]
  return { id, verdict, line: `| ${id} | ${verdict} | ${[...new Set(list.map((r) => r.source))].join('; ')} | ${list.map((r) => r.detail).filter(Boolean).join(' / ').replace(/\|/g, '\\|')} |` }
})
const tally = table.reduce((t, r) => ({ ...t, [r.verdict]: (t[r.verdict] ?? 0) + 1 }), {})
console.log(`\n## Test-speed cases (TC-12xx): ${Object.entries(tally).map(([k, v]) => `${k} ${v}`).join(', ')}\n`)
console.log('| TC | result | source | detail |\n|---|---|---|---|')
console.log(table.map((r) => r.line).join('\n'))

const casesOk = table.every((r) => r.verdict === 'pass' || r.verdict === 'pass + expected failure')
const ok = parity.ok && featuresOk && (!args.includes('--strict') || casesOk)
console.log(`\ntest:report:speed: ${ok ? 'PASS' : 'FAIL'} (parity ${parity.ok ? 'ok' : 'failed'}, feature reports ${featuresOk ? 'ok' : 'failed'}, 12xx cases ${casesOk ? 'all pass' : 'not all pass'}${args.includes('--strict') ? '' : ', not part of the exit code without --strict'})`)
process.exit(ok ? 0 : 1)
