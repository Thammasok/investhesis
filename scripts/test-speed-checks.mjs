// Command-level and suite-level checks of test-speed v1.0 that need the stack, a Playwright run or a scratch clone
// (test-cases.md TC-A-1205, 1213..1223, TC-E-1205, 1209, 1211, 1212; T-010). Each check prints lines starting with its
// id and records { ok, detail } in e2e/.output/speed/checks.json, which `pnpm test:report:speed` reads.
//
//   node scripts/test-speed-checks.mjs <group>...    groups: workers audit quick probe state-fail order one-worker
//
// Never run two of these (or a gate) at once: each Playwright run uses the fixed E2E ports.
// The quick-check, probe and state-fail groups work in a scratch worktree of HEAD (under the system temp folder,
// removed at the end), so the developer's tree is never touched. The quick-check selection cases put stub `pnpm` and
// `node` commands first on PATH, which record what test:quick would run and exit as told, so the selection and the exit
// codes are checked without running the suites; TC-A-1214, 1215, 1216 and one row of 1219 run for real.
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FINAL_SPECS } from '../e2e/lib/projects.ts'
import { HC_STATES, SFE_STATES, STATES, TL_STATES, VC_STATES, VCG_STATES } from '../e2e/lib/states.ts'
import { collectVerdicts } from './lib/speed-report.ts'
import { flatTests, intervals, overlapping } from './lib/speed-runs.ts'

const root = join(import.meta.dirname, '..')
const speedDir = join(root, 'e2e/.output/speed')
const checksFile = join(speedDir, 'checks.json')
const SHARED = 'shared code changed: run the full gate before review'
const PORTS = [5173, 3000, 5273, 3100]
mkdirSync(speedDir, { recursive: true })
// Keep the machine from idling to sleep during the long runs (macOS; a closed lid still sleeps it, which stalled the
// one-worker run of TS-1).
if (process.platform === 'darwin') spawn('caffeinate', ['-i', '-s', '-w', String(process.pid)], { stdio: 'ignore', detached: true }).unref()

// --- recording ------------------------------------------------------------------------------------------------------
/** @type {Record<string, {ok: boolean, parts: string[]}>} */
const pending = {}
function check(id, ok, detail) {
  const entry = (pending[id] ??= { ok: true, parts: [] })
  entry.ok &&= ok
  entry.parts.push(`${ok ? 'ok' : 'FAILED'}: ${detail}`)
  console.log(`${id} ${ok ? 'pass' : 'FAIL'}  ${detail}`)
}
function save() {
  const all = existsSync(checksFile) ? JSON.parse(readFileSync(checksFile, 'utf8')) : { checks: {} }
  for (const [id, e] of Object.entries(pending)) all.checks[id] = { ok: e.ok, detail: e.parts.join(' / '), at: new Date().toISOString(), sha: git(root, 'rev-parse', '--short', 'HEAD').trim() }
  writeFileSync(checksFile, `${JSON.stringify(all, null, 2)}\n`)
}

// --- helpers --------------------------------------------------------------------------------------------------------
function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}
/** Runs a shell command, returns code, output and seconds. */
function run(cmd, { cwd = root, env = {}, timeout } = {}) {
  const t0 = process.hrtime.bigint()
  const r = spawnSync('sh', ['-c', cmd], { cwd, env: { ...process.env, ...env }, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout })
  // oxlint-disable-next-line no-control-regex -- strip terminal colours
  return { code: r.status ?? 1, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.replace(/\u001b\[[0-9;]*m/g, ''), seconds: Number(process.hrtime.bigint() - t0) / 1e9 }
}
const listening = () => PORTS.filter((p) => run(`lsof -nP -iTCP:${p} -sTCP:LISTEN`).out.trim() !== '')
const mtime = (f) => (existsSync(f) ? statSync(f).mtimeMs : 0)
const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'))

let scratch
/** A worktree of HEAD in a temp folder, with node_modules installed from the store (offline) when `install` is set. */
function worktree(install) {
  if (!scratch) {
    scratch = mkdtempSync(join(tmpdir(), 'speed-wt-'))
    git(root, 'worktree', 'add', '--detach', join(scratch, 'q'), 'HEAD')
    const cleanup = () => {
      spawnSync('git', ['worktree', 'remove', '--force', join(scratch, 'q')], { cwd: root })
      rmSync(scratch, { recursive: true, force: true })
    }
    process.on('exit', cleanup)
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(130))
  }
  const dir = join(scratch, 'q')
  if (install && !existsSync(join(dir, 'node_modules'))) {
    const r = run('pnpm install --frozen-lockfile --offline', { cwd: dir })
    if (r.code !== 0) throw new Error(`pnpm install in the scratch worktree failed:\n${r.out.slice(-2000)}`)
    // The running stack signs with the main tree's git-ignored key; without it the worktree's db:keys makes a new one and
    // `supabase status` there hands the servers keys the stack refuses.
    for (const f of ['apps/api/.env', 'apps/web/.env', 'supabase/signing_keys.json']) if (existsSync(join(root, f))) cpSync(join(root, f), join(dir, f))
  }
  return dir
}
/** Puts the worktree back on the commit it started from, with no change, staged file or untracked file. */
function resetTree(dir, sha) {
  git(dir, 'reset', '--hard', sha)
  git(dir, 'clean', '-fdq', '-e', 'node_modules', '-e', '.env', '-e', '.output')
}
const appendLine = (dir, file, line = '// test-speed quick-check probe') => writeFileSync(join(dir, file), `${readFileSync(join(dir, file), 'utf8')}\n${line}\n`)
const commitAll = (dir, msg) => {
  git(dir, 'add', '-A')
  git(dir, '-c', 'user.name=speed', '-c', 'user.email=speed@example.test', 'commit', '-qm', msg, '--no-verify')
}

/** Stub `pnpm` and `node` (first on PATH): they log their arguments and exit with STUB_VITEST / STUB_PW (default 0). */
function stubs() {
  const dir = mkdtempSync(join(tmpdir(), 'speed-stub-'))
  const body = `#!/bin/sh
printf "%s %s\n" "$(basename "$0")" "$*" >> "$STUB_LOG"
case "$*" in
  *playwright*) exit "\${STUB_PW:-0}" ;;
  *vitest*) exit "\${STUB_VITEST:-0}" ;;
esac
exit 0
`
  for (const name of ['pnpm', 'node']) {
    writeFileSync(join(dir, name), body)
    chmodSync(join(dir, name), 0o755)
  }
  return dir
}
/** Runs test:quick in `dir` with the stubs; returns its output, exit code and the stub calls. */
function quickStub(dir, ref, env = {}) {
  const stubDir = stubs()
  const log = join(stubDir, 'calls.log')
  writeFileSync(log, '')
  const r = run(`"${process.execPath}" --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/test-quick.mjs ${ref ?? ''}`, { cwd: dir, env: { PATH: `${stubDir}:${process.env.PATH}`, STUB_LOG: log, ...env } })
  const calls = readFileSync(log, 'utf8').split('\n').filter(Boolean)
  rmSync(stubDir, { recursive: true, force: true })
  return { ...r, calls }
}
const quickReal = (dir, ref) => run(`"${process.execPath}" --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/test-quick.mjs ${ref ?? ''}`, { cwd: dir })
/** The spec files test:quick printed under "E2E specs". */
const printedSpecs = (out) => (out.split('E2E specs')[1] ?? '').split('\n\n')[0].split('\n').slice(1).map((l) => l.trim().split(/\s+/)[0]).filter((f) => f?.endsWith('.spec.ts'))
const printedPackages = (out) => (out.split('\nVitest:')[1] ?? '').split('\n\n')[0].split('\n').slice(1).map((l) => l.trim().split(/\s+<-/)[0]).filter(Boolean)
const sharedLines = (out) => out.split('\n').filter((l) => l === SHARED).length
const pwCall = (calls) => calls.find((c) => c.includes('playwright'))
const specsIn = (call) => (call ? [...call.matchAll(/\/([\w.-]+)\\\.spec\\\.ts\$/g)].map((m) => `${m[1]}.spec.ts`).sort() : [])
const filesMatching = (dir, re) => readdirSync(join(dir, 'e2e')).filter((f) => f.endsWith('.spec.ts') && re.test(f)).sort()
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())

// --- groups ---------------------------------------------------------------------------------------------------------
const groups = {
  /** TC-A-1205: an invalid E2E_WORKERS stops `pnpm test:e2e` at config load, before any test or server. */
  workers() {
    const report = join(root, 'e2e/.output/report.json')
    for (const value of ['0', '-1', 'abc', '2.5', '4x']) {
      const before = mtime(report)
      const r = run('pnpm test:e2e', { env: { E2E_WORKERS: value }, timeout: 120_000 })
      const left = listening()
      const ok = r.code !== 0 && r.seconds < 15 && r.out.includes('E2E_WORKERS') && r.out.includes(JSON.stringify(value)) && mtime(report) === before && left.length === 0
      check('TC-A-1205', ok, `E2E_WORKERS=${JSON.stringify(value)}: exit ${r.code} in ${r.seconds.toFixed(1)} s, names the variable and value ${r.out.includes(JSON.stringify(value))}, report.json untouched ${mtime(report) === before}, ports left listening [${left.join(', ')}]`)
    }
    const empty = run('pnpm exec playwright test --config e2e/playwright.config.ts --list --reporter=json --project=serial', { env: { E2E_WORKERS: '' } })
    const workers = empty.code === 0 ? JSON.parse(empty.out.slice(empty.out.indexOf('{'))).config.workers : null
    check('TC-A-1205', workers === 4, `E2E_WORKERS="" counts as unset: --list gives ${workers} workers (default 4)`)
  },

  /** TC-A-1213: the hand-run audit finds exactly the fresh states, and is skipped (under 1 s) without E2E_AUDIT. */
  audit() {
    const r1 = run('pnpm test:e2e audit-states', { env: { E2E_AUDIT: '1' } })
    const audit = existsSync(join(root, 'e2e/.output/audit-states.json')) ? readJson(join(root, 'e2e/.output/audit-states.json')) : { writing: [] }
    const backupChanged = audit.writing.filter((f) => Object.keys(f.diff ?? {}).length > 0).map((f) => f.state)
    const writing = audit.writing.map((f) => f.state)
    const fresh = [STATES, HC_STATES, TL_STATES, VC_STATES, VCG_STATES, SFE_STATES].flat().filter((s) => s.fresh).map((s) => s.name)
    const printed = [...r1.out.matchAll(/WRITES[^\n]*/g)].length
    check('TC-A-1213', r1.code === 0 && same(writing, fresh) && fresh.includes('settings-dialog-with-rate') && fresh.includes('undo-toast-visible'), `E2E_AUDIT=1: exit ${r1.code}, ${audit.checked} states checked, ${printed} WRITES lines; writing states [${writing.join(', ')}] (backup changed: [${backupChanged.join(', ')}]) vs fresh flags [${fresh.join(', ')}]`)
    const r2 = run('pnpm test:e2e audit-states')
    const report = readJson(join(root, 'e2e/.output/report.json'))
    const audits = flatTests(report).filter((t) => t.file === 'audit-states.spec.ts')
    const ms = audits.reduce((s, t) => s + t.results.reduce((x, y) => x + (y.duration ?? 0), 0), 0)
    check('TC-A-1213', r2.code === 0 && audits.length > 0 && audits.every((t) => t.status === 'skipped') && ms < 1000, `without E2E_AUDIT: exit ${r2.code}, ${audits.length} audit tests all skipped ${audits.every((t) => t.status === 'skipped')}, ${ms} ms in total`)
  },

  /** TC-A-1214..1223: the quick check in a scratch worktree. */
  quick() {
    const dir = worktree(true)
    const sha = git(dir, 'rev-parse', 'HEAD').trim()
    const chains = 'apps/web/src/features/chains/components/chain-section.tsx'
    const vc = filesMatching(dir, /^vc-/).filter((f) => !FINAL_SPECS.includes(f))

    // TC-A-1214 (real) and TC-A-1215 (3 timed real runs after it, warm caches).
    resetTree(dir, sha)
    appendLine(dir, chains)
    commitAll(dir, 'probe: chains')
    const r = quickReal(dir)
    writeFileSync(join(speedDir, 'quick-run-0.log'), r.out)
    const report = existsSync(join(dir, 'e2e/.output/report.json')) ? readJson(join(dir, 'e2e/.output/report.json')) : { suites: [] }
    const ran = flatTests(report)
    const projects = [...new Set(ran.map((t) => t.project))].sort()
    const files = [...new Set(ran.map((t) => t.file))].sort()
    check('TC-A-1214', r.code === 0 && same(printedPackages(r.out), ['@investhesis/web']) && same(printedSpecs(r.out), vc) && sharedLines(r.out) === 0 && projects.every((p) => p === 'parallel' || p === 'serial') && same(files, vc), `exit ${r.code} in ${r.seconds.toFixed(0)} s; packages [${printedPackages(r.out)}]; specs [${printedSpecs(r.out)}] with reason ${r.out.includes('<- apps/web/src/features/chains/')}; shared lines ${sharedLines(r.out)}; ran projects [${projects}] files [${files}]`)
    const times = []
    for (let i = 0; i < 3; i++) {
      const t = quickReal(dir)
      times.push({ seconds: t.seconds, code: t.code })
      writeFileSync(join(speedDir, `quick-run-${i + 1}.log`), t.out)
    }
    // NFR-006: under 110 s (owner decision 2026-12-03; first 90 s).
    check('TC-A-1215', times.every((t) => t.code === 0 && t.seconds < 110), `stack running, servers started by the command: ${times.map((t) => `${t.seconds.toFixed(1)} s (exit ${t.code})`).join(', ')}; max ${Math.max(...times.map((t) => t.seconds)).toFixed(1)} s (target under 110 s)`)
    writeFileSync(join(speedDir, 'quick-timings.json'), JSON.stringify({ at: new Date().toISOString(), sha, change: chains, runs: times }, null, 2))

    // TC-A-1216 (real): docs only.
    resetTree(dir, sha)
    appendLine(dir, 'docs/todo.md', '<!-- probe -->')
    commitAll(dir, 'probe: docs')
    const reportFile = join(dir, 'e2e/.output/report.json')
    const before = mtime(reportFile)
    const d = quickReal(dir)
    check('TC-A-1216', d.code === 0 && d.out.includes('nothing to test') && !/\n> /.test(d.out) && mtime(reportFile) === before && d.seconds < 10, `exit ${d.code} in ${d.seconds.toFixed(1)} s, prints "nothing to test" ${d.out.includes('nothing to test')}, no runner started ${!/\n> /.test(d.out)}, report.json untouched ${mtime(reportFile) === before}`)

    // TC-A-1217 (stubs): unmapped shared code.
    for (const [file, pkg] of [
      ['apps/web/src/components/layout/app-layout.tsx', '@investhesis/web'],
      ['apps/web/src/lib/number-format.ts', '@investhesis/web'],
      ['apps/api/src/plugins/security.ts', '@investhesis/api'],
    ]) {
      resetTree(dir, sha)
      appendLine(dir, file)
      commitAll(dir, 'probe')
      const q = quickStub(dir)
      const at = q.out.indexOf(SHARED)
      const named = at !== -1 && q.out.slice(at).split('\n').slice(1).some((l) => l.trim() === file)
      check('TC-A-1217', q.code === 0 && sharedLines(q.out) === 1 && named && same(printedPackages(q.out), [pkg]) && same(printedSpecs(q.out), []) && !pwCall(q.calls), `${file}: exit ${q.code}, shared line ${sharedLines(q.out)}x naming the path ${named}, packages [${printedPackages(q.out)}], specs [${printedSpecs(q.out)}]`)
    }

    // TC-A-1218 (stubs): a domain change runs the three packages with `vitest related` and the file list.
    resetTree(dir, sha)
    appendLine(dir, 'packages/domain/src/chains.ts')
    commitAll(dir, 'probe: domain')
    {
      const q = quickStub(dir)
      const vitestCalls = q.calls.filter((c) => c.includes('vitest'))
      const related = vitestCalls.every((c) => c.includes('vitest related --run') && c.includes('packages/domain/src/chains.ts') && !c.includes('--changed'))
      check('TC-A-1218', q.code === 0 && same(printedPackages(q.out), ['@investhesis/domain', '@investhesis/api', '@investhesis/web']) && vitestCalls.length === 3 && related && sharedLines(q.out) === 1, `exit ${q.code}; packages [${printedPackages(q.out)}]; ${vitestCalls.length} vitest calls, each "vitest related --run <changed files>" (not --changed, T-006) ${related}; shared line ${sharedLines(q.out)}x (no packages/domain/ map entry)`)
    }

    // TC-A-1219: exit codes. Q1..Q5 with stubs, then Q4 for real (titles in the output).
    const small = 'e2e/auth-registration-closed.spec.ts'
    const rows = [
      ['Q1', { STUB_VITEST: '0', STUB_PW: '0' }, 0, true],
      ['Q2', { STUB_VITEST: '1', STUB_PW: '0' }, 1, true],
      ['Q3', { STUB_VITEST: '0', STUB_PW: '1' }, 1, true],
      ['Q4', { STUB_VITEST: '1', STUB_PW: '1' }, 1, true],
    ]
    resetTree(dir, sha)
    appendLine(dir, chains)
    commitAll(dir, 'probe: chains')
    for (const [row, env, want, both] of rows) {
      const q = quickStub(dir, undefined, env)
      const ranBoth = q.calls.some((c) => c.includes('vitest')) && !!pwCall(q.calls)
      check('TC-A-1219', (want === 0 ? q.code === 0 : q.code !== 0) && ranBoth === both, `${row} (vitest exit ${env.STUB_VITEST}, playwright exit ${env.STUB_PW}): exit ${q.code}, both runners started ${ranBoth}`)
    }
    resetTree(dir, sha)
    appendLine(dir, 'apps/web/src/lib/save-file.ts')
    commitAll(dir, 'probe: lib')
    {
      const q = quickStub(dir)
      check('TC-A-1219', q.code === 0 && q.calls.some((c) => c.includes('vitest')) && !pwCall(q.calls), `Q5 (vitest passes, no spec selected): exit ${q.code}, playwright not started ${!pwCall(q.calls)}`)
    }
    resetTree(dir, sha)
    const pageTest = 'apps/web/src/features/chains/chains-page.test.tsx'
    writeFileSync(join(dir, pageTest), readFileSync(join(dir, pageTest), 'utf8').replace(/\bit\('/, "it('TC-PROBE-1: planted vitest failure', () => { expect(1).toBe(2) })\nit('"))
    writeFileSync(join(dir, small), readFileSync(join(dir, small), 'utf8').replace(/\btest\('/, "test('TC-PROBE-2: planted playwright failure', () => { expect(1).toBe(2) })\ntest('"))
    commitAll(dir, 'probe: failures')
    {
      const q = quickReal(dir)
      const titles = q.out.includes('TC-PROBE-1: planted vitest failure') && q.out.includes('TC-PROBE-2: planted playwright failure')
      const summary = /FAIL\s+vitest @investhesis\/web/.test(q.out) && /FAIL\s+playwright/.test(q.out)
      check('TC-A-1219', q.code !== 0 && titles && summary, `Q4 for real (planted failures): exit ${q.code}, both failing titles in the output ${titles}, summary names both runners FAIL ${summary}`)
    }

    // TC-A-1220 (stubs): committed, staged, unstaged, untracked and deleted files are all seen.
    const thesis = 'apps/web/src/features/theses/components/thesis-panel.tsx'
    const tl = filesMatching(dir, /^tl-/)
    const states = [
      ['1 committed', () => { appendLine(dir, thesis); commitAll(dir, 'probe') }, true],
      ['2 staged', () => { appendLine(dir, thesis); git(dir, 'add', thesis) }, true],
      ['3 unstaged', () => appendLine(dir, thesis), true],
      ['4 untracked', () => writeFileSync(join(dir, 'apps/web/src/features/theses/thesis-extra.ts'), 'export const extra = 1\n'), true],
      ['5 deleted test file', () => git(dir, 'rm', '-q', 'apps/web/src/features/theses/thesis-static.test.ts'), false],
    ]
    for (const [row, act, wantSpecs] of states) {
      resetTree(dir, sha)
      act()
      const q = quickStub(dir)
      const vitestCall = q.calls.find((c) => c.includes('vitest')) ?? ''
      const named = row.startsWith('4') ? vitestCall.includes('thesis-extra.ts') : true
      const specsOk = wantSpecs ? same(specsIn(pwCall(q.calls)), tl) : !pwCall(q.calls)
      check('TC-A-1220', q.code === 0 && same(printedPackages(q.out), ['@investhesis/web']) && specsOk && named, `row ${row}: exit ${q.code}, packages [${printedPackages(q.out)}], specs ${wantSpecs ? `tl-* ${specsOk}` : `none (a test-only change selects no spec, TC-U-1216) ${specsOk}`}${row.startsWith('4') ? `, untracked file passed to vitest ${named}` : ''}`)
    }

    // TC-A-1221 (stubs): the ref argument.
    resetTree(dir, sha)
    appendLine(dir, chains)
    commitAll(dir, 'C1 chains')
    appendLine(dir, 'docs/todo.md', '<!-- probe -->')
    commitAll(dir, 'C2 docs')
    {
      const a = quickStub(dir, 'HEAD~1')
      check('TC-A-1221', a.code === 0 && a.out.includes('nothing to test') && a.calls.length === 0, `HEAD~1 (docs only in range): exit ${a.code}, "nothing to test" ${a.out.includes('nothing to test')}`)
      const b = quickStub(dir, 'main')
      check('TC-A-1221', b.code === 0 && same(printedPackages(b.out), ['@investhesis/web']) && same(specsIn(pwCall(b.calls)), vc), `main (C1 in range): exit ${b.code}, packages [${printedPackages(b.out)}], vc-* specs ${same(specsIn(pwCall(b.calls)), vc)}`)
      const c = quickStub(dir, 'no-such-ref')
      check('TC-A-1221', c.code !== 0 && c.out.includes('no-such-ref') && c.calls.length === 0, `no-such-ref: exit ${c.code} before any runner (${c.calls.length} calls), message names the ref ${c.out.includes('no-such-ref')}`)
    }

    // TC-A-1222 (stubs): changed specs and helpers are added to the mapped specs.
    const importsTl = readdirSync(join(dir, 'e2e'))
      .filter((f) => f.endsWith('.spec.ts'))
      .filter((f) => {
        const src = readFileSync(join(dir, 'e2e', f), 'utf8')
        const libs = [...src.matchAll(/from '\.\/lib\/([\w-]+\.ts)'/g)].map((m) => m[1])
        return libs.includes('tl.ts') || libs.some((l) => /from '\.\/tl\.ts'/.test(readFileSync(join(dir, 'e2e/lib', l), 'utf8')))
      })
      .filter((f) => !FINAL_SPECS.includes(f))
    const sets = [
      ['1', ['e2e/sl-import.spec.ts'], ['sl-import.spec.ts']],
      ['2', ['e2e/lib/tl.ts'], importsTl],
      ['3', [chains, 'e2e/sl-import.spec.ts'], [...vc, 'sl-import.spec.ts']],
      ['4', [chains, 'e2e/lib/tl.ts'], [...new Set([...vc, ...importsTl])]],
    ]
    for (const [row, files, want] of sets) {
      resetTree(dir, sha)
      for (const f of files) appendLine(dir, f)
      commitAll(dir, 'probe')
      const q = quickStub(dir)
      const got = specsIn(pwCall(q.calls))
      check('TC-A-1222', q.code === 0 && same(got, want), `row ${row} (${files.join(' + ')}): ${got.length} specs, union as expected ${same(got, want)}${same(got, want) ? '' : ` (got [${got}], want [${want}])`}`)
    }

    // TC-A-1223 (stubs): final specs and test:supabase files are left to the full gate.
    for (const file of ['e2e/vc-perf.spec.ts', 'e2e/zz-api-logs.spec.ts', 'scripts/auth-integration.test.ts']) {
      resetTree(dir, sha)
      appendLine(dir, file)
      commitAll(dir, 'probe')
      const q = quickStub(dir)
      const pw = pwCall(q.calls)
      const finalRun = !!pw && (pw.includes('--project=final') || !pw.includes('--project=parallel'))
      const supabase = q.calls.some((c) => c.includes('test:supabase') || c.includes('scripts/vitest.config'))
      check('TC-A-1223', q.code === 0 && !finalRun && !supabase && q.out.includes('covered only by the full gate') && q.out.includes(file), `${file}: exit ${q.code}, final run ${finalRun}, test:supabase started ${supabase}, prints "covered only by the full gate" naming it ${q.out.includes('covered only by the full gate') && q.out.includes(file)}`)
    }
    resetTree(dir, sha)
  },

  /** TC-E-1209: a failing parallel test skips final visibly, and the reports say SKIPPED, not passed. */
  probe() {
    const dir = worktree(true)
    const sha = git(dir, 'rev-parse', 'HEAD').trim()
    resetTree(dir, sha)
    writeFileSync(join(dir, 'e2e/aa-probe.spec.ts'), "import { expect, test } from '@playwright/test'\n\ntest('TC-E-9999: probe', () => {\n  expect(1).toBe(2)\n})\n")
    // The probe plus the five final files: final depends on parallel, which now fails (a full run would also run every other test).
    const r = run('pnpm test:e2e aa-probe zz-api-logs vc-perf vcg-perf i18n-perf sl-perf', { cwd: dir })
    const report = readJson(join(dir, 'e2e/.output/report.json'))
    const finals = flatTests(report).filter((t) => t.project === 'final')
    const vcReport = run(`"${process.execPath}" scripts/value-chains-report.mjs`, { cwd: dir }).out
    const authReport = run(`"${process.execPath}" scripts/user-auth-report.mjs docs/features/user-auth/v1.0`, { cwd: dir }).out
    cpSync(join(dir, 'e2e/.output/report.json'), join(speedDir, 'probe-report.json'))
    // The report script of this tree (the worktree is HEAD, which may not have it yet), on the probe run's report.
    const speed = run(`"${process.execPath}" --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/test-speed-report.mjs --no-features --playwright ${join(speedDir, 'probe-report.json')} --vitest-dir /nonexistent`)
    const vcRow = vcReport.split('\n').find((l) => l.startsWith('| TC-E-923 |')) ?? ''
    const logRow = authReport.split('\n').find((l) => l.startsWith('| TC-E-023 |')) ?? ''
    check('TC-E-1209', r.code !== 0 && finals.length === 5 && finals.every((t) => t.status === 'skipped'), `test:e2e exit ${r.code}; ${finals.length} final tests, all skipped ${finals.every((t) => t.status === 'skipped')}`)
    check('TC-E-1209', vcRow.includes('SKIPPED') && logRow.includes('SKIPPED'), `test:report:vc TC-E-923: "${vcRow.split('|')[3]?.trim()}"; user-auth v1.0 report TC-E-023 (zz-api-logs): "${logRow.split('|')[3]?.trim()}"`)
    check('TC-E-1209', speed.code === 1 && speed.out.includes('TC-E-923 pass -> skip') && speed.out.includes('TC-E-023 pass -> skip'), `test:report:speed exit ${speed.code}, lists "TC-E-923 pass -> skip" ${speed.out.includes('TC-E-923 pass -> skip')} and "TC-E-023 pass -> skip" ${speed.out.includes('TC-E-023 pass -> skip')}`)
    resetTree(dir, sha)
  },

  /** TC-E-1212: a failing state names itself; only its tests fail and the report shows the id as FAIL. */
  'state-fail'() {
    const dir = worktree(true)
    const sha = git(dir, 'rev-parse', 'HEAD').trim()
    resetTree(dir, sha)
    const statesFile = join(dir, 'e2e/lib/states.ts')
    const src = readFileSync(statesFile, 'utf8')
    const anchor = "await expect(page.getByRole('link', { name: 'NVDA', exact: true })).toBeVisible()\n    },\n  },\n  { name: 'concentration-multi-note'"
    if (!src.includes(anchor)) throw new Error('state-fail: the concentration-expanded state changed; update the patch anchor')
    writeFileSync(statesFile, src.replace(anchor, anchor.replace('.toBeVisible()\n', ".toBeVisible()\n      await page.evaluate(() => document.querySelector('main')!.append(Object.assign(document.createElement('img'), { src: 'x' })))\n")))
    const r = run('pnpm test:e2e hc-a11y -g "TC-E-415: no axe"', { cwd: dir })
    const report = readJson(join(dir, 'e2e/.output/report.json'))
    const ran = flatTests(report)
    const failed = ran.filter((t) => t.status === 'unexpected').map((t) => t.title)
    const holdings = run(`"${process.execPath}" scripts/holdings-report.mjs`, { cwd: dir }).out
    const row = holdings.split('\n').find((l) => l.startsWith('| TC-E-415 |')) ?? ''
    const named = r.out.includes('concentration-expanded (light)') && r.out.includes('concentration-expanded (dark)')
    check('TC-E-1212', r.code !== 0 && failed.length === 2 && failed.every((t) => t.includes('— concentration-expanded (')) && ran.length - failed.length === ran.filter((t) => t.status === 'expected').length, `exit ${r.code}; ${failed.length} of ${ran.length} TC-E-415 tests failed: [${failed.join(' | ')}]`)
    check('TC-E-1212', named && row.includes('FAIL'), `the Playwright output names the state ${named}; test:report:holdings TC-E-415 "${row.split('|')[3]?.trim()}"`)
    resetTree(dir, sha)
  },

  /** TC-E-1211: state tests give the same verdicts on one worker with repeats and at the default workers; fresh states seed their own user. */
  order() {
    const runs = existsSync(join(speedDir, 'gate-runs.json')) ? readJson(join(speedDir, 'gate-runs.json')).runs : []
    const ref = [...runs].reverse().find((r) => r.green && existsSync(join(root, r.dir, 'report.json')))
    if (!ref) throw new Error('order: needs a green recorded run (scripts/gate-timing.mjs) as the reference')
    const refTests = flatTests(readJson(join(root, ref.dir, 'report.json')))
    const verdict = (t) => (t.status === 'expected' ? (t.expectedStatus === 'failed' ? 'expected-fail' : 'pass') : t.status === 'skipped' ? 'skip' : 'fail')
    const refVerdict = new Map(refTests.map((t) => [`${t.file} ${t.title}`, verdict(t)]))
    const specs = 'sl-a11y hc-a11y tl-a11y vc-a11y sfe-a11y'
    for (const [label, env, extra] of [
      ['1 worker, --repeat-each=2', { E2E_WORKERS: '1' }, '--repeat-each=2'],
      ['default workers', {}, ''],
    ]) {
      const r = run(`pnpm test:e2e ${specs} --project=parallel ${extra}`, { env })
      const report = readJson(join(root, 'e2e/.output/report.json'))
      cpSync(join(root, 'e2e/.output/report.json'), join(speedDir, `order-${label.startsWith('1') ? 'w1' : 'default'}.json`))
      const ran = []
      const walk = (s, file) => {
        for (const spec of s.specs ?? []) for (const t of spec.tests) ran.push({ file, title: spec.title, t })
        for (const c of s.suites ?? []) walk(c, file)
      }
      for (const s of report.suites) walk(s, s.file)
      const diffs = ran.filter((x) => refVerdict.get(`${x.file} ${x.title}`) !== verdict(x.t)).map((x) => `${x.title}: ${refVerdict.get(`${x.file} ${x.title}`)} -> ${verdict(x.t)}`)
      const notes = ran.flatMap((x) => x.t.results.map((res) => ({ title: x.title, seed: (x.t.annotations ?? []).concat(res.annotations ?? []).find((a) => a.type === 'seed-user')?.description ?? '', worker: res.workerIndex })))
      const workerUsers = new Set(notes.filter((n) => n.seed.startsWith('worker ')).map((n) => n.seed.slice(7)))
      const fresh = notes.filter((n) => n.seed.startsWith('fresh '))
      const freshOwn = fresh.every((n) => !workerUsers.has(n.seed.slice(6)))
      check('TC-E-1211', r.code === 0 && diffs.length === 0 && (label.startsWith('1') ? fresh.length > 0 && freshOwn : true), `${label}: exit ${r.code}, ${ran.length} tests, ${diffs.length} verdicts differ from ${ref.id}${diffs.length ? ` [${diffs.slice(0, 5).join(' | ')}]` : ''}; ${fresh.length} fresh results, each with a user no worker seed used ${freshOwn}`)
    }
  },

  /** TC-E-1205: one worker runs the whole suite green with the baseline verdicts, nothing overlapping in time. */
  'one-worker'() {
    const r = run('pnpm test:e2e', { env: { E2E_WORKERS: '1' } })
    const out = join(speedDir, 'one-worker')
    mkdirSync(out, { recursive: true })
    cpSync(join(root, 'e2e/.output/report.json'), join(out, 'report.json'))
    const report = readJson(join(out, 'report.json'))
    const all = flatTests(report)
    // A skipped test has no worker (index -1), so only results that ran count.
    const indices = new Set(all.flatMap((t) => t.results.map((x) => x.parallelIndex ?? x.workerIndex)).filter((x) => x !== undefined && x >= 0))
    const overlap = overlapping(intervals(all))
    const parity = run(`"${process.execPath}" --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/test-speed-report.mjs --no-features --playwright ${join(out, 'report.json')} --vitest-dir ${join(root, 'e2e/.output/vitest')}`)
    const e2eIds = Object.keys(collectVerdicts({ playwright: report })).length
    writeFileSync(join(out, 'run.json'), JSON.stringify({ at: new Date().toISOString(), seconds: r.seconds, code: r.code, stats: report.stats }, null, 2))
    check('TC-E-1205', r.code === 0 && report.stats.unexpected === 0, `E2E_WORKERS=1 pnpm test:e2e: exit ${r.code} in ${r.seconds.toFixed(0)} s (baseline one-worker 2,453 s), expected ${report.stats.expected}, unexpected ${report.stats.unexpected}, skipped ${report.stats.skipped}`)
    check('TC-E-1205', indices.size <= 1 && overlap.length === 0, `parallel indices [${[...indices]}], ${overlap.length} overlapping test pairs`)
    check('TC-E-1205', parity.code === 0, `parity with the baseline over ${e2eIds} E2E ids: ${(/NFR-004 parity: (\w+)/.exec(parity.out) ?? [])[1]} (${(/same \d+, intended \d+, changed \d+, missing \d+, new \d+/.exec(parity.out) ?? [''])[0]})`)
  },
}

const asked = process.argv.slice(2)
if (asked.length === 0 || asked.some((g) => !(g in groups))) {
  console.error(`usage: node scripts/test-speed-checks.mjs <${Object.keys(groups).join('|')}>...`)
  process.exit(2)
}
try {
  for (const g of asked) {
    console.log(`\n== ${g}`)
    groups[g]()
    save()
  }
} finally {
  save()
}
process.exit(Object.values(pending).every((e) => e.ok) ? 0 : 1)
