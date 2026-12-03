// Runs the Investhesis gate N times and records the wall time of each step (test-speed T-010, NFR-001, NFR-002,
// test-cases.md §0 timing protocol, TC-E-1202..1204, 1207, 1210, 1213, 1214).
//
//   node scripts/gate-timing.mjs --runs 3 [--cold-first] [--warm] [--e2e-only] [--label <name>]
//
// --runs N      back-to-back runs (default 1); a run stops at its first failing step, the series goes on.
// --cold-first  stop the local stack before run 1 (untimed), so run 1 times a cold `pnpm db:start`.
// --warm        one untimed `pnpm build` and `playwright test --list` before the series (timing protocol).
// --e2e-only    time only `pnpm test:e2e` (extra runs for the five-in-a-row check of TC-E-1204).
//
// Wall time is process.hrtime around each child command, never Playwright's own duration. Each run's output, its
// Playwright report, mock-server.log and a snapshot of the fixed mock user's rows before and after `test:e2e`
// (TC-E-1214) go to e2e/.output/speed/<label>-<n>/; every run is appended to e2e/.output/speed/gate-runs.json and the
// table between the gate-timing markers of docs/features/test-speed/v1.0/timings.md is rewritten from it.
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const speedDir = join(root, 'e2e/.output/speed')
const runsFile = join(speedDir, 'gate-runs.json')
const timingsFile = join(root, 'docs/features/test-speed/v1.0/timings.md')
const MOCK_USER = '0192f0a0-0000-7000-8000-000000000001'
const DB_CONTAINER = 'supabase_db_investhesis'

const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const value = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback)
const runs = Number(value('--runs', '1'))
const e2eOnly = flag('--e2e-only')
const label = value('--label', e2eOnly ? 'e2e' : 'gate')
if (!Number.isInteger(runs) || runs < 1) throw new Error(`--runs must be a positive integer, got ${value('--runs')}`)

/** The seven gate commands of CLAUDE.md, in order (step 1 is one timed span). */
const GATE = [
  { name: 'db:start+reset', cmd: 'pnpm db:start && pnpm db:reset' },
  { name: 'test:supabase', cmd: 'pnpm test:supabase' },
  { name: 'lint', cmd: 'pnpm lint' },
  { name: 'typecheck', cmd: 'pnpm typecheck' },
  { name: 'test', cmd: 'pnpm test' },
  { name: 'build', cmd: 'pnpm build' },
  { name: 'test:e2e', cmd: 'pnpm test:e2e' },
]
const steps = e2eOnly ? GATE.filter((s) => s.name === 'test:e2e') : GATE

const sh = (cmd) => spawnSync('sh', ['-c', cmd], { cwd: root, encoding: 'utf8' })
const sha = sh('git rev-parse --short HEAD').stdout.trim()
// docs/ is left out: the series itself rewrites timings.md after each run.
const dirty = sh("git status --porcelain --untracked-files=no -- . ':!docs'").stdout.trim() !== ''

/** Runs one shell command with its output to a log file; resolves with the exit code and the seconds it took. */
function timed(cmd, logFile) {
  return new Promise((resolve) => {
    const log = createWriteStream(logFile)
    const t0 = process.hrtime.bigint()
    const child = spawn('sh', ['-c', cmd], { cwd: root, env: process.env })
    child.stdout.pipe(log, { end: false })
    child.stderr.pipe(log, { end: false })
    child.on('close', (code) => {
      const seconds = Number(process.hrtime.bigint() - t0) / 1e9
      log.end(() => resolve({ code: code ?? 1, seconds }))
    })
  })
}

/** The fixed mock user's settings, stocks and lists, straight from the database (TC-E-1214). */
function mockSnapshot() {
  const sql = `select json_build_object(
    'settings', (select row_to_json(s) from app.user_settings s where s.user_id = '${MOCK_USER}'),
    'stocks', (select coalesce(json_agg(json_build_object('market', market, 'ticker', ticker) order by market, ticker), '[]') from app.stocks where user_id = '${MOCK_USER}'),
    'lists', (select coalesce(json_agg(name order by name), '[]') from app.lists where user_id = '${MOCK_USER}'))`
  const r = spawnSync('docker', ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-At'], { input: sql, encoding: 'utf8', timeout: 15_000 })
  return r.status === 0 ? JSON.parse(r.stdout.trim()) : { error: r.stderr || r.error?.message }
}

/** "Tests  94 passed (94)" lines of Vitest, and Playwright's report stats, as a short result text. */
function resultOf(step, logFile) {
  // oxlint-disable-next-line no-control-regex -- strip terminal colours
  const text = readFileSync(logFile, 'utf8').replace(/\u001b\[[0-9;]*m/g, '')
  if (step === 'test:e2e') {
    const report = join(root, 'e2e/.output/report.json')
    if (!existsSync(report)) return 'no report'
    const s = JSON.parse(readFileSync(report, 'utf8')).stats ?? {}
    return `expected ${s.expected}, unexpected ${s.unexpected}, flaky ${s.flaky}, skipped ${s.skipped}`
  }
  const counts = [...text.matchAll(/^\s*Tests\s+(.+)$/gm)].map((m) => m[1].trim())
  return counts.length > 0 ? counts.join('; ') : ''
}

function readRuns() {
  return existsSync(runsFile) ? JSON.parse(readFileSync(runsFile, 'utf8')) : { runs: [] }
}

const fmt = (s) => (s === undefined ? '' : `${Math.round(s)}`)
const med = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length === 0 ? NaN : s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}

/** Rewrites the table between the markers of timings.md from every recorded run. */
function writeTimings(all) {
  const names = GATE.map((s) => s.name)
  const head = `| Run | Date | Commit | Workers | ${names.join(' | ')} | Total | Result |\n|${'---|'.repeat(names.length + 6)}`
  const rows = all.runs.map((r) => {
    const by = Object.fromEntries(r.steps.map((s) => [s.name, s]))
    const cells = names.map((n) => (by[n] ? `${fmt(by[n].seconds)}${by[n].code === 0 ? '' : ' ✗'}` : '–'))
    return `| ${r.id} | ${r.start.slice(0, 16).replace('T', ' ')} | \`${r.sha}\`${r.dirty ? ' (dirty)' : ''} | ${r.workers} | ${cells.join(' | ')} | ${fmt(r.totalSeconds)} | ${r.interrupted ? `interrupted: ${r.interrupted}` : r.green ? 'green' : `red at ${r.steps.at(-1).name}`} |`
  })
  const latest = all.runs.filter((r) => !r.interrupted).at(-1)?.sha
  const series = all.runs.filter((r) => r.sha === latest && !r.interrupted)
  const gates = series.filter((r) => r.kind === 'gate' && r.green)
  const e2e = series.filter((r) => r.green).map((r) => r.steps.find((s) => s.name === 'test:e2e')?.seconds).filter((x) => x !== undefined)
  const summary = gates.length
    ? `\nAt \`${latest}\`: green full-gate runs: ${gates.length}; median total ${fmt(med(gates.map((r) => r.totalSeconds)))} s (target under 780 s), max ${fmt(Math.max(...gates.map((r) => r.totalSeconds)))} s (target at most 840 s). Median \`test:e2e\` over green runs: ${fmt(med(e2e))} s (target under 650 s).\n`
    : ''
  const block = `<!-- gate-timing:start (written by scripts/gate-timing.mjs from e2e/.output/speed/gate-runs.json) -->\nSeconds per step, wall time from the child process (✗ = the step failed and the run stopped there).\n\n${head}\n${rows.join('\n')}\n${summary}<!-- gate-timing:end -->`
  const text = readFileSync(timingsFile, 'utf8')
  const re = /<!-- gate-timing:start[\s\S]*?<!-- gate-timing:end -->/
  const next = re.test(text) ? text.replace(re, block) : `${text.trimEnd()}\n\n## Full-gate runs (T-010)\n\n${block}\n`
  writeFileSync(timingsFile, next)
}

mkdirSync(speedDir, { recursive: true })
// Keep the machine from idling to sleep while the series runs (macOS; a closed lid on battery still sleeps, and such a
// run is then marked `interrupted` in gate-runs.json by hand, with the reason, and left out of the series).
if (process.platform === 'darwin') spawn('caffeinate', ['-i', '-s', '-w', String(process.pid)], { stdio: 'ignore', detached: true }).unref()
console.log(`gate-timing: ${runs} run(s) of ${steps.map((s) => s.name).join(', ')} at ${sha}${dirty ? ' (dirty tree)' : ''}`)

if (flag('--warm')) {
  console.log('warm-up (untimed): pnpm build, playwright --list')
  sh('pnpm build')
  sh('pnpm exec playwright test --config e2e/playwright.config.ts --list --reporter=line')
}

for (let n = 1; n <= runs; n++) {
  if (n === 1 && flag('--cold-first')) {
    console.log('stopping the local stack (untimed) so run 1 starts cold')
    sh('pnpm db:stop')
  }
  const all = readRuns()
  const id = `${label}-${all.runs.filter((r) => r.id.startsWith(`${label}-`)).length + 1}`
  const dir = join(speedDir, id)
  mkdirSync(dir, { recursive: true })
  const run = { id, kind: e2eOnly ? 'e2e' : 'gate', sha, dirty, workers: process.env.E2E_WORKERS || 'default (4)', start: new Date().toISOString(), steps: [], dir: `e2e/.output/speed/${id}` }
  console.log(`\n${id} (${run.start})`)
  for (const step of steps) {
    if (step.name === 'test:e2e') writeFileSync(join(dir, 'mock-before.json'), JSON.stringify(mockSnapshot(), null, 2))
    const logFile = join(dir, `${step.name.replace(/[^\w-]+/g, '_')}.log`)
    const { code, seconds } = await timed(step.cmd, logFile)
    const result = resultOf(step.name, logFile)
    run.steps.push({ name: step.name, cmd: step.cmd, seconds: Math.round(seconds * 10) / 10, code, result })
    console.log(`  ${step.name.padEnd(15)} ${seconds.toFixed(1).padStart(7)} s  ${code === 0 ? 'ok' : `FAILED (exit ${code})`}  ${result}`)
    if (step.name === 'test:e2e') {
      writeFileSync(join(dir, 'mock-after.json'), JSON.stringify(mockSnapshot(), null, 2))
      for (const f of ['report.json', 'mock-server.log'])
        if (existsSync(join(root, 'e2e/.output', f))) copyFileSync(join(root, 'e2e/.output', f), join(dir, f))
    }
    if (code !== 0) break
  }
  run.totalSeconds = Math.round(run.steps.reduce((s, x) => s + x.seconds, 0) * 10) / 10
  run.green = run.steps.length === steps.length && run.steps.every((s) => s.code === 0)
  console.log(`  total ${run.totalSeconds.toFixed(1)} s, ${run.green ? 'green' : 'RED'}`)
  const next = readRuns()
  next.runs.push(run)
  writeFileSync(runsFile, `${JSON.stringify(next, null, 2)}\n`)
  writeTimings(next)
}
