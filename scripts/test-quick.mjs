// pnpm test:quick [ref]: the quick check while developing (test-speed FR-007, design.md §Interfaces, ADR-004).
// It runs the Vitest files related to the files changed since `ref` (default main) and the E2E specs those files
// select, on the parallel and serial projects (never final). It does not replace the full gate.
//
// Changed files = `git diff <ref>...HEAD` + staged and unstaged changes + untracked files, found here and handed to
// `vitest related`, so every runner sees the same list (vitest's own --changed was not relied on for that).
//
// E2E specs = the globs of e2e/quick-map.json for each changed path (longest prefix wins) ∪ changed e2e/*.spec.ts ∪
// the specs that import a changed e2e file. The union is built here and passed as file filters: Playwright 1.65
// intersects --only-changed with file filters (`playwright test vc-chains --only-changed=main` with only e2e/lib/tl.ts
// changed lists 0 tests), so --only-changed would drop the mapped specs.
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FINAL_SPECS } from '../e2e/lib/projects.ts'
import { EXIT_E2E_ACTIVE, busyMessage, findE2eRun } from './lib/e2e-lock.ts'
import { changedTestFiles, chooseRef, expandSpecs, importsOf, repeatCount, resolveSpecs, specsImporting } from './lib/quick-map.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const SHARED_LINE = 'shared code changed: run the full gate before review'
// Paths outside apps/ and packages/ that every spec or test depends on.
const SHARED_OTHER = [/^e2e\/playwright\.config\.ts$/, /^e2e\/global-setup\.ts$/, /^scripts\/(e2e-servers|db-start)\.mjs$/, /^package\.json$/, /^pnpm-(lock|workspace)\.yaml$/, /^supabase\//]
const PACKAGES = [
  { name: '@investhesis/domain', dir: 'packages/domain/' },
  { name: '@investhesis/api', dir: 'apps/api/' },
  { name: '@investhesis/web', dir: 'apps/web/' },
]

const started = Date.now()
const rev = (name) => {
  const run = spawnSync('git', ['rev-parse', '--verify', '--quiet', name], { cwd: root, encoding: 'utf8' })
  return run.status === 0 ? run.stdout.trim() : null
}
const { ref, note: refNote } = chooseRef(process.argv[2], rev('main'), rev('HEAD')) // CASH-R5
if (refNote) console.log(`test:quick: ${refNote}`)
const repeat = repeatCount(process.env.TEST_QUICK_REPEAT) // race finder, AI-R6

// Never beside an E2E run (test-gate.md): its browsers, servers and database load made the Vitest suites time out.
const e2eRun = findE2eRun(root)
if (e2eRun) {
  console.error(busyMessage('test:quick', e2eRun))
  process.exit(EXIT_E2E_ACTIVE)
}

function git(...args) {
  const run = spawnSync('git', args, { cwd: root, encoding: 'utf8' })
  return { ok: run.status === 0, lines: run.stdout.split('\n').filter(Boolean) }
}

if (ref.startsWith('-') || !git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`).ok) {
  console.error(`test:quick: "${ref}" is not a git commit, branch or tag. Usage: pnpm test:quick [ref] (default main)`)
  process.exit(2)
}

const changed = [
  ...new Set([
    ...git('diff', '--name-only', `${ref}...HEAD`).lines,
    ...git('diff', '--name-only', 'HEAD').lines,
    ...git('ls-files', '--others', '--exclude-standard').lines,
  ]),
].sort()

console.log(`test:quick: ${changed.length} changed file(s) since ${ref}`)

// --- Vitest ---------------------------------------------------------------------------------------------------------
const appFiles = changed.filter((p) => /^(apps|packages)\//.test(p))
const domainChanged = changed.some((p) => p.startsWith('packages/domain/'))
const vitestRuns = PACKAGES.filter((pkg) => domainChanged || changed.some((p) => p.startsWith(pkg.dir))).map((pkg) => ({
  label: pkg.name,
  reason: changed.some((p) => p.startsWith(pkg.dir)) ? pkg.dir : 'packages/domain/ (used by every package)',
  args: ['--filter', pkg.name, 'exec', 'vitest', 'related', '--run', '--passWithNoTests', ...appFiles.map((p) => join(root, p))],
  // The changed test files run again (repeat - 1) times on their own, so a race in them shows here (AI-R6).
  again: repeat > 1 ? changedTestFiles(changed, pkg.dir) : [],
}))
const helperFiles = changed.filter((p) => /^(e2e|scripts)\/lib\//.test(p) || p === 'e2e/vitest.config.mts')
if (helperFiles.length > 0)
  vitestRuns.push({
    label: 'e2e-lib (pure helpers)',
    reason: 'e2e/lib/ or scripts/lib/',
    args: ['exec', 'vitest', 'related', '--run', '--passWithNoTests', '--config', 'e2e/vitest.config.mts', ...helperFiles.map((p) => join(root, p))],
  })

// --- E2E ------------------------------------------------------------------------------------------------------------
const map = JSON.parse(readFileSync(join(root, 'e2e/quick-map.json'), 'utf8'))
const e2eDir = join(root, 'e2e')
const specFiles = readdirSync(e2eDir).filter((f) => f.endsWith('.spec.ts'))
const libFiles = readdirSync(join(e2eDir, 'lib')).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
const imports = Object.fromEntries(
  [...specFiles.map((f) => `e2e/${f}`), ...libFiles.map((f) => `e2e/lib/${f}`)].map((f) => [f, importsOf(f, readFileSync(join(root, f), 'utf8'))]),
)

const reasons = new Map() // spec file -> reasons
const addSpec = (file, reason) => reasons.set(file, [...(reasons.get(file) ?? []), reason])
for (const path of changed) {
  const { specs } = resolveSpecs([path], map)
  const prefix = Object.keys(map).filter((p) => path.startsWith(p)).sort((a, b) => b.length - a.length)[0]
  for (const file of expandSpecs(specs, specFiles)) addSpec(file, file === path.slice(4) ? 'changed' : prefix)
  if (path.startsWith('e2e/') && !path.endsWith('.spec.ts') && !path.endsWith('.test.ts'))
    for (const file of specsImporting([path], imports)) addSpec(file, `imports ${path}`)
}
const finalOnly = [...reasons.keys()].filter((f) => FINAL_SPECS.includes(f))
for (const f of finalOnly) reasons.delete(f)
const specsToRun = [...reasons.keys()].sort()

const { unmapped } = resolveSpecs(changed, map)
const shared = [...unmapped, ...changed.filter((p) => SHARED_OTHER.some((r) => r.test(p)))]
const gateOnly = [...finalOnly.map((f) => `e2e/${f} (final project)`), ...changed.filter((p) => /^scripts\/[^/]+\.test\.ts$/.test(p)).map((p) => `${p} (test:supabase)`)]

// --- Report and run -------------------------------------------------------------------------------------------------
if (vitestRuns.length > 0) {
  console.log('\nVitest:')
  for (const run of vitestRuns) console.log(`  ${run.label}  <- ${run.reason}`)
}
if (specsToRun.length > 0) {
  console.log(`\nE2E specs (projects parallel + serial, each run ${repeat} time(s); TEST_QUICK_REPEAT=1 turns the repeat off):`)
  for (const file of specsToRun) console.log(`  ${file}  <- ${[...new Set(reasons.get(file))].join(', ')}`)
}
if (gateOnly.length > 0) {
  console.log('\ncovered only by the full gate:')
  for (const p of gateOnly) console.log(`  ${p}`)
}
if (shared.length > 0) {
  console.log(`\n${SHARED_LINE}`)
  for (const p of shared) console.log(`  ${p}`)
}

if (vitestRuns.length === 0 && specsToRun.length === 0) {
  console.log('\nnothing to test')
  process.exit(0)
}

const results = []
const run = (label, cmd, args) => {
  console.log(`\n> ${label}`)
  const status = spawnSync(cmd, args, { cwd: root, stdio: 'inherit' }).status
  results.push({ label, ok: status === 0 })
}
for (const v of vitestRuns) {
  run(`vitest ${v.label}`, 'pnpm', v.args)
  if (!results.at(-1).ok || !v.again?.length) continue
  for (let i = 2; i <= repeat && results.at(-1).ok; i++)
    run(`vitest ${v.label}, changed test files, run ${i} of ${repeat}`, 'pnpm', ['--filter', v.label, 'exec', 'vitest', 'run', '--passWithNoTests', ...v.again])
}
if (specsToRun.length > 0) {
  run('db:start', 'node', ['scripts/db-start.mjs'])
  if (results.at(-1).ok) {
    const filters = specsToRun.map((f) => `/${f.replace(/[.]/g, '\\.')}$`)
    run('playwright', 'pnpm', ['exec', 'playwright', 'test', '--config', 'e2e/playwright.config.ts', '--project=parallel', '--project=serial', `--repeat-each=${repeat}`, ...filters])
  }
}

const seconds = ((Date.now() - started) / 1000).toFixed(1)
console.log(`\ntest:quick summary (${seconds} s):`)
for (const r of results) console.log(`  ${r.ok ? 'pass' : 'FAIL'}  ${r.label}`)
process.exit(results.every((r) => r.ok) ? 0 : 1)
