import { describe, expect, it } from 'vitest'
import { collectVerdicts, compareWithBaseline, featureRows, featureVerdict, median, parityLine, type IdResult, type PlaywrightJson, type Verdict } from './speed-report.ts'

/** A Playwright report holding one spec file with the given tests (title, outcome). */
function pw(tests: { title: string; outcome: 'pass' | 'fail' | 'expected-fail' | 'pin-passed' | 'skip' }[]): PlaywrightJson {
  const asTest = (outcome: string) => {
    switch (outcome) {
      case 'pass':
        return { status: 'expected', expectedStatus: 'passed', results: [{ status: 'passed', retry: 0 }] }
      case 'fail':
        return { status: 'unexpected', expectedStatus: 'passed', results: [{ status: 'failed', retry: 0 }] }
      case 'expected-fail':
        return { status: 'expected', expectedStatus: 'failed', results: [{ status: 'failed', retry: 0 }] }
      case 'pin-passed':
        return { status: 'unexpected', expectedStatus: 'failed', results: [{ status: 'passed', retry: 0 }] }
      default:
        return { status: 'skipped', expectedStatus: 'passed', results: [] }
    }
  }
  return { suites: [{ file: 'x.spec.ts', title: 'x.spec.ts', specs: tests.map((t) => ({ title: t.title, tests: [asTest(t.outcome)] })) }] }
}

const vitest = (tests: { title: string; status: 'passed' | 'failed' | 'skipped' }[]) => ({
  testResults: [{ name: '/repo/apps/web/src/a.test.ts', assertionResults: tests.map((t) => ({ title: t.title, fullName: t.title, status: t.status })) }],
})

const BASELINE: Record<string, { verdict: Verdict }> = {
  'TC-A-1': { verdict: 'pass' },
  'TC-A-2': { verdict: 'expected-fail' },
  'TC-A-3': { verdict: 'pass' },
  'TC-A-4': { verdict: 'skip' },
}

/** S1: A pass, B (TC-A-2) expected-fail, C pass, D skip, as tests in Vitest and Playwright. */
const s1 = () =>
  collectVerdicts({
    vitest: [vitest([{ title: 'TC-A-1: a', status: 'passed' }])],
    playwright: pw([
      { title: 'TC-A-2 [F-9]: b', outcome: 'expected-fail' },
      { title: 'TC-A-3: c', outcome: 'pass' },
      { title: 'TC-A-4: d', outcome: 'skip' },
    ]),
    root: '/repo',
  })

const lines = (rows: ReturnType<typeof compareWithBaseline>['rows']) => rows.map(parityLine)

describe('compareWithBaseline (test:report:speed)', () => {
  it('TC-A-1212: S1, the same verdicts as the baseline pass with every row "same"', () => {
    // Arrange
    const current = s1()

    // Act
    const { ok, rows } = compareWithBaseline(BASELINE, current)

    // Assert
    expect(ok).toBe(true)
    expect(rows.map((r) => r.status)).toEqual(['same', 'same', 'same', 'same'])
    expect(lines(rows).every((l) => /^TC-A-\d+ /.test(l))).toBe(true)
  })

  it('TC-A-1212: S2, a baseline id with no test fails as missing', () => {
    // Arrange
    const current: Record<string, IdResult> = { ...s1() }
    delete current['TC-A-3']

    // Act
    const { ok, rows } = compareWithBaseline(BASELINE, current)

    // Assert
    expect(ok).toBe(false)
    expect(lines(rows)).toContain('TC-A-3 missing (was pass)')
  })

  it('TC-A-1212: S3, a pass that now fails is a changed verdict', () => {
    // Arrange
    const current = { ...s1(), 'TC-A-1': { verdict: 'fail' as const, tests: 1, files: [] } }

    // Act
    const { ok, rows } = compareWithBaseline(BASELINE, current)

    // Assert
    expect(ok).toBe(false)
    expect(lines(rows)).toContain('TC-A-1 pass -> fail (tests 1)')
  })

  it('TC-A-1212: S4, a test.fail that passed (reported unexpected) is expected-fail -> fail', () => {
    // Arrange
    const current = collectVerdicts({ playwright: pw([{ title: 'TC-A-2 [F-9]: b', outcome: 'pin-passed' }]) })

    // Act
    const { ok, rows } = compareWithBaseline({ 'TC-A-2': { verdict: 'expected-fail' } }, current)

    // Assert
    expect(ok).toBe(false)
    expect(lines(rows)).toEqual(['TC-A-2 expected-fail -> fail (tests 1)'])
  })

  it('TC-A-1212: S5, a pinned finding whose test.fail was removed (plain pass) fails unless an intended change names it', () => {
    // Arrange
    const current = collectVerdicts({ playwright: pw([{ title: 'TC-A-2: b', outcome: 'pass' }]) })
    const base = { 'TC-A-2': { verdict: 'expected-fail' as const } }

    // Act
    const silent = compareWithBaseline(base, current)
    const decided = compareWithBaseline(base, current, [{ id: 'TC-A-2', from: 'expected-fail', to: 'pass', reason: 'F-9 retired (owner, 2026-12-03)' }])

    // Assert
    expect(silent.ok).toBe(false)
    expect(lines(silent.rows)).toEqual(['TC-A-2 expected-fail -> pass (tests 1)'])
    expect(decided.ok).toBe(true)
    expect(lines(decided.rows)).toEqual(['TC-A-2 intended expected-fail -> pass (tests 1): F-9 retired (owner, 2026-12-03)'])
  })

  it('TC-A-1212: an intended change that did not happen, or went elsewhere, still fails', () => {
    // Arrange
    const intended = [{ id: 'TC-A-1', from: 'pass' as const, to: 'expected-fail' as const, reason: 'new pin' }]

    // Act
    const unchanged = compareWithBaseline({ 'TC-A-1': { verdict: 'pass' } }, { 'TC-A-1': { verdict: 'pass', tests: 1, files: [] } }, intended)
    const failed = compareWithBaseline({ 'TC-A-1': { verdict: 'pass' } }, { 'TC-A-1': { verdict: 'fail', tests: 1, files: [] } }, intended)

    // Assert
    expect(unchanged.ok).toBe(false)
    expect(lines(unchanged.rows)).toEqual(['TC-A-1 pass -> pass (intended -> expected-fail) (tests 1)'])
    expect(failed.ok).toBe(false)
  })

  it('TC-A-1212: S6, an id newer than the baseline is listed as new and does not fail', () => {
    // Arrange
    const current = { ...s1(), 'TC-A-5': { verdict: 'pass' as const, tests: 1, files: [] } }

    // Act
    const { ok, rows } = compareWithBaseline(BASELINE, current)

    // Assert
    expect(ok).toBe(true)
    expect(lines(rows)).toContain('TC-A-5 new pass (tests 1)')
  })

  it('TC-A-1212: S7, an id split into 4 state tests that all pass is the same verdict with 4 tests', () => {
    // Arrange
    const current = {
      ...s1(),
      ...collectVerdicts({ playwright: pw(['a', 'b', 'c', 'd'].map((s) => ({ title: `TC-A-1: axe — ${s} (light)`, outcome: 'pass' as const }))) }),
    }

    // Act
    const { ok, rows } = compareWithBaseline(BASELINE, current)

    // Assert
    expect(ok).toBe(true)
    expect(lines(rows)).toContain('TC-A-1 same pass (tests 4)')
  })
})

describe('collectVerdicts', () => {
  it('TC-A-1212: one failing state test makes the whole id fail, a skipped one makes it skip', () => {
    // Arrange
    const report = pw([
      { title: 'TC-E-1: a — s1', outcome: 'pass' },
      { title: 'TC-E-1: a — s2', outcome: 'fail' },
      { title: 'TC-E-2: b — s1', outcome: 'pass' },
      { title: 'TC-E-2: b — s2', outcome: 'skip' },
    ])

    // Act
    const out = collectVerdicts({ playwright: report })

    // Assert
    expect(out['TC-E-1']).toEqual({ verdict: 'fail', tests: 2, files: ['e2e/x.spec.ts'] })
    expect(out['TC-E-2']?.verdict).toBe('skip')
  })

  it('TC-A-1212: a passed Vitest case naming a pinned finding ([F-...], [HF-...]) is an expected failure', () => {
    // Arrange
    const json = vitest([
      { title: 'TC-C-1 [F-I18N-2]: pinned', status: 'passed' },
      { title: 'TC-C-2 [HF-8]: pinned', status: 'passed' },
      { title: 'TC-C-3: plain', status: 'passed' },
    ])

    // Act
    const out = collectVerdicts({ vitest: [json], root: '/repo' })

    // Assert
    expect([out['TC-C-1']?.verdict, out['TC-C-2']?.verdict, out['TC-C-3']?.verdict]).toEqual(['expected-fail', 'expected-fail', 'pass'])
    expect(out['TC-C-3']?.files).toEqual(['apps/web/src/a.test.ts'])
  })
})

describe('feature report output (TC-E-1201)', () => {
  it.each([
    ['pass', 'pass'],
    ['pass (withheld part: F-1)', 'pass'],
    ['pass + expected failure', 'expected-fail'],
    ['FAIL', 'fail'],
    ['SKIPPED', 'skip'],
    ['NOT AUTOMATED', null],
    ['FINDING F-9 (case withheld)', null],
  ])('TC-A-1212: the printed result %j reads as %j', (text, verdict) => {
    // Act
    const read = featureVerdict(text)

    // Assert
    expect(read).toBe(verdict)
  })

  it('TC-A-1212: the table rows of a feature report are read with their id, tests and verdict', () => {
    // Arrange
    const output = 'Automated 2 of 3 ids\n\n| TC | tests | result | files |\n|---|---|---|---|\n| TC-E-1 | 4 | pass | e2e/a.spec.ts |\n| TC-E-2 | 0 | NOT AUTOMATED |  |\n'

    // Act
    const rows = featureRows(output)

    // Assert
    expect(rows).toEqual([
      { id: 'TC-E-1', tests: 4, result: 'pass', verdict: 'pass' },
      { id: 'TC-E-2', tests: 0, result: 'NOT AUTOMATED', verdict: null },
    ])
  })
})

describe('median', () => {
  it('TC-A-1212: the median of 3 runs is the middle value', () => {
    // Act
    const m = median([700, 640, 655])

    // Assert
    expect(m).toBe(655)
  })
})
