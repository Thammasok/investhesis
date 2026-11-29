// Builds the pass/fail-per-TC table of docs/features/value-chains/v1.1/test-report.md from real runs.
//   node scripts/value-chains-graph-report.mjs            reads e2e/.output/vitest/*.json and e2e/.output/report.json
// Produce the inputs with (repo root):
//   pnpm test:report:unit   (Vitest JSON for domain, api, web)  and  pnpm test:e2e  (Playwright JSON)
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const out = join(root, 'e2e/.output')
const feature = join(root, 'docs/features/value-chains/v1.1')

// The ids this feature owns: every case heading of test-cases.md and every dev-plan case.
const ids = new Set()
for (const [file, re] of [
  [join(feature, 'test-cases.md'), /^### (TC-[UACE]-11\d\d)/gm],
  [join(feature, 'dev-plan.md'), /^\s*- id: (TC-U-11\d\d)/gm],
]) for (const m of readFileSync(file, 'utf8').matchAll(re)) ids.add(m[1])
// Cases whose automation found a defect: the part that fails is withheld from the suite (findings policy), so the id is
// listed with its finding instead of a plain pass. Evidence is in test-report.md.
const FINDINGS = {
  'TC-C-1101': 'F-1', 'TC-C-1102': 'F-2', 'TC-C-1131': 'F-3, F-6', 'TC-C-1133': 'F-4', 'TC-C-1142': 'F-5',
  'TC-E-1107': 'F-7', 'TC-E-1110': 'F-6', 'TC-E-1112': 'F-7', 'TC-E-1120': 'F-9', 'TC-U-1140': 'F-8 (intermittent under coverage)',
}

// The 1100 range belongs to this slice alone (test-cases.md ID scheme), so every file counts.
const ours = () => true

/** @type {Map<string, {file:string,title:string,status:'pass'|'fail'|'expected-fail'}[]>} */
const results = new Map()
const add = (file, title, status) => {
  for (const id of new Set(title.match(/TC-[UACE]-11\d\d/g) ?? [])) {
    if (!ids.has(id) || !ours(file, id)) continue
    results.set(id, [...(results.get(id) ?? []), { file, title, status }])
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
const rows = [...ids].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((id) => {
  const list = results.get(id) ?? []
  const worst = list.reduce((w, r) => (rank[r.status] > rank[w] ? r.status : w), 'pass')
  const where = [...new Set(list.map((r) => r.file.replace(/^.*\/(src|e2e|test|packages)\//, '$1/')))].join(', ')
  const finding = FINDINGS[id] ? ` (withheld part: ${FINDINGS[id]})` : ''
  const verdict = (list.length === 0 ? (FINDINGS[id] ? `FINDING ${FINDINGS[id]} (case withheld)` : 'NOT AUTOMATED') : worst === 'fail' ? 'FAIL' : worst === 'skip' ? 'SKIPPED' : worst === 'expected-fail' ? 'pass + expected failure' : 'pass') + (list.length === 0 ? '' : finding)
  return `| ${id} | ${list.length} | ${verdict} | ${where} |`
})
const counts = { total: ids.size, automated: [...ids].filter((i) => results.has(i)).length }
console.log(`Automated ${counts.automated} of ${counts.total} ids\n`)
console.log('| TC | tests | result | files |\n|---|---|---|---|')
console.log(rows.join('\n'))
