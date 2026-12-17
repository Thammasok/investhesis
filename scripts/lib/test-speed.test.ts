/**
 * Script-level cases of test-speed v1.0 (test-cases.md §4, T-010): the Playwright projects as Playwright itself lists
 * them (`--list --reporter=json` loads the config and the specs but starts no server and runs no test), the generated
 * state tests, the sources at the baseline commit against HEAD, the report scripts on fixture reports, the docs and the
 * baseline file. Run by the root `pnpm test` (the e2e-lib step). The command-level cases that need the stack, a
 * scratch clone or a Playwright run are in scripts/test-speed-checks.mjs.
 */
import { execFile, execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import config from '../../e2e/playwright.config.ts'
import { DEFAULT_WORKERS, FINAL_SPECS, workersFrom } from '../../e2e/lib/projects.ts'
import { HC_STATES, SFE_STATES, STATES, TL_STATES, VC_STATES, VCG_STATES } from '../../e2e/lib/states.ts'

const ROOT = join(import.meta.dirname, '../..')
const FEATURE = join(ROOT, 'docs/features/test-speed/v1.0')
const baseline = JSON.parse(readFileSync(join(FEATURE, 'baseline-verdicts.json'), 'utf8'))
const BASE: string = baseline.commit
const CLI = join(ROOT, 'node_modules/@playwright/test/cli.js')

type Listed = { file: string; title: string; project: string; tags: string[] }
type ListRun = { code: number; stdout: string; stderr: string; json?: { config: { workers: number; projects: { name: string }[] }; suites: unknown[] } }

/** `playwright test --list --reporter=json` with extra arguments and E2E_WORKERS set (or unset with `undefined`). */
function list(extra: string[] = [], workers?: string): Promise<ListRun> {
  const env: Record<string, string | undefined> = { ...process.env }
  delete env.E2E_WORKERS
  if (workers !== undefined) env.E2E_WORKERS = workers
  return new Promise((resolve) => {
    execFile(process.execPath, [CLI, 'test', '--config', 'e2e/playwright.config.ts', '--list', '--reporter=json', ...extra], { cwd: ROOT, env, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      const code = error ? (typeof error.code === 'number' ? error.code : 1) : 0
      let json
      try {
        json = code === 0 ? JSON.parse(stdout) : undefined
      } catch {
        json = undefined
      }
      resolve({ code, stdout, stderr, json })
    })
  })
}

type Suite = { file?: string; title?: string; specs?: { title: string; tags?: string[]; tests: { projectName: string }[] }[]; suites?: Suite[] }
function tests(run: ListRun): Listed[] {
  const out: Listed[] = []
  const walk = (s: Suite, file: string, path: string[]) => {
    for (const spec of s.specs ?? []) for (const t of spec.tests) out.push({ file, title: [...path, spec.title].join(' > '), project: t.projectName, tags: spec.tags ?? [] })
    for (const c of s.suites ?? []) walk(c, file, [...path, c.title ?? ''])
  }
  for (const s of (run.json?.suites ?? []) as Suite[]) walk(s, s.file ?? '', [])
  return out
}

const git = (...args: string[]) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const atBase = (path: string) => {
  try {
    return execFileSync('git', ['show', `${BASE}:${path}`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return ''
  }
}
const atHead = (path: string) => readFileSync(join(ROOT, path), 'utf8')
const specFiles = readdirSync(join(ROOT, 'e2e')).filter((f) => f.endsWith('.spec.ts'))

let full: ListRun
beforeAll(async () => {
  full = await list()
}, 60_000)

describe('Playwright projects and placement', () => {
  it('TC-A-1200: the projects are parallel, serial and final, and every test of every spec file is in exactly one of them', () => {
    // Arrange
    const listed = tests(full)
    const keys = (project: string) => listed.filter((t) => t.project === project).map((t) => `${t.file} > ${t.title}`)

    // Act
    const projects = full.json!.config.projects.map((p) => p.name).sort()
    const byProject = ['parallel', 'serial', 'final'].map(keys)
    const all = byProject.flat()

    // Assert
    expect(full.code).toBe(0)
    expect(projects).toEqual(['final', 'parallel', 'serial'])
    for (const k of byProject) expect(new Set(k).size).toBe(k.length)
    expect(new Set(all).size).toBe(all.length)
    expect(all.length).toBe(listed.length)
    expect([...new Set(listed.map((t) => t.file))].sort()).toEqual([...specFiles].sort())
  })

  it('TC-A-1201: final holds exactly the sixteen final files, all their tests, depends on parallel and serial and has one worker', () => {
    // Arrange
    const listed = tests(full)
    const finalProject = config.projects!.find((p) => p.name === 'final')!

    // Act
    const finalFiles = new Set(listed.filter((t) => t.project === 'final').map((t) => t.file))
    const elsewhere = listed.filter((t) => t.project !== 'final' && (FINAL_SPECS as readonly string[]).includes(t.file))

    // Assert
    expect([...FINAL_SPECS].sort()).toEqual(['ai-perf.spec.ts', 'cash-perf.spec.ts', 'ce-perf.spec.ts', 'dt-perf.spec.ts', 'fin-perf.spec.ts', 'i18n-perf.spec.ts', 'nt-perf.spec.ts', 'ov-perf.spec.ts', 'pf-perf.spec.ts', 'sl-perf.spec.ts', 'sr-perf.spec.ts', 'tl-perf.spec.ts', 'ut-perf.spec.ts', 'vc-perf.spec.ts', 'vcg-perf.spec.ts', 'vcm-perf.spec.ts', 'zz-api-logs.spec.ts'])
    expect([...finalFiles].sort()).toEqual([...FINAL_SPECS].sort())
    expect(elsewhere).toEqual([])
    expect([...(finalProject.dependencies ?? [])].sort()).toEqual(['parallel', 'serial'])
    expect(finalProject.workers).toBe(1)
  })

  it('TC-A-1202: the serial project holds exactly the @serial tests: the four mock-user tests, each titled with its TC id', () => {
    // Arrange
    const listed = tests(full)

    // Act
    const serial = listed.filter((t) => t.project === 'serial')
    const tagged = listed.filter((t) => t.tags.includes('serial'))

    // Assert
    expect(serial.map((t) => t.title).sort()).toEqual(tagged.map((t) => t.title).sort())
    expect(serial.map((t) => `${t.file}: ${/TC-[UACE]-\d+/.exec(t.title)?.[0]}`).sort()).toEqual([
      'auth-mock-mode.spec.ts: TC-E-028',
      'hc-holdings.spec.ts: TC-E-422',
      'i18n-switch.spec.ts: TC-E-1022',
      'sl-resilience.spec.ts: TC-E-129',
    ])
    for (const t of serial) expect(t.title.split(' > ').at(-1)).toMatch(/^TC-/)
  })

  it('TC-A-1203: workers default to 4, serial and final run on one worker, parallel is fullyParallel, and nothing retries', () => {
    // Arrange
    const projects = Object.fromEntries(config.projects!.map((p) => [p.name, p]))
    const sources = [...specFiles.map((f) => `e2e/${f}`), ...readdirSync(join(ROOT, 'e2e/lib')).map((f) => `e2e/lib/${f}`), 'e2e/global-setup.ts'].filter((f) => !f.endsWith('.test.ts'))
    const configText = atHead('e2e/playwright.config.ts')

    // Act
    const retryUse = sources.filter((f) => /\bretries\s*:|\.retry\b|\bretry\s*:/.test(atHead(f)))

    // Assert
    expect(full.json!.config.workers).toBe(DEFAULT_WORKERS)
    expect(DEFAULT_WORKERS).toBe(4)
    expect(config.workers).toBe(workersFrom(process.env))
    expect(projects.serial!.workers).toBe(1)
    expect(projects.final!.workers).toBe(1)
    expect(projects.parallel!.fullyParallel).toBe(true)
    expect(projects.parallel!.workers).toBeUndefined()
    expect(config.retries).toBe(0)
    for (const p of config.projects!) expect(p.retries ?? 0).toBe(0)
    expect(retryUse).toEqual([])
    expect(configText).not.toMatch(/rate limits? (are|is) per IP|rate limits? force|one worker because/i)
  })

  it('TC-A-1204: E2E_WORKERS unset, 1, 4, 6 and 10 give that worker count; a padded " 6 " is refused naming the variable', async () => {
    // Arrange
    const values = [undefined, '1', '4', '6', '10'] as const

    // Act
    const runs = await Promise.all(values.map((v) => list(['--project=serial'], v)))
    const padded = await list(['--project=serial'], ' 6 ')

    // Assert
    expect(runs.map((r) => r.code)).toEqual([0, 0, 0, 0, 0])
    expect(runs.map((r) => r.json!.config.workers)).toEqual([4, 1, 4, 6, 10])
    expect(padded.code).not.toBe(0)
    expect(padded.stdout + padded.stderr).toMatch(/E2E_WORKERS/)
    expect(padded.stdout + padded.stderr).toContain('" 6 "')
  }, 60_000)

  it('TC-A-1206: a file filter, -g on an id, -g on one state and --project=serial each list exactly what they name', async () => {
    // Act
    const [file, id, state, serial] = await Promise.all([list(['sl-import']), list(['-g', 'TC-E-109']), list(['-g', 'TC-E-415.*concentration-expanded']), list(['--project=serial'])])

    // Assert
    expect(tests(file).length).toBeGreaterThan(0)
    expect(new Set(tests(file).map((t) => t.file))).toEqual(new Set(['sl-import.spec.ts']))
    expect(tests(id).length).toBeGreaterThan(0)
    for (const t of tests(id)) expect(t.title).toContain('TC-E-109')
    expect(tests(state).map((t) => t.title.split(' > ').at(-1)).sort()).toEqual([
      'TC-E-415: no axe violations on a holdings or concentration state — concentration-expanded (dark)',
      'TC-E-415: no axe violations on a holdings or concentration state — concentration-expanded (light)',
    ])
    expect(tests(serial).length).toBe(4)
    for (const t of tests(serial)) expect(t.project).toBe('serial')
  }, 60_000)
})

describe('state tests', () => {
  const LISTS: Record<string, readonly { name: string }[]> = { STATES, HC_STATES, TL_STATES, VC_STATES, VCG_STATES, SFE_STATES }
  /** The state-looping tests (one loop per id at the baseline) and the state list each now walks, with its variants. */
  const LOOPS: { file: string; id: string; title: string; list: string; variants: string[]; superset?: boolean }[] = [
    { file: 'sl-a11y.spec.ts', id: 'TC-E-124', title: 'no axe violations on a stock-lists screen or state', list: 'STATES', variants: ['light', 'dark'] },
    { file: 'sl-responsive.spec.ts', id: 'TC-E-118', title: 'no page-level horizontal scroll at 360 px (and 320 px smoke)', list: 'STATES', variants: [], superset: true },
    { file: 'hc-a11y.spec.ts', id: 'TC-E-415', title: 'no axe violations on a holdings or concentration state', list: 'HC_STATES', variants: ['light', 'dark'] },
    { file: 'hc-responsive.spec.ts', id: 'TC-E-417', title: 'no page-level horizontal scroll and nothing past the viewport', list: 'HC_STATES', variants: [] },
    { file: 'tl-a11y.spec.ts', id: 'TC-E-712', title: 'no axe violations on a thesis state', list: 'TL_STATES', variants: ['light', 'dark'] },
    { file: 'vc-a11y.spec.ts', id: 'TC-E-918', title: 'no axe violations on a value chains state', list: 'VC_STATES', variants: ['light', 'dark'] },
    { file: 'sfe-a11y.spec.ts', id: 'TC-E-519', title: 'no axe violations on a search, filter or export state', list: 'SFE_STATES', variants: ['light', 'dark'] },
    { file: 'vcg-a11y.spec.ts', id: 'TC-E-1111', title: 'no axe violations on a Graph state', list: 'VCG_STATES', variants: ['light', 'dark'] },
    { file: 'i18n-a11y.spec.ts', id: 'TC-E-1009', title: 'no axe violation on a stock lists state in Thai', list: 'STATES', variants: ['light', 'dark'] },
    { file: 'i18n-a11y.spec.ts', id: 'TC-E-1009', title: 'no axe violation on a holdings and concentration state in Thai', list: 'HC_STATES', variants: ['light', 'dark'] },
    { file: 'i18n-a11y.spec.ts', id: 'TC-E-1009', title: 'no axe violation on a thesis log state in Thai', list: 'TL_STATES', variants: ['light', 'dark'] },
    { file: 'i18n-a11y.spec.ts', id: 'TC-E-1009', title: 'no axe violation on a value chains state in Thai', list: 'VC_STATES', variants: ['light', 'dark'] },
    { file: 'i18n-responsive.spec.ts', id: 'TC-E-1011', title: 'a stock-lists state has no overflow and no clipped text in Thai', list: 'STATES', variants: [] },
    { file: 'i18n-responsive.spec.ts', id: 'TC-E-1011', title: 'a holdings state has no overflow and no clipped text in Thai', list: 'HC_STATES', variants: [] },
    { file: 'i18n-responsive.spec.ts', id: 'TC-E-1011', title: 'a thesis state has no overflow and no clipped text in Thai', list: 'TL_STATES', variants: [] },
    { file: 'i18n-responsive.spec.ts', id: 'TC-E-1011', title: 'a value chain state has no overflow and no clipped text in Thai', list: 'VC_STATES', variants: [] },
  ]

  it.each(LOOPS.map((l) => [`${l.id} (${l.list}, ${l.file})`, l] as const))('TC-A-1207: %s has one test per state × variant, titled "<id>: <title> — <state> (<variant>)"', (_, loop) => {
    // Arrange
    const names = LISTS[loop.list]!.map((s) => s.name)
    const prefix = `${loop.id}: ${loop.title} — `
    const titles = tests(full)
      .filter((t) => t.file === loop.file)
      .map((t) => t.title.split(' > ').at(-1)!)
      .filter((t) => t.startsWith(prefix))

    // Act
    const parsed = titles.map((t) => /^(.+?)(?: \((light|dark)\))?$/.exec(t.slice(prefix.length))!)
    const states = new Set(parsed.map((m) => m[1]))

    // Assert
    if (loop.superset) for (const n of names) expect(states).toContain(n)
    else {
      expect([...states].sort()).toEqual([...names].sort())
      expect(titles).toHaveLength(names.length * Math.max(loop.variants.length, 1))
    }
    for (const m of parsed) {
      if (loop.variants.length > 1) expect(m[2]).toMatch(/^(light|dark)$/)
      else expect(m[2]).toBeUndefined()
    }
  })

  it('TC-A-1207: every test title is unique within its project across the whole suite', () => {
    // Arrange
    const keys = tests(full).map((t) => `${t.project} ${t.file} ${t.title}`)

    // Assert
    expect(new Set(keys).size).toBe(keys.length)
  })
})

/** The checks a spec makes, normalised: axe options, matchers with their literal arguments, viewport widths, comparison thresholds, theme lists. */
function checkTokens(src: string): string[] {
  const norm = (s: string) => s.replace(/\s+/g, ' ').replace(/"/g, "'").replace(/,\s*\)/g, ')').trim()
  const out: string[] = []
  for (const m of src.matchAll(/\.(withTags|include|exclude|disableRules|withRules)\(([^)]*)\)/g)) out.push(`axe.${m[1]}(${norm(m[2]!)})`)
  // A bare identifier argument is the loop variable or a renamed local, so it is normalised away (a pure move).
  for (const m of src.matchAll(/\.(not\.)?(to[A-Za-z]+)\(([^()]*)\)/g)) out.push(`${m[1] ?? ''}${m[2]}(${norm(m[3]!).replace(/^\w+$/, 'x')})`)
  for (const m of src.matchAll(/width:\s*([\d_]+)/g)) out.push(`width ${m[1]}`)
  for (const m of src.matchAll(/(>=|<=|<|>)\s*(\d+(?:\.\d+)?)\b/g)) out.push(`cmp ${m[1]} ${m[2]}`)
  for (const _ of src.matchAll(/\[\s*'light'\s*,\s*'dark'\s*\]/g)) out.push('themes light,dark')
  return out
}

describe('the checks are unchanged since the baseline', () => {
  const LOOPING = ['sl-a11y', 'sl-responsive', 'hc-a11y', 'hc-responsive', 'tl-a11y', 'tl-responsive', 'vc-a11y', 'vc-responsive', 'sfe-a11y', 'sfe-responsive', 'i18n-a11y', 'i18n-responsive', 'vcg-a11y', 'vcg-responsive'].map((f) => `e2e/${f}.spec.ts`)
  /** Reviewed differences: each is a pure move or an added, stricter check, never a removed or loosened one. */
  const REVIEWED: Record<string, { removed: string[]; added: string[]; why: string }> = {
    'e2e/sl-a11y.spec.ts': { removed: ['toHaveCount(x)', 'toBeLessThan(x)', 'cmp < 200', 'cmp >= 200', 'cmp > 200'], added: [], why: 'TC-E-126 moved to sl-perf.spec.ts (final project, T-007); checked there below' },
    'e2e/vc-responsive.spec.ts': { removed: [], added: ['width 1024'], why: 'the 1024 px collapsed-sidebar step became its own state object ({ width: 1024, collapsed: true }); the widths are the same' },
    'e2e/i18n-responsive.spec.ts': { removed: ["toEqual(['หุ้น', 'การกระจุกตัว', 'ห่วงโซ่คุณค่า', 'รายการ', 'นำเข้า/ส่งออก'])"], added: ["toEqual(['หุ้น', 'รายการโปรด', 'พอร์ต', 'การกระจุกตัว', 'ห่วงโซ่คุณค่า', 'รายการ', 'บันทึก', 'นำเข้า/ส่งออก'])"], why: 'favorite-stocks T-004, portfolios T-007 and stock-notes T-006: the sidebar has a Favorites entry and a Portfolios entry after Stocks and a Notes entry after Lists, so the expected Thai nav labels list three more' },
    'e2e/i18n-a11y.spec.ts': { removed: [], added: ["toHaveAttribute('data-state', 'open')"], why: 'TC-E-1009 now waits for the account menu to finish opening before axe (F-I18N-5 retired, owner 2026-12-03): an added wait, no check removed' },
  }

  it.each(LOOPING)('TC-A-1208: %s makes the same checks as at the baseline (axe options, matchers, widths, thresholds, themes)', (file) => {
    // Arrange
    const base = new Set(checkTokens(atBase(file)))
    const head = new Set(checkTokens(atHead(file)))

    // Act
    const removed = [...base].filter((t) => !head.has(t))
    const added = [...head].filter((t) => !base.has(t))

    // Assert
    expect(base.size).toBeGreaterThan(0)
    expect({ removed, added }).toEqual({ removed: REVIEWED[file]?.removed ?? [], added: REVIEWED[file]?.added ?? [] })
  })

  it('TC-A-1208: the checks TC-E-126 took out of sl-a11y are all in sl-perf', () => {
    // Arrange
    const perf = new Set(checkTokens(atHead('e2e/sl-perf.spec.ts')))

    // Assert
    // `cmp >= 200` is the one reviewed difference (REVIEWED_THRESHOLDS, data-tables T-002): it waits for 50 rows now.
    for (const t of REVIEWED['e2e/sl-a11y.spec.ts']!.removed.filter((token) => token !== 'cmp >= 200')) expect(perf).toContain(t)
    expect(perf).toContain('cmp >= 50')
  })

  /** The timeout values of a source: `setTimeout(n)`, `timeout: n`, and `test.slow(` as "slow". */
  const timeouts = (src: string) => [...src.matchAll(/(setTimeout\(|timeout:\s*|test\.slow\()([\d_]*)/g)].map((m) => (m[1]!.startsWith('test.slow') ? Infinity : Number(m[2]!.replace(/_/g, '') || 0)))
  /** New since the baseline and run by hand only (skipped in the gate), so its timeout loosens nothing. */
  const HAND_RUN = new Set(['e2e/audit-states.spec.ts'])
  /** Reviewed timeouts above the baseline: a spec that now measures up to three rounds needs room for them, its budgets unchanged. */
  const REVIEWED_TIMEOUTS: Record<string, { max: number; why: string }> = {
    'e2e/i18n-perf.spec.ts': { max: 900_000, why: 'owner decision 2026-12-14: the final timing specs measure up to three rounds (bestOf in e2e/lib/quiet.ts) and assert on the first round within budget, or on the last; the round check repeats the same budgets (three rounds of 30 switches, each after a wait for a quiet CPU)' },
  }

  it('TC-A-1209: no timeout grew and no test.slow was added in any E2E file; no state-looping spec sets a timeout over 60 s', () => {
    // Arrange
    const files = [...specFiles.map((f) => `e2e/${f}`), ...readdirSync(join(ROOT, 'e2e/lib')).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).map((f) => `e2e/lib/${f}`), 'e2e/playwright.config.ts', 'e2e/global-setup.ts']

    // Act
    const grown = files
      .filter((f) => !HAND_RUN.has(f))
      // A file that did not exist at the baseline has no timeout to grow; its own timeouts are the first ones.
      .filter((f) => atBase(f) !== '')
      .flatMap((f) => {
        const before = Math.max(0, REVIEWED_TIMEOUTS[f]?.max ?? 0, ...timeouts(atBase(f)))
        return timeouts(atHead(f))
          .filter((t) => t > before)
          .map((t) => `${f}: ${t} (baseline max ${before})`)
      })
    const longLoops = LOOPING.flatMap((f) => timeouts(atHead(f)).filter((t) => t > 60_000).map((t) => `${f}: ${t}`))

    // Assert
    expect(grown).toEqual([])
    expect(longLoops).toEqual([])
  })

  /** The source of the test whose title starts with `id`, up to the next test or describe. */
  const body = (src: string, id: string) => {
    const start = src.indexOf(`'${id}:`)
    if (start === -1) return ''
    const rest = src.slice(start + 1)
    const end = rest.search(/\n\s*test(\.fail|\.skip)?\(|\n\s*test\.describe\(|\nstateTests\(/)
    return end === -1 ? rest : rest.slice(0, end)
  }
  /**
   * Reviewed differences in a timing test, by id: tokens that leave and tokens that join. Every time bound and request
   * count stays as it was; only what the test waits for may change, with the reason.
   */
  const REVIEWED_THRESHOLDS: Record<string, { removed: string[]; added: string[]; why: string }> = {
    'TC-E-126': {
      removed: ['cmp >= 200'],
      added: ['cmp >= 50', 'toBeVisible()', 'cmp < 200', 'cmp < 200', 'cmp <= 200', 'cmp > 1'],
      why: 'data-tables v1.0 T-002: the stock table shows 50 rows a page, so the render is done when the first page of the 200 stocks is in the DOM, and the page asserts "1–50 of 200"; the 200 ms render and sort bounds and the long-task bound are unchanged. owner decision 2026-12-14: the final timing specs measure up to three rounds (bestOf in e2e/lib/quiet.ts) and assert on the first round within budget, or on the last; the round check repeats the same budgets: the render, sort and long-task bounds once more, and `round > 1` (a further round reloads)',
    },
    'TC-E-1016': {
      removed: [],
      added: ['cmp < 200', 'cmp <= 200'],
      why: 'owner decision 2026-12-14: the final timing specs measure up to three rounds (bestOf in e2e/lib/quiet.ts) and assert on the first round within budget, or on the last; the round check repeats the same budgets: the 200 ms p95 and the 200 ms long-task bound once more',
    },
    'TC-E-923': {
      removed: ['toBeLessThan(x)'],
      added: ['toBeLessThan(budget[name]!)'],
      why: 'owner decision 2026-12-11: the scope regroup budget is 300 ms (its median sat at 202-204 ms on some quiet runs); filter and search keep 200 ms, read from one budget map',
    },
  }
  const THRESHOLDS: { id: string; base: string; head: string }[] = [
    { id: 'TC-E-923', base: 'e2e/vc-perf.spec.ts', head: 'e2e/vc-perf.spec.ts' },
    { id: 'TC-E-1117', base: 'e2e/vcg-perf.spec.ts', head: 'e2e/vcg-perf.spec.ts' },
    { id: 'TC-E-1016', base: 'e2e/i18n-perf.spec.ts', head: 'e2e/i18n-perf.spec.ts' },
    { id: 'TC-E-126', base: 'e2e/sl-a11y.spec.ts', head: 'e2e/sl-perf.spec.ts' },
    { id: 'TC-E-406', base: 'e2e/hc-concentration.spec.ts', head: 'e2e/hc-concentration.spec.ts' },
    { id: 'TC-E-419', base: 'e2e/hc-concentration.spec.ts', head: 'e2e/hc-concentration.spec.ts' },
    { id: 'TC-E-507', base: 'e2e/sfe-concentration.spec.ts', head: 'e2e/sfe-concentration.spec.ts' },
  ]

  it.each(THRESHOLDS.map((t) => [t.id, t] as const))('TC-A-1209: %s keeps every threshold and request count it had at the baseline', (_, t) => {
    // Arrange
    const sort = (xs: string[]) => [...xs].sort()

    // Act
    const reviewed = REVIEWED_THRESHOLDS[t.id]
    const base = checkTokens(body(atBase(t.base), t.id))
    // Each reviewed token leaves once and each added one joins once; everything else must be the same.
    const expected = [...(reviewed?.removed ?? []).reduce((left, token) => { const at = left.indexOf(token); return at === -1 ? left : left.filter((_, i) => i !== at) }, base), ...(reviewed?.added ?? [])]
    const before = sort(expected)
    const after = sort(checkTokens(body(atHead(t.head), t.id)))

    // Assert
    expect(base.length).toBeGreaterThan(0)
    for (const token of reviewed?.removed ?? []) expect(base, `${t.id}: ${reviewed?.why}`).toContain(token)
    expect(after).toEqual(before)
  })
})

describe('auth config and timer cases (FR-003)', () => {
  it('TC-A-1210: supabase/config.toml and the auth timer test files are unchanged since the baseline, but the reviewed TC-A-030 rejection', () => {
    // Act
    const diff = git('diff', '--stat', `${BASE}..HEAD`, '--', 'supabase/config.toml', 'scripts/supabase-auth.test.ts')
    const changed = git('diff', '-U0', `${BASE}..HEAD`, '--', 'scripts/auth-integration.test.ts')
      .split('\n')
      .filter((line) => /^[+-]/.test(line) && !/^(\+\+\+|---)/.test(line))

    // Assert
    expect(diff).toBe('')
    // Second reviewed change (f008423, 2026-12-13): TC-A-314 waits up to 40 s for the mail and has a 120 s timeout on a busy machine; the 61 s sleep and the assertions are untouched.
    // One reviewed change (owner decision 2026-12-11, stock-detail-tabs): TC-A-030 also accepts `refresh_token_not_found`,
    // since Auth can purge the stale token before the reuse; the 11 s wait and the "no session" check are untouched.
    for (const line of changed) expect(line, 'only the TC-A-030 rejection may differ').toMatch(/TC-A-030|\/\/ Assert|guards against|refresh_token_(already_used|not_found)|Assert: Auth may already have purged|either code is a rejection|token, which is the case|toContain\(reuse|toBe\('refresh_token_already_used'\)|const mails = await mailFor\(email, \{ count: 2|The mail can take longer than the default|\}, (90|120)_000\)/)
    expect(changed.some((line) => /11_000|sleep/.test(line))).toBe(false)
  })
})

describe('report scripts fold state tests into one verdict per id (FR-005)', () => {
  /** Script, a TC id it owns, and the spec file its scope accepts. */
  const SCRIPTS = [
    ['stock-lists-report.mjs', 'TC-E-124', 'sl-a11y.spec.ts'],
    ['holdings-report.mjs', 'TC-E-415', 'hc-a11y.spec.ts'],
    ['search-filter-export-report.mjs', 'TC-E-519', 'sfe-a11y.spec.ts'],
    ['thesis-log-report.mjs', 'TC-E-712', 'tl-a11y.spec.ts'],
    ['value-chains-report.mjs', 'TC-E-918', 'vc-a11y.spec.ts'],
    ['value-chains-graph-report.mjs', 'TC-E-1111', 'vcg-a11y.spec.ts'],
    ['i18n-report.mjs', 'TC-E-1009', 'i18n-a11y.spec.ts'],
    ['user-auth-report.mjs', 'TC-E-301', 'auth-sign-in.spec.ts'],
  ] as const
  type Outcome = 'pass' | 'fail' | 'skip' | 'expected-fail' | 'pin-passed'
  const result = (o: Outcome) =>
    ({
      pass: { status: 'expected', expectedStatus: 'passed', results: [{ status: 'passed', retry: 0 }] },
      fail: { status: 'unexpected', expectedStatus: 'passed', results: [{ status: 'failed', retry: 0 }] },
      skip: { status: 'skipped', expectedStatus: 'passed', results: [{ status: 'skipped', retry: 0 }] },
      'expected-fail': { status: 'expected', expectedStatus: 'failed', results: [{ status: 'failed', retry: 0 }] },
      'pin-passed': { status: 'unexpected', expectedStatus: 'failed', results: [{ status: 'passed', retry: 0 }] },
    })[o]
  /** 3 states × 2 variants of `id`; `odd` gives the outcome of the dark copy of the second state. */
  const fixture = (file: string, id: string, odd: Outcome | null) => ({
    suites: [
      {
        title: file,
        file,
        specs: ['s1', 's2', 's3'].flatMap((s) =>
          ['light', 'dark'].map((v) => ({
            title: `${id}${odd === 'expected-fail' || odd === 'pin-passed' ? (s === 's2' && v === 'dark' ? ' [F-X]' : '') : ''}: axe — ${s} (${v})`,
            tests: [{ projectName: 'parallel', ...result(s === 's2' && v === 'dark' && odd ? odd : 'pass') }],
          })),
        ),
      },
    ],
  })
  const FIXTURES: [string, Outcome | null | 'none', string, number][] = [
    ['R1', null, 'pass', 6],
    ['R2', 'fail', 'FAIL', 6],
    ['R3', 'skip', 'SKIPPED', 6],
    ['R4', 'expected-fail', 'pass + expected failure', 6],
    ['R5', 'pin-passed', 'FAIL', 6],
    ['R6', 'none', 'NOT AUTOMATED', 0],
  ]

  let tmp: string
  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), 'speed-reports-'))
  })
  afterAll(() => rmSync(tmp, { recursive: true, force: true }))

  /** Runs a copy of the report script in a scratch tree whose docs/ is the repo's and whose only report is the fixture. */
  function runScript(script: string, report: unknown, name: string): Promise<{ code: number; out: string }> {
    const dir = join(tmp, `${name}-${script}`)
    mkdirSync(join(dir, 'scripts'), { recursive: true })
    mkdirSync(join(dir, 'e2e/.output'), { recursive: true })
    cpSync(join(ROOT, 'scripts', script), join(dir, 'scripts', script))
    symlinkSync(join(ROOT, 'docs'), join(dir, 'docs'))
    writeFileSync(join(dir, 'e2e/.output/report.json'), JSON.stringify(report))
    return new Promise((resolve) => execFile(process.execPath, [join(dir, 'scripts', script)], { cwd: dir }, (error, stdout) => resolve({ code: error ? 1 : 0, out: stdout })))
  }

  const cases = SCRIPTS.flatMap(([script, id, file]) => FIXTURES.map(([name, odd, want, n]) => [`${script} ${name}`, { script, id, file, name, odd, want, n }] as const))

  it.each(cases)('TC-A-1211: %s gives the folded verdict', async (_, c) => {
    // Arrange
    const report = c.odd === 'none' ? { suites: [] } : fixture(c.file, c.id, c.odd)

    // Act
    const { code, out } = await runScript(c.script, report, c.name)
    const row = out.split('\n').find((l) => l.startsWith(`| ${c.id} |`))

    // Assert: user-auth exits 1 while any of its ids is not passing, which the fixture's other ids are; the rest always exit 0
    expect(code).toBe(c.script === 'user-auth-report.mjs' ? 1 : 0)
    expect(row).toBeDefined()
    const [, , tests, verdict] = row!.split('|').map((x) => x.trim())
    expect(verdict).toBe(c.want)
    expect(Number(tests)).toBe(c.n)
  })
})

describe('documentation (FR-008)', () => {
  /** The backticked commands of the "Investhesis gate" paragraph of CLAUDE.md. */
  const gateOf = (text: string) => {
    const para = /\*\*Investhesis gate\*\*[^\n]*/.exec(text)?.[0] ?? ''
    return [...para.matchAll(/`(pnpm [^`]+)`/g)].map((m) => m[1])
  }
  const tableOf = (text: string) => [...text.matchAll(/^\| \d \| `([^`]+)`/gm)].map((m) => m[1])

  it('TC-A-1224: the seven gate commands are the same as at the baseline, in CLAUDE.md and test-gate.md', () => {
    // Act
    const claudeBase = gateOf(atBase('CLAUDE.md'))
    const claudeHead = gateOf(atHead('CLAUDE.md'))
    const gateBase = tableOf(atBase('.claude/rules/test-gate.md'))
    const gateHead = tableOf(atHead('.claude/rules/test-gate.md'))

    // Assert
    expect(claudeHead).toEqual(['pnpm db:start && pnpm db:reset', 'pnpm test:supabase', 'pnpm lint', 'pnpm typecheck', 'pnpm test', 'pnpm build', 'pnpm test:e2e'])
    expect(claudeHead).toEqual(claudeBase)
    expect(gateHead).toEqual(gateBase)
    expect(gateHead).toHaveLength(7)
  })

  it('TC-A-1224: test:e2e is still db-start then playwright with the config, with no added flag', () => {
    // Arrange
    const pkg = JSON.parse(atHead('package.json'))

    // Assert
    expect(pkg.scripts['test:e2e']).toBe('node scripts/db-start.mjs && playwright test --config e2e/playwright.config.ts')
    expect(pkg.scripts['test:quick']).toMatch(/scripts\/test-quick\.mjs/)
  })

  it('TC-A-1224: CLAUDE.md names the two tiers and test-gate.md has the quick-check paragraph', () => {
    // Arrange
    const claude = atHead('CLAUDE.md')
    const gate = atHead('.claude/rules/test-gate.md')

    // Assert
    for (const term of ['E2E_WORKERS', '`parallel`', '`serial`', '`final`', '@serial', 'fresh', 'pnpm test:quick']) expect(claude).toContain(term)
    expect(gate).toMatch(/^## Quick check while developing/m)
  })

  it('TC-A-1224: no sentence in CLAUDE.md or the Playwright config says rate limits force one worker, and i18n-perf is in final', () => {
    // Arrange
    const sentences = [atHead('CLAUDE.md'), atHead('e2e/playwright.config.ts')].flatMap((t) => t.split(/(?<=\.)\s/))
    const oneWorker = /(one worker|workers: 1|single worker)/i

    // Act
    const offending = sentences.filter((s) => /rate.?limit/i.test(s) && oneWorker.test(s) && !/not reached|not hit|is not/i.test(s))

    // Assert
    expect(offending).toEqual([])
    expect(FINAL_SPECS).toContain('i18n-perf.spec.ts')
    expect(atHead('e2e/i18n-perf.spec.ts')).not.toMatch(/the suite runs one worker/)
  })
})

describe('baseline-verdicts.json (NFR-004)', () => {
  it('TC-A-1225: has a commit, a date, the E2E test count and wall time, and the test:supabase count', () => {
    // Assert
    expect(baseline.commit).toMatch(/^[0-9a-f]{7,40}$/)
    expect(Number.isNaN(Date.parse(baseline.date))).toBe(false)
    expect(baseline.e2e.tests).toBeGreaterThan(0)
    expect(baseline.e2e.wallSeconds).toBeGreaterThan(0)
    expect(baseline.vitest.scripts.total).toBeGreaterThan(0)
    expect(git('cat-file', '-t', baseline.commit).trim()).toBe('commit')
  })

  it('TC-A-1225: every entry is an id with a known verdict, no fail, and the ids shared by two features keep their files apart', () => {
    // Arrange
    const entries = Object.entries(baseline.ids) as [string, { verdict: string; tests: number; byFile: Record<string, string> }][]

    // Assert
    expect(entries.length).toBe(baseline.idCount)
    for (const [id, e] of entries) {
      expect(id).toMatch(/^TC-[UACE]-\d+$/)
      expect(['pass', 'expected-fail', 'skip', 'fail']).toContain(e.verdict)
      expect(Object.keys(e.byFile).length).toBeGreaterThan(0)
    }
    expect(entries.filter(([, e]) => e.verdict === 'fail')).toEqual([])
    expect(Object.keys(baseline.ids['TC-U-001'].byFile).length).toBeGreaterThan(1)
  })

  it('TC-A-1225: every expected failure of the baseline is listed in a test report', () => {
    // Arrange
    const reports = git('ls-files', 'docs/features')
      .split('\n')
      .filter((f) => /test-report[^/]*\.md$/.test(f))
      .map((f) => atHead(f))
      .join('\n')
    const pinned = Object.entries(baseline.ids as Record<string, { verdict: string }>)
      .filter(([, e]) => e.verdict === 'expected-fail')
      .map(([id]) => id)

    // Act
    const unlisted = pinned.filter((id) => !new RegExp(`${id}\\b`).test(reports))

    // Assert
    expect(pinned.length).toBeGreaterThan(0)
    expect(unlisted).toEqual([])
  })
})
