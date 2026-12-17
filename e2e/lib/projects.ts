/**
 * Pure parts of the Playwright project layout (test-speed T-002, design.md ADR-001, ADR-002, ADR-005), kept out of
 * `playwright.config.ts` so they can be unit tested.
 */

/** Workers when `E2E_WORKERS` is unset or empty. T-007 settles the final value (ADR-005). */
export const DEFAULT_WORKERS = 4

/** The tag of tests that use the one fixed mock-mode user: they run in the `serial` project, one at a time. */
export const SERIAL_TAG = '@serial'

/**
 * The files of the `final` project, which runs on one worker after `parallel` and `serial`: the whole-log scan
 * (`zz-api-logs`) and the wall-clock timing specs, whose thresholds would be measured under the other workers' load.
 */
export const FINAL_SPECS = ['zz-api-logs.spec.ts', 'vc-perf.spec.ts', 'vcm-perf.spec.ts', 'vcg-perf.spec.ts', 'i18n-perf.spec.ts', 'sl-perf.spec.ts', 'sr-perf.spec.ts', 'pf-perf.spec.ts', 'ut-perf.spec.ts', 'dt-perf.spec.ts', 'ce-perf.spec.ts', 'fin-perf.spec.ts', 'nt-perf.spec.ts', 'ai-perf.spec.ts', 'tl-perf.spec.ts', 'cash-perf.spec.ts', 'ov-perf.spec.ts'] as const

/** Matches the files of `FINAL_SPECS` (for `testMatch` and `testIgnore`). */
export const FINAL_SPEC_PATTERN = new RegExp(`(^|/)(${FINAL_SPECS.map((f) => f.replace(/[.]/g, '\\.')).join('|')})$`)

/**
 * The global worker count from `E2E_WORKERS`: unset or empty gives the default; otherwise it must be a positive
 * integer written plainly (no spaces, sign, leading zero, decimals or exponent), else this throws naming the variable.
 */
export function workersFrom(env: Record<string, string | undefined>): number {
  const raw = env.E2E_WORKERS
  if (raw === undefined || raw === '') return DEFAULT_WORKERS
  if (!/^[1-9][0-9]*$/.test(raw)) throw new Error(`E2E_WORKERS must be a positive integer (such as 4), got ${JSON.stringify(raw)}`)
  return Number(raw)
}
