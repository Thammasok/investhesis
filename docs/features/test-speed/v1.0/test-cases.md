---
version: 1.0
status: approved
date: 2026-12-02
updated: 2026-12-03 (T-010, owner decisions applied, see "Changes since the draft")
requires: requirements.md, design.md, dev-plan.md
task: T-009
---

# Test Cases: Faster Test Suite

Test design for [requirements.md](requirements.md) and [design.md](design.md). The dev plan's
task contracts already hold `TC-U-1201..1217` (pure helpers: `backupDiff`, `workersFrom`,
`FINAL_SPECS`, `planStateTests`, `resolveSpecs`). They are indexed in section 3, kept as written
and not renumbered. This document adds two series in the 1200 range:

- `TC-A-1200..1225`: command and script level. One command (or a few) on a prepared tree,
  checking the output, the exit code, the config or a source diff. None needs a whole-suite run.
- `TC-E-1200..1214`: whole-suite runs. The full gate or the full `pnpm test:e2e`, repeated where
  an NFR asks for it, checking verdicts, timings and the Playwright JSON report.

`software-tester-automation` (T-010) turns every case into a check whose title or output line
starts with its id. TC-A cases go in `scripts/test-speed.test.ts` (run by the root `pnpm test`
step that T-001 to T-003 add, or by `test:supabase` when the case needs Docker, see each case).
TC-E cases are driven by `scripts/gate-timing.mjs` and `scripts/test-speed-report.mjs`
(`pnpm test:report:speed`). Their results go in `test-report.md` and `timings.md`.

**ID scheme.** i18n v2.0 owns 10xx and value chains v1.1 owns 11xx. This slice uses 12xx:
`TC-U-1201..1217` in the tasks, plus `TC-A` and `TC-E` from 1200 in their own series.

## Changes since the draft (2026-12-03, T-010)

The owner's decisions and the built code changed some expectations. Each changed case says so in place.

- **Targets relaxed** (owner, 2026-12-03): gate median under 13 min and no run over 14 min (NFR-001), E2E median
  under 650 s (NFR-002), `E2E_WORKERS` default 4. Relaxed again after T-010's measurements (owner decision 2026-12-03): gate median
  under 14 min and no run over 15 min, E2E median under 700 s, quick check under 110 s (NFR-006). Applied below.
- **Final holds five specs** (T-002, T-007): `zz-api-logs`, `vc-perf`, `vcg-perf`, `i18n-perf` and `sl-perf`
  (TC-E-126 moved there). G-1 closed. TC-A-1201, TC-A-1209.
- **Intended verdict changes** (owner, 2026-12-03), listed in
  [intended-verdict-changes.json](intended-verdict-changes.json) and accepted by `pnpm test:report:speed`: F-I18N-5
  retired, so TC-E-1009 is a plain pass (baseline: expected failure); new pinned findings HF-8 (TC-E-407), F-VC-4
  (TC-E-926) and F-VC-5 (TC-E-1110) give those ids an expected failure (baseline: pass). TC-A-1212, TC-E-1200, TC-E-1201.
- **Report comparison noise** (found in T-004, decided in T-010): a feature report's `pass (withheld part: F-…)` counts
  as `pass`; ids a feature report prints that no test carries in the baseline (TC-A-1000 reused from TC-U-1002,
  TC-A-317 checked by hand, other NOT AUTOMATED rows) and ids newer than the baseline are reported as `new`, never as a
  failure. TC-A-1212 S6, TC-E-1201.
- **Accepted defaults from §7**: a pinned `test.fail` that starts passing fails the speed report (G-8, S4/S5); the
  baseline is T-001's `baseline-verdicts.json` (G-7); `test:report:vcg` and `test:report:i18n` are included (G-11).
- **T-006 departures**: a test-only file selects no E2E spec (TC-U-1216 wins over TC-A-1220 row 5); the quick check
  runs `vitest related --run <changed files>` with its own file list, not `--changed` (TC-A-1218, G-6).
- **Proposed values confirmed by the built code**: a padded `E2E_WORKERS` is refused and an empty one is unset (G-9);
  an invalid ref fails before any runner, both runners run when the first fails, a final-only or `test:supabase`-only
  change prints "covered only by the full gate", and every state test carries a `seed-user` annotation (G-10).

## 0. Inputs, assumptions and conventions

| Source | Used for |
|---|---|
| requirements.md | FR-001..FR-008, NFR-001..NFR-006, UC-001..UC-003, the baseline table, the constraints |
| design.md | the three projects (ADR-001), `fullyParallel` (ADR-002), worker and test-scoped seeds with `fresh` (ADR-003), the quick-check map (ADR-004), worker default (ADR-005), the coupling audit table, §Interfaces, §Risks |
| dev-plan.md | `TC-U-1201..1217`, the per-task acceptance criteria, the artefacts `baseline-verdicts.json`, `timings.md`, `scripts/test-speed-report.mjs`, `scripts/gate-timing.mjs` |
| value-chains v1.1 and i18n v2.0 `test-cases.md` | house format |

**Levels.**

- **Unit**: pure functions, in the task contracts (`TC-U`).
- **Script**: one command or a Node test calling the script or reading files. It may need the
  Playwright `--list` output, which loads the config but starts no server and runs no test.
- **Command**: `pnpm test:quick` or a single `pnpm test:e2e <filter>` on a prepared tree. Servers
  may start.
- **Suite**: whole `pnpm test:e2e` or full-gate runs.

**Priority.** P1 is the gate's own promise (no coverage lost, a median under 14 minutes, stable). P2 is
regression of the infrastructure rules. P3 is an edge case.

**Technique.** EP, BVA, DT (decision table), ST (state transition), EG (error guessing), UC (use
case), MR (metamorphic: the same suite, run another way, gives the same verdicts).

**Case anatomy.** Level, Priority, Technique, Covers, **Pre** (preconditions), **Input**,
**Expected** (expected output), **Mock needed**, **Measured** (command, number of runs, what is
compared). Where the three documents are silent the expected value is marked **(proposed)** and
listed in section 7.

**Terms used in the cases.**

- **Baseline**: `docs/features/test-speed/v1.0/baseline-verdicts.json`, written by T-001 from a
  green full-gate run on `main` before any config change. It holds every TC id with its verdict
  (`pass | fail | expected-fail | skip`), the E2E test count and wall time, and the commit sha
  (here called `BASE`).
- **Verdict of an id**: the worst result over every test whose title starts with that id, in the
  order `fail > skip > expected-fail > pass`, as the report scripts rank today. An `expected-fail`
  is a `test.fail` / `it.fails` whose test failed as expected.
- **Mock-pair test**: any E2E test that talks to the mock-mode web on `E2E_MOCK_WEB_PORT`
  (default 5273) or the mock API `MOCK_API_ORIGIN` (default 3100). Every such test acts as the one
  fixed `MOCK_USER_ID`.
- **State-looping spec**: a spec that today walks a state list in one test. The known set is
  `sl-a11y`, `sl-responsive`, `hc-a11y`, `hc-responsive`, `tl-a11y`, `tl-responsive`, `vc-a11y`,
  `vc-responsive`, `sfe-a11y` and `sfe-responsive`. Section 7 asks about `vcg-*` and `i18n-*`.
- **Default workers**: the `E2E_WORKERS` default T-007 sets (4 until then).
- **Owner machine**: 10 CPU cores, Docker running local Supabase, warm `node_modules`, warm Vite
  and Playwright caches, nothing else heavy running (NFR-001).

**Timing protocol** (every timed case). Wall time is taken by `scripts/gate-timing.mjs` with
`process.hrtime.bigint()` around each child command. It is never taken from Playwright's own
duration, which leaves out `db-start.mjs` and server start-up. Before a series:

- `pnpm install` has been run.
- One untimed `pnpm build` and one untimed `pnpm test:e2e --list` have warmed the caches.

Runs in a series are back to back, without other work on the machine. The median of 3 is the
middle value. Every run's step times are written to `timings.md` with the date, `HEAD` sha,
`E2E_WORKERS` and the pass/fail counts.

## 1. SUT definition

**System under test.** The test infrastructure, not the product:

1. `e2e/playwright.config.ts`: the projects `parallel` (`fullyParallel`, `grepInvert: /@serial/`,
   ignores the final files), `serial` (`workers: 1`, `grep: /@serial/`) and `final`
   (`workers: 1`, `testMatch` = `FINAL_SPECS`, `dependencies: ['parallel', 'serial']`). It also
   holds the global `workers` read from `E2E_WORKERS` (`e2e/lib/projects.ts`, `workersFrom`) and
   `retries: 0`.
2. The `@serial` tag on mock-pair tests.
3. `e2e/lib/state-tests.ts`: `stateTests` and `planStateTests`, the worker-scoped seed fixture and
   the test-scoped seed for `fresh: true` states. The `fresh` flag lives in `e2e/lib/states.ts`.
4. The rewritten state-looping specs, whose `check(page, state, ctx)` bodies must be unchanged.
5. The report scripts (`scripts/*-report.mjs`) and the new `scripts/test-speed-report.mjs`
   (`pnpm test:report:speed`).
6. The quick check: `scripts/test-quick.mjs` (`pnpm test:quick [ref]`), `scripts/lib/quick-map.ts`
   (`resolveSpecs`) and `e2e/quick-map.json`.
7. The documented interface in `CLAUDE.md` and `.claude/rules/test-gate.md`.

**Inputs.**

- `E2E_WORKERS`: unset, or a positive integer string. It is invalid when it is `0`, negative, not
  an integer, or text.
- Playwright CLI filters: file prefix, `-g`, `--project`, `--list`.
- Test tags and the `fresh` flags.
- The git state for the quick check: commits since the ref, staged, unstaged and untracked files.
- The `ref` argument (default `main`).
- The machine load.

**Outputs.**

- Which project each test runs in, and the worker index and start time of each test (from
  `e2e/.output/report.json`).
- The test titles.
- The per-id verdicts from the report scripts.
- The exit codes.
- The quick check's printed lines: packages, specs with reasons, the shared-code line and
  `nothing to test`.
- The wall times.

**Boundaries.**

- `E2E_WORKERS`: 1 is the smallest valid value. The default is 4 (kept by the owner on
  2026-12-03), and 6 and 8 were also measured.
- Gate: median under 840 s, maximum run 900 s (NFR-001; owner decision 2026-12-03; before that 780 s and 840 s, first 600 s and 660 s, relaxed by the
  owner on 2026-12-03).
- E2E: median under 700 s (NFR-002; owner decision 2026-12-03; before that 650 s, first 420 s, relaxed on 2026-12-03 after T-007 measured 612 s
  on 4 workers, 549 s on 6 and about 550 s on 8).
- Quick check: under 110 s (NFR-006; owner decision 2026-12-03, first 90 s).
- Single test: at most 60 s (the default timeout, T-004).
- Stability: 5 green runs in a row (NFR-003).

**Invariants.**

- **I-1**: every test is in exactly one project.
- **I-2**: no mock-pair test runs at the same time as another mock-pair test.
- **I-3**: no `final` test starts before every `parallel` and `serial` test has ended.
- **I-4**: every baseline TC id is present with the same verdict.
- **I-5**: no assertion, threshold, axe rule, timeout or retry is loosened. `retries` stays 0.
- **I-6**: `supabase/config.toml` and the `test:supabase` cases are unchanged.
- **I-7**: the gate commands are unchanged.

## 2. Business flow map

- **Happy path (UC-001).**
  1. The owner runs the seven gate commands, unchanged.
  2. `pnpm test:e2e` runs `parallel` and `serial` at the same time, then `final`.
  3. Every id keeps its verdict, and the gate ends in under 14 minutes (median).
- **Alternative flows.**
  - `E2E_WORKERS=1` runs everything on one worker, as before (debugging).
  - `E2E_WORKERS=6` runs on 6 workers.
  - A file or `-g` filter runs a subset. `-g "<id>.*<state>"` runs one state.
  - `pnpm test:quick` while developing (UC-002), with the default ref or a given one.
- **Exception flows.**
  - `E2E_WORKERS` is invalid: the run stops at config load.
  - A `parallel` or `serial` test fails: `final` is skipped, and the reports print `SKIPPED` for
    its ids.
  - An a11y state fails: the failing test names the state (UC-003), and its id is `FAIL` in the
    report.
  - The quick check hits a failing test: non-zero exit.
  - The quick check finds unmapped shared code: it prints the shared-code line.
  - The quick check finds nothing to run: it prints `nothing to test` and exits 0.
- **Edge cases.**
  - A `fresh` state writes data while other states share the worker seed.
  - A mock-pair test that is not tagged `@serial`.
  - A wall-clock test that is not in `final`.
  - A changed spec together with a mapped feature folder in one quick check.
  - Only untracked files changed.
  - The quick-check ref does not exist.

## 3. Existing coverage (TC-U-12xx in dev-plan.md, kept as written)

| Ids | Task | Subject |
|---|---|---|
| TC-U-1201..1203 | T-001 | `backupDiff` ignores timestamp-only changes and reports setting and thesis changes (the audit's fresh-state detector) |
| TC-U-1204..1207 | T-002 | `workersFrom` default, valid and invalid values, and `FINAL_SPECS` |
| TC-U-1208..1212 | T-003 | `planStateTests`: order, title format, single variant, `fresh` carried to every variant, duplicates refused |
| TC-U-1213..1217 | T-006 | `resolveSpecs`: feature folder, longest prefix and dedupe, unmapped app code, docs and test files ignored, a changed spec runs itself |

The TC-A and TC-E cases below check the same rules where they meet the real config, the real
spec files and real runs. They do not repeat the pure-function cases.

## 4. Command and script cases (TC-A-12xx)

### Playwright projects and placement

### TC-A-1200

**Each test is in exactly one project.**

- **Level:** Script · **Priority:** P1 · **Technique:** EP · **Covers:** FR-002, FR-006, I-1
- **Pre:** T-002 is in. The tree is clean.
- **Input:** `pnpm exec playwright test --config e2e/playwright.config.ts --list --reporter=json`
- **Expected:**
  - The output lists the projects `parallel`, `serial` and `final`, and no others. The
    `chromium` project is gone.
  - Key every listed test by `file + title path`. Each key appears in exactly one project, and
    the union of all keys equals every test declared in `e2e/*.spec.ts`.
  - No key appears twice in the same project.
- **Mock needed:** none (`--list` starts no server).
- **Measured:** 1 run. Compare the per-project key sets: their pairwise intersections must be
  empty, and their union must equal the full list.

### TC-A-1201

**The final project holds exactly the final files and depends on both others.**

- **Level:** Script · **Priority:** P1 · **Technique:** EP · **Covers:** FR-002, NFR-005, I-3
- **Pre:** as in TC-A-1200.
- **Input:** the same `--list --reporter=json` output (`config.projects[]` and `suites`).
- **Expected:**
  - `final` lists only tests from the files in `FINAL_SPECS`: `zz-api-logs.spec.ts`,
    `vc-perf.spec.ts`, `vcg-perf.spec.ts`, `i18n-perf.spec.ts` and `sl-perf.spec.ts` (changed 2026-12-03: G-1
    closed in T-002 and T-007, TC-E-126 moved to `sl-perf`). It holds every test of those files.
  - `final` has `dependencies` equal to `['parallel', 'serial']` (order free) and `workers: 1`.
  - `parallel` and `serial` hold no test from those files.
- **Mock needed:** none.
- **Measured:** 1 run. Compare the set of files in `final` with `FINAL_SPECS`, and the
  dependency list with the expected set.

### TC-A-1202

**The serial project holds exactly the `@serial` tests, and every mock-pair test is tagged.**

- **Level:** Script · **Priority:** P1 · **Technique:** EP, EG · **Covers:** FR-002, FR-006, I-2
- **Pre:** as in TC-A-1200.
- **Input:**
  1. The `--list` JSON: the project of each test and its `tags`.
  2. A static scan of `e2e/*.spec.ts` with oxc-parser or a regex over the test bodies. It finds
     the tests (or `describe` blocks) that use `MOCK_API_ORIGIN`, `E2E_MOCK_WEB_PORT`, `5273`,
     `3100` or a `baseURL` set to the mock web.
- **Expected:**
  - `serial` = the set of tests tagged `@serial`.
  - Every test the scan finds is tagged `@serial`. That includes at least:
    - every test of `auth-mock-mode`
    - the `mock mode` tests of `sl-resilience`
    - `TC-E-422` in `hc-holdings`
    - `TC-E-1022` in `i18n-switch` (see G-2)
  - Every tagged test still has a title that starts with `TC-`.
- **Mock needed:** none.
- **Measured:** 1 run. A set comparison of scanned mock-pair tests against tagged tests against
  `serial` tests. Any test found by the scan but untagged is listed by file and title.

### TC-A-1203

**Project settings: workers, `fullyParallel` and `retries`.**

- **Level:** Script · **Priority:** P1 · **Technique:** EP · **Covers:** FR-001, NFR-003, I-5
- **Pre:** as in TC-A-1200. `E2E_WORKERS` is unset.
- **Input:** the `--list --reporter=json` config, and the source of `e2e/playwright.config.ts`.
- **Expected:**
  - `config.workers` equals the default.
  - `serial` and `final` have `workers: 1`.
  - `parallel` has `fullyParallel: true` and no `workers` limit below the global value.
  - `retries` is 0 at the top level and in every project. No `test.describe.configure({ retries })`
    and no `test.info().retry` branching appear in `e2e/`.
  - The config's comments no longer say that rate limits force one worker.
- **Mock needed:** none.
- **Measured:** 1 run: read the values from the JSON config and grep `e2e/` for `retries` and
  `retry`.

### TC-A-1204

**Valid `E2E_WORKERS` values.**

- **Level:** Script · **Priority:** P2 · **Technique:** BVA, EP · **Covers:** FR-001
- **Pre:** as in TC-A-1200.
- **Input:** run `--list --reporter=json` with each of these `E2E_WORKERS` values:
  - unset
  - `1`
  - `4`
  - `6`
  - `10`
  - ` 6 ` (padded)
- **Expected:**
  - `config.workers` is the default, 1, 4, 6 and 10 respectively.
  - The padded value is either read as 6 or refused like TC-A-1205 (**refused**, decided by T-002's `workersFrom`, so
    the rule stays "a positive integer string").
  - The exit code is 0 for every accepted value.
- **Mock needed:** none.
- **Measured:** 6 runs, one per value. Compare `config.workers` with the expected value.

### TC-A-1205

**Invalid `E2E_WORKERS` values stop the run before any test.**

- **Level:** Command · **Priority:** P2 · **Technique:** BVA, EP · **Covers:** FR-001
- **Pre:** local Supabase is running. Delete `e2e/.output/report.json` before each run.
- **Input:** `pnpm test:e2e` with each of these `E2E_WORKERS` values:
  - `0`
  - `-1`
  - `abc`
  - `2.5`
  - `4x`
  - `` (empty)
- **Expected:**
  - The exit code is non-zero within 15 s.
  - stderr contains `E2E_WORKERS` and the bad value.
  - No test is run: no `report.json` is written, or it lists 0 results.
  - No server is left listening on 5173, 3000, 5273 or 3100 after exit.
  - The empty value: treated as unset (decided by T-002's `workersFrom`) (default, the run proceeds), since shells
    often export empty variables. In that case it is checked with `--list` instead of a run.
- **Mock needed:** none.
- **Measured:** 1 run per value. Check the exit code, a stderr regex `/E2E_WORKERS/`, the
  `report.json` presence and count, and `lsof -i :<port>` after exit.

### TC-A-1206

**File and title filters still work, and `-g` selects a single state.**

- **Level:** Command · **Priority:** P2 · **Technique:** UC · **Covers:** FR-008, design
  §Interfaces
- **Pre:** T-004 is in.
- **Input:** each with `--list`:
  1. `pnpm test:e2e sl-import`
  2. `pnpm test:e2e -g "TC-E-109"`
  3. `pnpm test:e2e -g "TC-E-415.*concentration-expanded"`
  4. `pnpm test:e2e --project=serial`
- **Expected:**
  1. Only tests from `sl-import.spec.ts`.
  2. Only tests whose title contains `TC-E-109`.
  3. Only the `TC-E-415` tests for state `concentration-expanded`, one per variant (2 when light
     and dark).
  4. Only the `@serial` tests.
  - Each list is non-empty.
- **Mock needed:** none.
- **Measured:** 4 runs. Count the listed tests and check every title against the filter.

### State tests

### TC-A-1207

**The generated state tests match the state lists one to one.**

- **Level:** Script · **Priority:** P1 · **Technique:** EP, MR · **Covers:** FR-004, FR-005,
  UC-003
- **Pre:** T-004 and T-005 are in.
- **Input:**
  1. The `--list --reporter=json` titles of the state-looping specs.
  2. The state lists exported by `e2e/lib/states.ts`, read in Node: `STATES`, `HC_STATES`,
     `TL_STATES`, `VC_STATES` and the search-filter-export list.
  3. Each spec's variants.
- **Expected:** for every TC id that was one looping test at `BASE`:
  - The number of generated tests is (number of states) × (number of variants).
  - Every title matches `^<id>: <title> — <state>( \((light|dark|…)\))?$`.
  - Every state name of the list appears.
  - Titles are unique across the whole suite.
- **Mock needed:** none.
- **Measured:** 1 run. Per id, compare the expected count with the listed count, and the set of
  state names with the list.

### TC-A-1208

**The checks per state are unchanged.**

- **Level:** Script · **Priority:** P1 · **Technique:** MR · **Covers:** FR-004, I-5
- **Pre:** `BASE` is known (from `baseline-verdicts.json`).
- **Input:** for every state-looping spec, the assertion expressions at `BASE` and at `HEAD`,
  extracted with oxc-parser and normalised (whitespace, quotes, variable renames of the loop
  variable). The expressions are:
  - `expect(...)` calls
  - `AxeBuilder` chains, with `.withTags`, `.exclude` and `.disableRules`
  - contrast thresholds such as `4.5` and `3`
  - viewport widths such as `360`
  - theme lists
- **Expected:**
  - The multiset of normalised assertion expressions per spec is the same at `BASE` and `HEAD`.
  - The axe tags and exclusions, the contrast thresholds and the viewport sizes are identical.
  - Both `light` and `dark` variants exist wherever `BASE` looped over both themes.
- **Mock needed:** none.
- **Measured:** 1 run. Diff the two multisets per file. Any added or removed expression is
  listed. A difference is accepted only if a reviewer notes it as a pure move, such as `state`
  becoming a parameter.

### TC-A-1209

**No timeout raised, no threshold loosened, no retry added.**

- **Level:** Script · **Priority:** P1 · **Technique:** EG · **Covers:** NFR-003, NFR-005, I-5
- **Pre:** `BASE` is known.
- **Input:** `git diff BASE..HEAD -- e2e/`, parsed for:
  - `timeout`, `setTimeout(` and `test.slow(`
  - `toBeLessThan(`, `toBeLessThanOrEqual(`, `toBeGreaterThan(`
  - `retries` and `retry`
  - `toHaveCount(` with request counts
- **Expected:**
  - No `timeout` number grows, and `test.slow` is not added.
  - No `test.setTimeout` above 60 000 is left in the state-looping specs.
  - No threshold changes in these tests:
    - `TC-E-923`: 200 ms regroup, 1000 ms rename
    - `TC-E-1117`: 300 ms and 100 ms long task
    - `TC-E-1016`: p95 200 ms, long task 200 ms
    - the no-request counts of `TC-E-406`, `TC-E-419` and `TC-E-507` (0 requests stays 0)
  - No retry appears anywhere.
- **Mock needed:** none.
- **Measured:** 1 run. List every changed numeric literal inside those calls with its old and new
  value. Any growth or loosening fails the case.

### TC-A-1210

**The Supabase auth config and the timer-based auth cases are unchanged.**

- **Level:** Script · **Priority:** P1 · **Technique:** EG · **Covers:** FR-003, I-6
- **Pre:** `BASE` is known.
- **Input:**
  - `git diff --stat BASE..HEAD -- supabase/config.toml scripts/auth-integration.test.ts scripts/supabase-auth.test.ts`
  - the `test:supabase` result of the last gate run
- **Expected:**
  - No change in those files.
  - `test:supabase` runs the same number of tests as at `BASE` (74 in the baseline table, or
    whatever `baseline-verdicts.json` records), all passing, including the resend and
    refresh-token waits.
- **Mock needed:** none.
- **Measured:** 1 run. An empty diff, and the test count compared with the baseline.

### TC-A-1211

**The report scripts fold state tests into one verdict per id.**

- **Level:** Script · **Priority:** P1 · **Technique:** DT · **Covers:** FR-005, UC-003
- **Pre:** none (fixtures only).
- **Input:** hand-written Playwright `report.json` fixtures. Each script is fed them through its
  report-path option, or by copying the fixture to `e2e/.output/report.json` in a temp
  `cwd`. The scripts are:
  - `test:report` (stock lists)
  - `test:report:holdings`
  - `test:report:sfe`
  - `test:report:tl`
  - `test:report:vc`
  - `test:report:vcg`
  - `test:report:i18n`
  - `test:report:auth`

  Use an id that belongs to the script under test (for example `TC-E-415` for holdings). The
  fixtures are:

  | Fixture | State tests of the id | Expected verdict |
  |---|---|---|
  | R1 | 3 states × 2 variants, all `expected` passed | PASS |
  | R2 | as R1, one state (dark) failed | FAIL |
  | R3 | as R1, one state skipped (dependency failed) | SKIPPED |
  | R4 | the pinned state is `test.fail` and failed as expected, the others passed | expected failure, as at `BASE` |
  | R5 | the pinned state is `test.fail` but passed (finding fixed), the others passed | FAIL (`test.fail` that passed) |
  | R6 | the id has no test | MISSING, or the script's current wording for an absent id |
- **Expected:** the verdict in the table. The "tests" count equals the number of state tests.
  The exit code follows each script's current rule. The failing state's title appears in the
  failure output (R2), so the state is named (UC-003).
- **Mock needed:** fixture JSON files under `scripts/test/fixtures/test-speed/`.
- **Measured:** 6 fixtures × 8 scripts. Compare the printed verdict per id with the table.

### TC-A-1212

**`pnpm test:report:speed` compares a run with the baseline.**

- **Level:** Script · **Priority:** P1 · **Technique:** DT · **Covers:** NFR-004
- **Pre:** none (fixtures only).
- **Input:** a fixture baseline with ids A (pass), B (expected-fail), C (pass), D (skip), and these
  current reports (Vitest JSON and Playwright JSON):

  | Fixture | Current state | Expected |
  |---|---|---|
  | S1 | A pass, B expected-fail, C pass, D skip | exit 0, all `same` |
  | S2 | C missing | exit 1, `C missing` |
  | S3 | A fail | exit 1, `A pass -> fail` |
  | S4 | B passes (`test.fail` that passed, reported as fail) | exit 1, `B expected-fail -> fail` |
  | S5 | B is a plain pass (its `test.fail` removed) | exit 1, `B expected-fail -> pass`; exit 0 with `B intended expected-fail -> pass` when [intended-verdict-changes.json](intended-verdict-changes.json) names B with that change (owner decision 2026-12-03: F-I18N-5 retired, TC-E-1009) |
  | S6 | an extra id E (pass) not in the baseline | exit 0, `E new` listed (accepted 2026-12-03) |
  | S7 | A split into 4 state tests, all pass | exit 0, A `same`, tests 4 |
- **Expected:** the table. Every row of the output starts with the id.
- **Mock needed:** fixture JSON.
- **Measured:** 7 fixture runs. Check the exit code and the line per id.

### TC-A-1213

**The fresh-state audit agrees with the `fresh` flags.**

- **Level:** Command · **Priority:** P2 · **Technique:** EP · **Covers:** FR-006, ADR-003
- **Pre:** the stack is running. T-003 to T-005 are in.
- **Input:**
  1. `E2E_AUDIT=1 pnpm test:e2e audit-states`
  2. `pnpm test:e2e audit-states` (no variable)
  3. The `fresh: true` states read from `e2e/lib/states.ts`.
- **Expected:**
  1. Run 1 prints one line per state whose backup changed. That set equals the set of
     `fresh: true` states, and includes `settings-dialog-with-rate` and `undo-toast-visible`.
  2. Run 2 reports the audit test as skipped and adds under 1 s (its duration in `report.json`).
- **Mock needed:** none.
- **Measured:** 1 run each. Compare the printed set with the flag set.

### Quick check (`pnpm test:quick`)

Every quick-check case runs in a scratch clone (`git worktree add <scratch>/q main`, removed
after) so the developer's tree is never touched. The change is a harmless one, such as an added
comment line, committed or left uncommitted as the case says. "Specs" are the spec files passed
to Playwright, as printed by the command.

### TC-A-1214

**A feature folder change runs its package and its specs.**

- **Level:** Command · **Priority:** P1 · **Technique:** UC · **Covers:** FR-007, UC-002
- **Pre:** a scratch clone. The stack is running.
- **Input:** a committed one-line comment in `apps/web/src/features/chains/chain-section.tsx`,
  then `pnpm test:quick`.
- **Expected:**
  - The output names the Vitest package `@investhesis/web`, and not domain or api.
  - It names the specs `vc-*` (and any other glob the map gives this folder), each with the
    reason `apps/web/src/features/chains/`.
  - It prints no shared-code line.
  - Playwright runs with `--project=parallel --project=serial`, so `vc-perf` (final) is not run.
  - The exit code is 0.
- **Mock needed:** none.
- **Measured:** 1 run. Check the output lines, the exit code, and the `report.json` projects and
  files.

### TC-A-1215

**Quick-check speed.**

- **Level:** Command · **Priority:** P1 · **Technique:** BVA · **Covers:** NFR-006
- **Pre:** the same change as TC-A-1214, on the owner machine. Two settings:
  - (a) the stack is running and no E2E server is up (Playwright starts them).
  - (b) the stack is stopped, so the command starts it (**proposed**: the command calls
    `db-start.mjs` like `test:e2e` does).
- **Input:** `pnpm test:quick`, timed per the timing protocol.
- **Expected:**
  - Setting (a): every run is under 110 s (owner decision 2026-12-03; first 90 s).
  - Setting (b): this is recorded, not judged. NFR-006 says "already started or started by the
    command", and a cold Docker start is outside the 90 s (see G-5).
- **Mock needed:** none.
- **Measured:** 3 runs in setting (a). Compare the maximum with 110 s. Record 1 run in setting (b)
  in `timings.md`.

### TC-A-1216

**A docs-only change runs nothing.**

- **Level:** Command · **Priority:** P2 · **Technique:** EP · **Covers:** FR-007
- **Pre:** a scratch clone. The stack may be stopped.
- **Input:** a committed change to `docs/todo.md` only, then `pnpm test:quick`.
- **Expected:**
  - It prints `nothing to test`.
  - Vitest is not started and Playwright is not started (no `report.json` written, and no port
    opened).
  - The exit code is 0.
  - It finishes in under 10 s (**proposed**).
- **Mock needed:** none.
- **Measured:** 1 run. Check the output, the exit code, the time, and the `report.json` mtime
  unchanged.

### TC-A-1217

**Unmapped shared code prints the shared-code line.**

- **Level:** Command · **Priority:** P1 · **Technique:** EP · **Covers:** FR-007, ADR-004
- **Pre:** a scratch clone. The stack is running.
- **Input:** one run per changed file:
  1. `apps/web/src/components/layout/app-layout.tsx`
  2. `apps/web/src/lib/number-format.ts`
  3. `apps/api/src/plugins/security.ts` (if not mapped)
- **Expected:**
  - Each run prints exactly once the line
    `shared code changed: run the full gate before review`, naming the path.
  - Vitest runs in the package of the change.
  - The E2E specs are only those the map gives (possibly none).
  - The exit code is 0 when the tests pass. The line is a warning, not a failure.
- **Mock needed:** none.
- **Measured:** 3 runs. Count the shared-code lines (must be 1) and check the exit code.

### TC-A-1218

**A domain change runs all three Vitest packages.**

- **Level:** Command · **Priority:** P2 · **Technique:** EP · **Covers:** FR-007
- **Pre:** a scratch clone.
- **Input:** a change to `packages/domain/src/chains.ts`, then `pnpm test:quick`.
- **Expected:**
  - Vitest runs in `@investhesis/domain`, `@investhesis/api` and `@investhesis/web`, each with
    `vitest related --run <changed files>` (changed 2026-12-03, T-006 departure: the command builds its own file
    list, so untracked files are included; it does not use `--changed`).
  - The shared-code line is printed unless the map has a `packages/domain/` entry.
  - The exit code is 0.
- **Mock needed:** none.
- **Measured:** 1 run. Check the packages printed and the shared-code line.

### TC-A-1219

**Exit codes.**

- **Level:** Command · **Priority:** P1 · **Technique:** DT · **Covers:** FR-007
- **Pre:** a scratch clone. The stack is running. Each failure is planted in the clone only:
  - a failing Vitest case: `expect(1).toBe(2)` added to
    `apps/web/src/features/chains/chains-page.test.tsx`
  - a failing E2E case: `expect(1).toBe(2)` added to one test in `vc-chains.spec.ts`
- **Input:** `pnpm test:quick` for each row:

  | Row | Vitest | Playwright | Expected exit | Both runners started? |
  |---|---|---|---|---|
  | Q1 | pass | pass | 0 | yes |
  | Q2 | fail | pass | non-zero | yes (**proposed**: run both, so one command shows every failure) |
  | Q3 | pass | fail | non-zero | yes |
  | Q4 | fail | fail | non-zero | yes |
  | Q5 | pass | no spec selected | 0 | Playwright not started |
- **Expected:** the table. The failing test's title is in the output.
- **Mock needed:** the planted failures (never committed outside the scratch clone).
- **Measured:** 5 runs. Check the exit code and which runners ran (from the output and
  `report.json`).

### TC-A-1220

**Changed files include uncommitted, staged and untracked work.**

- **Level:** Command · **Priority:** P2 · **Technique:** EP · **Covers:** FR-007
- **Pre:** a scratch clone with `HEAD` = `main` (no commits since the ref).
- **Input:** one run per git state of a change under `apps/web/src/features/theses/`:
  1. committed on top of `main`
  2. staged only
  3. modified, not staged
  4. a new untracked file `thesis-extra.ts`
  5. deleted (`git rm thesis-static.test.ts`, not committed)
- **Expected:**
  - Rows 1 to 4 select `@investhesis/web` and the `tl-*` specs. Row 5 (a deleted test file) selects
    `@investhesis/web` and no E2E spec (changed 2026-12-03, T-006 departure: a test-only change selects no spec,
    TC-U-1216).
  - In row 4, Vitest picks up the related files, or at least the web package runs. Note that
    `vitest --changed` may not see untracked files. If it does not, the command must still name
    the file and run the package (see G-6).
  - Row 5 does not crash on a missing path.
- **Mock needed:** none.
- **Measured:** 5 runs. Check the printed package and specs per row.

### TC-A-1221

**The `ref` argument.**

- **Level:** Command · **Priority:** P3 · **Technique:** EP, EG · **Covers:** FR-007, design
  §Interfaces
- **Pre:** a scratch clone with two commits on top of `main`: C1 changes `features/chains/`, and
  C2 changes `docs/` only.
- **Input:**
  1. `pnpm test:quick HEAD~1`
  2. `pnpm test:quick main`
  3. `pnpm test:quick no-such-ref`
- **Expected:**
  1. `nothing to test` (only C2 is in range), exit 0.
  2. Same as TC-A-1214 (C1 is in range).
  3. A non-zero exit before any runner, with a message naming `no-such-ref` (**proposed**).
- **Mock needed:** none.
- **Measured:** 3 runs. Check the output and the exit code.

### TC-A-1222

**Changed specs and helpers are added to the mapped specs, not intersected with them.**

- **Level:** Command · **Priority:** P1 · **Technique:** EG, DT · **Covers:** FR-007, ADR-004
- **Pre:** a scratch clone.
- **Input:** one run per change set:
  1. `e2e/sl-import.spec.ts` only
  2. `e2e/lib/tl.ts` only
  3. `apps/web/src/features/chains/x.tsx` + `e2e/sl-import.spec.ts`
  4. `apps/web/src/features/chains/x.tsx` + `e2e/lib/tl.ts`
- **Expected:** the files Playwright runs (from `report.json`):
  1. `sl-import.spec.ts`
  2. the specs that import `e2e/lib/tl.ts` (the `tl-*` files and any other importer)
  3. `vc-*` ∪ `sl-import.spec.ts`
  4. `vc-*` ∪ the importers of `tl.ts`
  - In rows 3 and 4, `vc-*` must not be dropped. A single `playwright test vc- --only-changed=main`
    call would intersect the two filters, so the union needs two invocations or an expanded
    file list (see G-4).
- **Mock needed:** none.
- **Measured:** 4 runs. Compare the set of spec files in `report.json` with the expected union.

### TC-A-1223

**The quick check never runs the final project or `test:supabase`.**

- **Level:** Command · **Priority:** P3 · **Technique:** EG · **Covers:** FR-007, NFR-005
- **Pre:** a scratch clone.
- **Input:** one run per change:
  1. `e2e/vc-perf.spec.ts`
  2. `e2e/zz-api-logs.spec.ts`
  3. `scripts/auth-integration.test.ts`
- **Expected:**
  - No `final` test runs.
  - `test:supabase` is not started.
  - The command prints the line `covered only by the full gate:` naming the file (with `(final project)` or
    `(test:supabase)`), as built in T-006.
  - The exit code is 0.
- **Mock needed:** none.
- **Measured:** 3 runs. Check the `report.json` projects and the output.

### Documentation

### TC-A-1224

**The two tiers are documented and the gate commands are unchanged.**

- **Level:** Script · **Priority:** P2 · **Technique:** EP · **Covers:** FR-008, I-7
- **Pre:** T-008 is in.
- **Input:**
  - the gate list in `CLAUDE.md` ("Investhesis gate") and in `.claude/rules/test-gate.md` at
    `BASE` and `HEAD`
  - the text of both files at `HEAD`
  - the root `package.json` scripts
- **Expected:**
  - The seven gate commands are identical in name and order.
  - `test:e2e` is still `node scripts/db-start.mjs && playwright test --config e2e/playwright.config.ts`,
    with no added flags beyond what reads `E2E_WORKERS`.
  - `CLAUDE.md` names `E2E_WORKERS`, `parallel`, `serial`, `final`, `@serial`, `fresh` and
    `pnpm test:quick`.
  - `test-gate.md` has a "Quick check while developing" paragraph.
  - No sentence in `CLAUDE.md` or `e2e/playwright.config.ts` says rate limits force one worker.
  - `i18n-perf.spec.ts` no longer relies on "the suite runs one worker" without being in `final`
    (see G-1).
- **Mock needed:** none.
- **Measured:** 1 run. Diff the gate lists and check each required term with a regex.

### TC-A-1225

**The baseline file is well formed.**

- **Level:** Script · **Priority:** P2 · **Technique:** EP · **Covers:** NFR-004
- **Pre:** T-001 is in.
- **Input:** `docs/features/test-speed/v1.0/baseline-verdicts.json`.
- **Expected:**
  - It has a commit sha (`BASE`), a date, the E2E test count, the E2E wall time, and the
    `test:supabase` count.
  - Every entry is `{ id, verdict }`, with `id` matching `^TC-[UACE]-\d+$` (or the feature's
    scheme) and `verdict` in `pass | fail | expected-fail | skip`.
  - Ids are unique per source (the User Auth `TC-U-001..042` overlap is kept apart by a source or
    file field).
  - No `fail` verdicts (the baseline gate was green). Every `expected-fail` names a finding that
    is in a test report.
- **Mock needed:** none.
- **Measured:** 1 run. Schema check and uniqueness.

## 5. Whole-suite cases (TC-E-12xx)

All TC-E cases run on the owner machine at `HEAD`, on a clean tree, at the default worker count
unless the case says otherwise. Where several cases need the same runs, the runs are shared:

- The 5 E2E runs of TC-E-1204 also feed TC-E-1202, TC-E-1207, TC-E-1208 and TC-E-1210.
- The 3 gate runs of TC-E-1203 feed TC-E-1200 and TC-E-1201.

### TC-E-1200

**Coverage parity with the baseline.**

- **Level:** Suite · **Priority:** P1 · **Technique:** MR · **Covers:** NFR-004, I-4, FR-004
- **Pre:** a green full gate at `HEAD`, then `pnpm test:report:unit` (with the `test:e2e` report
  from that gate).
- **Input:** `pnpm test:report:speed`.
- **Expected:**
  - Every id in `baseline-verdicts.json` is present.
  - Each verdict is unchanged: `pass` stays `pass`, `expected-fail` stays `expected-fail` with
    the same finding id in the title, and `skip` stays `skip`, except the four owner-decided changes of
    [intended-verdict-changes.json](intended-verdict-changes.json) (TC-E-1009 to pass; TC-E-407, TC-E-926, TC-E-1110
    to expected failure; 2026-12-03), which must have happened exactly as listed.
  - Ids newer than the baseline are listed as `new` and do not fail the run (2026-12-03).
  - The ids include the Vitest ids, the `test:supabase` ids and the E2E ids.
  - The exit code is 0.
  - The E2E test count may grow (design §Risks). It is printed, not compared.
- **Mock needed:** none.
- **Measured:** 1 run, on the last of the 3 gate runs of TC-E-1203. Compare the id by id with
  the baseline.

### TC-E-1201

**Each feature report still gives one verdict per id, equal to the baseline.**

- **Level:** Suite · **Priority:** P1 · **Technique:** MR · **Covers:** FR-005
- **Pre:** as in TC-E-1200.
- **Input:** each of these, after the same run:
  - `pnpm test:report`
  - `test:report:holdings`
  - `test:report:sfe`
  - `test:report:tl`
  - `test:report:vc`
  - `test:report:vcg`
  - `test:report:i18n`
  - `test:report:auth`
- **Expected:**
  - Each script exits as it did at `BASE`.
  - Each id it prints has the baseline verdict (or the intended one). A printed `pass (withheld part: …)` is a
    pass; an id the baseline has no test for (TC-A-1000 reused, TC-A-317 manual, NOT AUTOMATED rows) is not
    compared (2026-12-03).
  - No id is printed twice. A split TC is one row, with its tests column showing the number of
    state tests.
- **Mock needed:** none.
- **Measured:** 1 run of each script. Compare the per-id verdicts with `baseline-verdicts.json`.

### TC-E-1202

**E2E wall time (NFR-002).**

- **Level:** Suite · **Priority:** P1 · **Technique:** BVA · **Covers:** NFR-002, FR-001
- **Pre:** the stack is running. The owner machine follows the timing protocol, at the default
  workers.
- **Input:** `pnpm test:e2e`, timed from command start to exit (this includes `db-start.mjs` and
  server start-up).
- **Expected:**
  - The median of the 3 green gate runs' E2E step is under 700 s (owner decision 2026-12-03; first 420 s, then 650 s).
  - Every run is green.
  - `timings.md` records each run with the time per project (from the start and end of the first
    and last test in `report.json`).
- **Mock needed:** none.
- **Measured:** the first 3 of the 5 runs of TC-E-1204. Compare the median with 700 s. T-007
  also records 3 runs at 4, 6 and 8 workers.

### TC-E-1203

**Full-gate wall time (NFR-001).**

- **Level:** Suite · **Priority:** P1 · **Technique:** BVA · **Covers:** NFR-001, UC-001
- **Pre:** the timing protocol. Docker is up. The first run starts with the stack stopped, as
  `pnpm db:start` is part of the timed span.
- **Input:** `node scripts/gate-timing.mjs --runs 3`. It runs the seven gate commands in order and
  stops a run at the first failing step.
- **Expected:**
  - All 3 runs are green.
  - The median total (from the start of `pnpm db:start` to the end of `pnpm test:e2e`) is under
    840 s (14 min; owner decision 2026-12-03; first 600 s, then 780 s).
  - No run is over 900 s (15 min; first 660 s, then 840 s).
  - Each step's time is recorded. `test:supabase` is still about 107 s (the waits are kept,
    FR-003).
- **Mock needed:** none.
- **Measured:** 3 runs back to back. Compare the median with 840 s and the maximum with 900 s.
  Record them in `timings.md`.

### TC-E-1204

**Five green runs in a row with no retry (NFR-003).**

- **Level:** Suite · **Priority:** P1 · **Technique:** ST · **Covers:** NFR-003, FR-001, I-5
- **Pre:** the timing protocol, at the default workers. Copy `report.json` aside after each run.
- **Input:** `pnpm test:e2e` 5 times in a row, with no code change between runs.
- **Expected:** every run exits 0. In every `report.json`:
  - `config.projects[*].retries` is 0.
  - Every result has `retry: 0`.
  - No test has status `flaky`.
  - The only tests whose outcome is not `expected` are the pinned `test.fail` findings
    (outcome `expected` with an expected failure).
  - Any red run restarts the count at 0, after a fix at the cause.
- **Mock needed:** none.
- **Measured:** 5 runs. Count the consecutive green runs (must reach 5) and scan for any
  `retry > 0` or `flaky`.

### TC-E-1205

**One worker gives the same verdicts (fallback).**

- **Level:** Suite · **Priority:** P2 · **Technique:** MR · **Covers:** FR-001, NFR-004
- **Pre:** the stack is running.
- **Input:** `E2E_WORKERS=1 pnpm test:e2e`, then `pnpm test:report:speed`.
- **Expected:**
  - The run is green.
  - Every test in `report.json` has `workerIndex` 0, or all tests share one parallel index (no
    overlap in time).
  - The verdicts equal the baseline, as in TC-E-1200.
  - The wall time is recorded (expected about the baseline's 1,296 s or less).
- **Mock needed:** none.
- **Measured:** 1 run. Check the worker indices, the time overlap and the verdict comparison.

### TC-E-1206

**The suite is stable at the higher worker count.**

- **Level:** Suite · **Priority:** P3 · **Technique:** BVA · **Covers:** NFR-003, NFR-005, ADR-005
- **Pre:** the stack is running.
- **Input:** `E2E_WORKERS=6 pnpm test:e2e`, 3 runs (shared with T-007's measurement).
- **Expected:**
  - All green.
  - The `final` timing tests pass with unchanged thresholds.
  - If any run fails only at 6 workers, the cause is recorded in `timings.md`. That is not a
    gate failure when 6 is not the default, but it is a finding.
- **Mock needed:** none.
- **Measured:** 3 runs. Record the wall times and failures.

### TC-E-1207

**Timing tests run alone, after everything else (NFR-005).**

- **Level:** Suite · **Priority:** P1 · **Technique:** ST · **Covers:** NFR-005, FR-002, I-3
- **Pre:** the 5 runs of TC-E-1204.
- **Input:** each `report.json`: the `startTime`, `duration` and project of every test.
- **Expected:**
  - The earliest `final` start is at or after the latest end of any `parallel` or `serial` test.
  - No two `final` tests overlap.
  - `TC-E-923` passes in every run, with thresholds as at `BASE` (TC-A-1209).
  - The figures `TC-E-923` logs are recorded. The same applies to every wall-clock test the owner
    places in `final` (G-1).
- **Mock needed:** none.
- **Measured:** 5 runs. Check the interval order per run, and the pass and logged medians per
  run.

### TC-E-1208

**The request-count checks still pass in parallel (NFR-005).**

- **Level:** Suite · **Priority:** P2 · **Technique:** EP · **Covers:** NFR-005
- **Pre:** the 5 runs of TC-E-1204.
- **Input:** the results of `TC-E-406`, `TC-E-419`, `TC-E-507`, and their project.
- **Expected:**
  - All pass in all 5 runs, in the `parallel` project. They count requests, not time, so they
    stay in `parallel` (design audit table).
  - If any failed under load, it would move to `serial` or `final`, not get a looser count.
- **Mock needed:** none.
- **Measured:** 5 runs. Check the verdict per run and the project.

### TC-E-1209

**`final` is skipped visibly when an earlier project fails.**

- **Level:** Suite · **Priority:** P2 · **Technique:** ST, EG · **Covers:** design §Risks,
  FR-005
- **Pre:** a scratch clone. A temporary spec `e2e/aa-probe.spec.ts` holds one test
  `TC-E-9999: probe` that fails. It is never committed.
- **Input:** `pnpm test:e2e aa-probe zz-api-logs vc-perf vcg-perf i18n-perf sl-perf` in the scratch clone (naming the
  final files makes Playwright run their dependency projects `parallel` and `serial` in full, so this is the whole
  suite plus the probe; T-010), then `pnpm test:report:vc`, the user-auth v1.0 report (which owns the `zz-api-logs` id TC-E-023) and
  `pnpm test:report:speed --no-features` on that report.
- **Expected:**
  - `test:e2e` exits non-zero.
  - Every `final` test is `skipped` in `report.json`.
  - `test:report:vc` prints `SKIPPED` for `TC-E-923`. The log-scan ids of `zz-api-logs` show
    `SKIPPED` in their report.
  - `test:report:speed` exits 1, naming `TC-E-923` and the log-scan ids as changed (`pass -> skip`).
  - Nothing reads as passed.
- **Mock needed:** the planted failing spec.
- **Measured:** 1 run. Check the statuses and the report lines.

### TC-E-1210

**Mock-pair tests never overlap.**

- **Level:** Suite · **Priority:** P1 · **Technique:** ST · **Covers:** FR-002, FR-006, I-2
- **Pre:** the 5 runs of TC-E-1204.
- **Input:** each `report.json`. The mock-pair tests are the set found in TC-A-1202. For each, take
  the interval `[startTime, startTime + duration]`.
- **Expected:**
  - No two mock-pair intervals overlap.
  - All mock-pair tests are in `serial` and none are in `parallel`.
  - `globalSetup`'s read-only warm-up ends before the first test starts.
- **Mock needed:** none.
- **Measured:** 5 runs. A pairwise interval check.

### TC-E-1211

**State tests do not depend on order or on each other.**

- **Level:** Suite · **Priority:** P2 · **Technique:** MR · **Covers:** ADR-003, FR-004, NFR-003
- **Pre:** T-004 and T-005 are in. The stack is running.
- **Input:** each of these on the state-looping specs only, with
  `--project=parallel --reporter=json`:
  1. `E2E_WORKERS=1 pnpm test:e2e sl-a11y hc-a11y tl-a11y vc-a11y sfe-a11y --repeat-each=2`.
     The second copy of each state sees whatever the first copy (and any `fresh` state) left in
     the worker seed.
  2. The same at the default workers, which gives a different split of states across workers.
- **Expected:**
  - In both runs every state test has the same verdict as in TC-E-1204.
  - In run 1, each `fresh` state's test reports a user id different from the worker seed's user
    id. The generator attaches it as a test annotation (**proposed** `seed-user`).
- **Mock needed:** none.
- **Measured:** 2 runs. Compare the per-test verdicts with TC-E-1204, and check the annotations.

### TC-E-1212

**A failing state is named (UC-003).**

- **Level:** Suite · **Priority:** P2 · **Technique:** EG · **Covers:** UC-003, FR-004, FR-005
- **Pre:** a scratch clone. The `enter` step of one `HC_STATES` state (`concentration-expanded`)
  is patched to add `<img src="x">` without `alt` to the page. The patch is never committed.
- **Input:** `pnpm test:e2e hc-a11y`, then `pnpm test:report:holdings`.
- **Expected:**
  - Exactly the `TC-E-415 … — concentration-expanded` test(s) fail. Every other state of
    `TC-E-415` passes.
  - The failure title names the state.
  - The report prints `TC-E-415` FAIL and names the failing test title.
- **Mock needed:** the planted patch.
- **Measured:** 1 run. Count the failing tests (one per variant of that state) and check the
  report line.

### TC-E-1213

**No single test is longer than the default timeout.**

- **Level:** Suite · **Priority:** P2 · **Technique:** BVA · **Covers:** FR-004, NFR-002 (spread)
- **Pre:** the 5 runs of TC-E-1204.
- **Input:** the `duration` of every result.
- **Expected:**
  - No test in `parallel` or `serial` takes over 60 s. The baseline's longest was `TC-E-415` at
    53 s as one loop. (The 60 s bound is unchanged by the owner's 2026-12-03 decision, which
    relaxed only the wall-time targets of NFR-001 and NFR-002.)
  - The 10 longest tests are listed in `timings.md`, so a new long test is visible.
- **Mock needed:** none.
- **Measured:** 5 runs. Compare the maximum duration with 60 000 ms, and record the top 10.

### TC-E-1214

**Mock-mode data survives a parallel run.**

- **Level:** Suite · **Priority:** P3 · **Technique:** EG · **Covers:** FR-002, FR-006
- **Pre:** the stack is running. Before the run, read `GET /settings` and `GET /stocks` of the
  fixed mock user through the mock API (`MOCK_API_ORIGIN`).
- **Input:** `pnpm test:e2e` (default workers), then read the same two resources again.
- **Expected:**
  - The `language` is restored by `TC-E-1022`.
  - The settings fields other than those the `@serial` tests write on purpose (each a new
    value per run, per CLAUDE.md) are unchanged.
  - No parallel test wrote to the mock user: every write to the mock API in `mock-server.log`
    comes from a `@serial` test's time window.
- **Mock needed:** none.
- **Measured:** 1 run. Diff before and after. Map each write line's timestamp to the serial
  intervals of `report.json`.

## 6. Coverage and traceability

### Requirement to case

| Requirement | Cases | Level |
|---|---|---|
| FR-001 workers > 1, `E2E_WORKERS` override | TC-U-1204..1206, TC-A-1203, TC-A-1204, TC-A-1205, TC-E-1202, TC-E-1204, TC-E-1205 | Unit, Script, Command, Suite |
| FR-002 shared-state specs on one worker, apart | TC-U-1207, TC-A-1200, TC-A-1201, TC-A-1202, TC-E-1207, TC-E-1209, TC-E-1210, TC-E-1214 | Unit, Script, Suite |
| FR-003 no auth-config change, timer cases kept | TC-A-1210, TC-E-1203 (`test:supabase` step) | Script, Suite |
| FR-004 one test per state, same checks | TC-U-1208..1212, TC-A-1207, TC-A-1208, TC-E-1200, TC-E-1211, TC-E-1212, TC-E-1213 | Unit, Script, Suite |
| FR-005 one verdict per id, split TC fails if any state fails | TC-A-1211, TC-E-1201, TC-E-1209, TC-E-1212 | Script, Suite |
| FR-006 coupling audit, couplings removed or serialised | TC-U-1201..1203, TC-A-1200, TC-A-1202, TC-A-1213, TC-E-1210, TC-E-1214 | Unit, Script, Command, Suite |
| FR-007 quick check | TC-U-1213..1217, TC-A-1214, TC-A-1216..1223 | Unit, Command |
| FR-008 gate commands unchanged, two tiers documented | TC-A-1206, TC-A-1224 | Command, Script |
| NFR-001 gate median < 14 min, max ≤ 15 min (owner decision 2026-12-03) | TC-E-1203 | Suite (3 runs) |
| NFR-002 E2E median < 700 s (owner decision 2026-12-03) | TC-E-1202, TC-E-1213 | Suite (3 runs) |
| NFR-003 5 green runs, retries 0 | TC-A-1203, TC-A-1209, TC-E-1204, TC-E-1206, TC-E-1211 | Script, Suite (5 runs) |
| NFR-004 every baseline id, same verdict, expected failures kept | TC-A-1212, TC-A-1225, TC-E-1200, TC-E-1201, TC-E-1205 | Script, Suite |
| NFR-005 timing thresholds kept, moved not loosened | TC-A-1201, TC-A-1209, TC-A-1223, TC-E-1206, TC-E-1207, TC-E-1208 | Script, Suite |
| NFR-006 quick check < 110 s (owner decision 2026-12-03) | TC-A-1215 | Command (3 runs) |
| UC-001 / UC-002 / UC-003 | TC-E-1203 / TC-A-1214, TC-A-1215 / TC-A-1207, TC-A-1211, TC-E-1212 | |

Every FR-001..008 and NFR-001..006 has at least one case.

### Case count per level

| Level | Ids | Count |
|---|---|---|
| Unit (in dev-plan.md, kept) | TC-U-1201..1217 | 17 |
| Script | TC-A-1200..1204, 1207..1212, 1224, 1225 | 13 |
| Command | TC-A-1205, 1206, 1213..1223 | 13 |
| Suite | TC-E-1200..1214 | 15 |
| **New in this document** | TC-A-1200..1225, TC-E-1200..1214 | **41** |

### Area to level

| Area | Unit | Script | Command | Suite |
|---|---|---|---|---|
| Project placement | ✓ | ✓ | ✓ | ✓ |
| Worker count | ✓ | ✓ | ✓ | ✓ |
| State-test generation | ✓ | ✓ | – | ✓ |
| Report folding and parity | – | ✓ | – | ✓ |
| Quick check behaviour | ✓ | – | ✓ | – |
| Timing (gate, E2E, quick) | – | – | ✓ | ✓ |
| Stability and isolation | – | ✓ | – | ✓ |
| No loosening (static) | – | ✓ | – | – |

## 7. Gaps, contradictions and proposed values for the owner

Status on 2026-12-03 (T-010): G-1 closed (five final specs), G-2 closed (TC-E-1022 is `@serial`, the scan in
`e2e/lib/serial-scan.test.ts` enforces the rule), G-3 closed (the Thai and graph loops were split in T-007), G-4 closed
(T-006 builds the union itself), G-5 accepted (the target, 110 s since the owner decision 2026-12-03, applies with the stack running; a cold stack is recorded only), G-6 closed
(own file list, `vitest related`), G-7, G-8 and G-11 accepted as proposed, G-9 and G-10 as built. See "Changes since
the draft" at the top.

- **G-1: more wall-clock tests than `final` holds.**
  - NFR-005 and design §Coupling audit name only `vc-perf` (`TC-E-923`), and TC-U-1207 fixes
    `FINAL_SPECS` to exactly `zz-api-logs` and `vc-perf`.
  - The suite has two more wall-clock tests:
    - `vcg-perf.spec.ts` (`TC-E-1117`: 300 ms medians, 100 ms longest task)
    - `i18n-perf.spec.ts` (`TC-E-1016`: p95 200 ms). Its comment says it relies on "the suite runs
      one worker".
  - Under parallel load these are the same risk as `TC-E-923`.
  - Proposed: add both to `FINAL_SPECS` and update TC-U-1207. TC-A-1201 and TC-E-1207 are
    written to accept that.
- **G-2: a mock-pair test missing from the `@serial` list.**
  - `TC-E-1022` in `i18n-switch.spec.ts` writes the fixed mock user's language through the mock
    API. FR-002 and the design list only `auth-mock-mode`, `sl-resilience` and `TC-E-422`.
  - The T-001 audit should catch it. TC-A-1202 checks it by scan, so the rule becomes "every
    mock-pair test is `@serial`", not a hand-kept list.
- **G-3: the state lists and loops in scope.**
  - FR-004 lists `STATES`, `HC_STATES`, `TL_STATES`, `VC_STATES` and the sfe states. The design's
    spec list stops at `sfe-*`.
  - These were not named: `VCG_STATES` (`vcg-a11y` `TC-E-1111..1113`, `vcg-responsive`) and the
    i18n walks (`i18n-a11y` `TC-E-1009/1010`, `i18n-responsive` `TC-E-1011/1012`), which re-walk
    the existing lists in Thai.
  - If they stay as single loops they may be the longest tests left, and they could break
    TC-E-1213's 60 s and the 420 s target (650 s since the owner's 2026-12-03 decision).
  - The owner should decide whether T-005 (or a new task) splits them too.
- **G-4: `--only-changed` intersects with the file filter.**
  - Design ADR-004 runs the mapped specs "plus `--only-changed=main`". Playwright applies its
    filters together, so one call with both a file list and `--only-changed` runs only the files
    that match both.
  - The command must build the union itself (TC-A-1222). Worth checking against the Playwright
    1.65 docs while doing T-006.
- **G-5: the quick check with the stack stopped.**
  - NFR-006 allows the stack to be "started by the command", but a cold `supabase start` alone can
    take longer than 90 s.
  - Proposed: the 90 s applies with the stack running and the E2E servers started by the command.
    A cold stack is recorded only (TC-A-1215).
- **G-6: untracked files and `vitest --changed`.**
  - FR-007 says "including uncommitted changes". Vitest's `--changed <ref>` is based on git and
    may not see untracked files.
  - TC-A-1220 row 4 makes the command responsible for them.
- **G-7: which baseline.**
  - NFR-004 says "the reports of 2026-11-27". T-001 writes `baseline-verdicts.json` from a new
    run on `main`. Since then the suite has gained the value-chains v2.0 work, so the id sets
    differ.
  - Proposed: the baseline is T-001's file (`BASE`), and the 2026-11-27 reports are history.
- **G-8: a fixed finding during this slice.**
  - If running alone made a pinned `test.fail` pass (or fail differently), NFR-004 calls that a
    changed verdict.
  - Proposed (TC-A-1212 S5): `test:report:speed` fails and the owner decides. The `test.fail`
    is not removed silently.
- **G-9: the empty `E2E_WORKERS` value and the padded number** (TC-A-1204, TC-A-1205): the
  proposed behaviour is that empty means unset and padded is refused.
- **G-10: the quick check's ref, timing and output details.**
  - The proposed values are:
    - an invalid ref fails (TC-A-1221)
    - both runners run even when the first fails (TC-A-1219)
    - a docs-only run finishes in under 10 s (TC-A-1216)
    - a final-only change prints a note (TC-A-1223)
    - the generator attaches a `seed-user` annotation (TC-E-1211)
  - None of these is in the documents.
- **G-11: FR-005 is missing two report scripts.** FR-005 lists six report scripts.
  `test:report:vcg` and `test:report:i18n` also exist, and they are included in TC-A-1211 and
  TC-E-1201.
