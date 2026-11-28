// Builds the pass/fail-per-TC table of docs/features/i18n/v2.0/test-report.md from real runs.
//   node scripts/i18n-report.mjs            reads e2e/.output/vitest/*.json and e2e/.output/report.json
// Produce the inputs with (repo root):
//   pnpm test:report:unit   (Vitest JSON for domain, api, web, scripts)  and  pnpm test:e2e  (Playwright JSON)
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const out = join(root, 'e2e/.output')
const feature = join(root, 'docs/features/i18n/v2.0')

// The ids this feature owns: every case heading of test-cases.md and every task-contract case of dev-plan.md.
const ids = new Set()
for (const [file, re] of [
  [join(feature, 'test-cases.md'), /^### (TC-[UACE]-10\d\d)/gm],
  [join(feature, 'dev-plan.md'), /^\s*- id: (TC-U-10\d\d)/gm],
]) for (const m of readFileSync(file, 'utf8').matchAll(re)) ids.add(m[1])
// TC-U-1058 and TC-U-1059 were added to the unit suites after the plan was written (the lists page and the filter address notes).
for (const id of ['TC-U-1058', 'TC-U-1059']) ids.add(id)

// Cases an earlier test proves exactly; the report shows the result of the named tests under the case's id.
const REUSED = {
  'TC-A-1000': ['TC-U-1002'],
}

/** @type {Map<string, {file:string,title:string,status:'pass'|'fail'|'expected-fail'|'skip'}[]>} */
const results = new Map()
const add = (file, title, status) => {
  const pinned = /\[F-I18N-\d+\]/.test(title)
  for (const id of new Set(title.match(/TC-[UACE]-10\d\d/g) ?? [])) {
    if (!ids.has(id)) continue
    // Case ids with an E can only be proved by a browser run; a component twin never counts for them.
    if (id.startsWith('TC-E-') && !file.startsWith('e2e/')) continue
    results.set(id, [...(results.get(id) ?? []), { file, title, status: status === 'pass' && pinned ? 'expected-fail' : status }])
  }
}

const vitestDir = join(out, 'vitest')
for (const f of existsSync(vitestDir) ? readdirSync(vitestDir) : []) {
  const json = JSON.parse(readFileSync(join(vitestDir, f), 'utf8'))
  for (const suite of json.testResults)
    for (const t of suite.assertionResults)
      add(suite.name.replace(`${root}/`, ''), t.fullName ?? t.title, t.status === 'passed' ? 'pass' : t.status === 'failed' ? 'fail' : 'skip')
}

const pw = join(out, 'report.json')
if (existsSync(pw)) {
  const walk = (suite, file) => {
    for (const spec of suite.specs ?? [])
      for (const t of spec.tests) {
        const last = t.results.at(-1)?.status
        const status = t.status === 'expected' && t.expectedStatus === 'failed' ? 'expected-fail' : t.status === 'expected' ? 'pass' : t.status === 'skipped' ? 'skip' : 'fail'
        add(`e2e/${spec.file ?? file}`, spec.title, last === undefined ? 'skip' : status)
      }
    for (const s of suite.suites ?? []) walk(s, suite.file ?? file)
  }
  for (const s of JSON.parse(readFileSync(pw, 'utf8')).suites) walk(s, s.file)
}

const rank = { fail: 3, skip: 2, 'expected-fail': 1, pass: 0 }
const verdictOf = (list) => {
  const worst = list.reduce((w, r) => (rank[r.status] > rank[w] ? r.status : w), 'pass')
  return list.length === 0 ? 'NOT AUTOMATED' : worst === 'fail' ? 'FAIL' : worst === 'skip' ? 'SKIPPED' : worst === 'expected-fail' ? 'pass + expected failure' : 'pass'
}
const short = (f) => f.replace(/^.*\/(src|e2e|test|packages|scripts)\//, '$1/')
const rows = [...ids].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((id) => {
  const direct = results.get(id) ?? []
  const via = direct.length === 0 ? (REUSED[id] ?? []).flatMap((r) => results.get(r) ?? []) : []
  const list = direct.length > 0 ? direct : via
  const where = [...new Set(list.map((r) => short(r.file)))].join(', ')
  const note = via.length > 0 ? ` (reused: ${REUSED[id].join(', ')})` : ''
  return `| ${id} | ${list.length} | ${verdictOf(list)} | ${where}${note} |`
})
const covered = (id) => (results.get(id)?.length ?? 0) > 0 || (REUSED[id] ?? []).some((r) => (results.get(r)?.length ?? 0) > 0)
const counts = {}
for (const line of rows) {
  const v = line.split('|')[3].trim()
  counts[v] = (counts[v] ?? 0) + 1
}
console.log(`Automated ${[...ids].filter(covered).length} of ${ids.size} ids\n`)
console.log(Object.entries(counts).map(([k, v]) => `${k}: ${v}`).join(', ') + '\n')
console.log('| TC | tests | result | files |\n|---|---|---|---|')
console.log(rows.join('\n'))
