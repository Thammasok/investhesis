import { describe, expect, it } from 'vitest'
import { finalProblems, logRequests, longestTests, outcomesOf, retryProblems, serialProblems, writesOutside, type RunReport } from './speed-runs.ts'

const T0 = Date.parse('2026-12-03T04:00:00.000Z')
const at = (s: number) => new Date(T0 + s * 1000).toISOString()

type T = { title: string; project: string; start: number; secs: number; status?: string; retry?: number; tags?: string[] }
function report(tests: T[], retries = 0): RunReport {
  return {
    config: { projects: ['parallel', 'serial', 'final'].map((name) => ({ name, retries })) },
    suites: [
      {
        file: 'a.spec.ts',
        specs: tests.map((t) => ({
          title: t.title,
          tags: t.tags ?? [],
          tests: [{ status: t.status ?? 'expected', expectedStatus: 'passed', projectName: t.project, results: [{ status: 'passed', retry: t.retry ?? 0, startTime: at(t.start), duration: t.secs * 1000 }] }],
        })),
      },
    ],
  }
}

describe('whole-run checks', () => {
  it('TC-E-1207: final after every parallel and serial test, one at a time, passes', () => {
    // Arrange
    const r = report([
      { title: 'TC-E-1: p', project: 'parallel', start: 0, secs: 10 },
      { title: 'TC-E-2: s', project: 'serial', start: 0, secs: 12 },
      { title: 'TC-E-923: perf', project: 'final', start: 12, secs: 5 },
      { title: 'TC-E-3: logs', project: 'final', start: 17, secs: 1 },
    ])

    // Act
    const problems = finalProblems(r)

    // Assert
    expect(problems).toEqual([])
  })

  it('TC-E-1207: a final test that starts before a parallel test ended, or overlaps another final test, is reported', () => {
    // Arrange
    const r = report([
      { title: 'TC-E-1: p', project: 'parallel', start: 0, secs: 10 },
      { title: 'TC-E-923: perf', project: 'final', start: 9, secs: 5 },
      { title: 'TC-E-3: logs', project: 'final', start: 13, secs: 1 },
    ])

    // Act
    const problems = finalProblems(r)

    // Assert
    expect(problems).toHaveLength(2)
    expect(problems[0]).toMatch(/TC-E-923.*1000 ms before/)
    expect(problems[1]).toMatch(/final tests overlap/)
  })

  it('TC-E-1207: a run where final never ran is reported', () => {
    // Act
    const problems = finalProblems(report([{ title: 'TC-E-1: p', project: 'parallel', start: 0, secs: 1 }]))

    // Assert
    expect(problems).toEqual(['no final test ran'])
  })

  it('TC-E-1210: overlapping serial tests and a @serial test outside the serial project are reported', () => {
    // Arrange
    const r = report([
      { title: 'TC-E-028: mock', project: 'serial', start: 0, secs: 3 },
      { title: 'TC-E-422: mock', project: 'serial', start: 2, secs: 3 },
      { title: 'TC-E-129: mock', project: 'parallel', start: 0, secs: 1, tags: ['serial'] },
    ])

    // Act
    const problems = serialProblems(r)

    // Assert
    expect(problems).toEqual(['serial tests overlap: a.spec.ts: TC-E-028: mock | a.spec.ts: TC-E-422: mock', '@serial test in parallel: a.spec.ts: TC-E-129: mock'])
  })

  it('TC-E-1204: retries in a project, a retried result, a flaky or failed test each break the run', () => {
    // Arrange
    const r = report(
      [
        { title: 'TC-E-1: a', project: 'parallel', start: 0, secs: 1, retry: 1 },
        { title: 'TC-E-2: b', project: 'parallel', start: 0, secs: 1, status: 'flaky' },
        { title: 'TC-E-3: c', project: 'parallel', start: 0, secs: 1, status: 'unexpected' },
      ],
      1,
    )

    // Act
    const problems = retryProblems(r)

    // Assert
    expect(problems).toEqual([
      'project parallel has retries 1',
      'project serial has retries 1',
      'project final has retries 1',
      'retried: a.spec.ts: TC-E-1: a',
      'flaky: a.spec.ts: TC-E-2: b',
      'failed: a.spec.ts: TC-E-3: c',
    ])
  })

  it('TC-E-1208: the outcome of the request-count checks is read per id with its project', () => {
    // Arrange
    const r = report([
      { title: 'TC-E-406: no request', project: 'parallel', start: 0, secs: 1 },
      { title: 'TC-E-4060: other', project: 'parallel', start: 0, secs: 1 },
    ])

    // Act
    const out = outcomesOf(r, ['TC-E-406'])

    // Assert
    expect(out).toEqual([{ id: 'TC-E-406', project: 'parallel', ok: true, title: 'TC-E-406: no request' }])
  })

  it('TC-E-1213: the longest tests come first with their project', () => {
    // Arrange
    const r = report([
      { title: 'TC-E-1: short', project: 'parallel', start: 0, secs: 1 },
      { title: 'TC-E-2: long', project: 'serial', start: 0, secs: 59 },
    ])

    // Act
    const top = longestTests(r, 1)

    // Assert
    expect(top).toEqual([{ ms: 59000, project: 'serial', name: 'TC-E-2: long (a.spec.ts)' }])
  })
})

describe('mock API writes (TC-E-1214)', () => {
  const LOG = `[11:26:53.346] \u001b[32mINFO\u001b[39m (78296): incoming request
    reqId: "01"
    req: {
      "method": "PATCH",
      "url": "/settings",
      "host": "localhost:3100"
[11:26:54.000] INFO (78296): incoming request
    reqId: "02"
    req: {
      "method": "GET",
      "url": "/me",
      "host": "localhost:3100"
`

  it('TC-E-1214: the request lines of the pretty API log are read with their time of day', () => {
    // Act
    const reqs = logRequests(LOG)

    // Assert
    expect(reqs).toEqual([
      { msOfDay: ((11 * 60 + 26) * 60 + 53) * 1000 + 346, method: 'PATCH', url: '/settings' },
      { msOfDay: ((11 * 60 + 26) * 60 + 54) * 1000, method: 'GET', url: '/me' },
    ])
  })

  it('TC-E-1214: a write inside a serial window is fine, one outside every window is listed', () => {
    // Arrange
    const day = Date.parse('2026-12-03T00:00:00.000Z')
    const reqs = [
      { msOfDay: 10_000, method: 'PATCH', url: '/settings' },
      { msOfDay: 50_000, method: 'POST', url: '/stocks' },
      { msOfDay: 60_000, method: 'GET', url: '/me' },
    ]
    const windows = [{ name: 'TC-E-422', start: day + 9_000, end: day + 12_000 }]

    // Act
    const outside = writesOutside(reqs, windows, day)

    // Assert
    expect(outside).toEqual(['POST /stocks at 2026-12-03T00:00:50.000Z'])
  })
})
