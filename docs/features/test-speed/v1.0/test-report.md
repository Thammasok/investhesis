---
version: 1.0
status: review
date: 2026-12-03
task: T-010
---

# Test report: Faster Test Suite

Results of every case of [test-cases.md](test-cases.md): the 17 `TC-U-1201..1217` cases of the task contracts and the
41 `TC-A-1200..1225` and `TC-E-1200..1214` cases. The case table is the output of `pnpm test:report:speed` after the
final series and `pnpm test:report:unit`, with the scripted checks of `scripts/test-speed-checks.mjs`.

**Result: all 58 cases pass, nothing pinned.** The targets are the owner's of 2026-12-03 after T-010's first
measurements (NFR-001 gate median under 14 min and no run over 15 min, NFR-002 E2E median under 700 s, NFR-006 quick
check under 110 s; workers stay at 4). On the final code: gate median 813 s (13.6 min), slowest 830 s; E2E median 641 s;
quick check 108.4 to 109.8 s; five green E2E runs in a row; the one-worker run green with the baseline verdicts; NFR-004
parity holds (every baseline id present, the only changes the four the owner decided). Findings TS-1 and TS-2 (first
report) were fixed at their cause.

## How the cases are automated

| Where | Cases | Run by |
|---|---|---|
| `e2e/lib/*.test.ts`, `scripts/lib/quick-map.test.ts` (earlier tasks) | TC-U-1201..1217, TC-A-1202 (scan), TC-A-1222 (pure part) | `pnpm test` (e2e-lib step) |
| `scripts/lib/test-speed.test.ts` | TC-A-1200..1204, 1206..1211, 1224, 1225: Playwright `--list` (config and placement, starts no server), the state-test titles against the state lists, the sources at the baseline commit `44fbffd` against HEAD (checks, timeouts, thresholds), the eight report scripts on fixture reports, the docs, the baseline file | `pnpm test` (e2e-lib step) |
| `scripts/lib/speed-report.test.ts`, `speed-runs.test.ts` | TC-A-1212 (S1..S7 and the intended-change rule), the run checks behind TC-E-1204, 1207, 1208, 1210, 1213, 1214 | `pnpm test` (e2e-lib step) |
| `scripts/test-speed-checks.mjs` | TC-A-1205, 1213..1223, TC-E-1205, 1209, 1211, 1212 (stack, Playwright runs, a scratch worktree of HEAD; quick-check selection cases with stub `pnpm`/`node` on PATH, TC-A-1214, 1215, 1216 and one row of 1219 for real) | by hand: `node scripts/test-speed-checks.mjs <group>` |
| `scripts/gate-timing.mjs` + `scripts/test-speed-report.mjs` | TC-E-1200..1204, 1206..1208, 1210, 1213, 1214 | `node scripts/gate-timing.mjs --runs 3`, `pnpm test:report:speed` |

`pnpm test:report:speed` exits 1 when a baseline id is missing or its verdict changed outside
[intended-verdict-changes.json](intended-verdict-changes.json), or a feature report disagrees with the baseline
(TC-E-1200, 1201). The TC-12xx table is printed with it; `--strict` also fails on a 12xx case that fails.
How it reads the reports (decided in T-010, recorded in test-cases.md "Changes since the draft"): a feature report's
`pass (withheld part: …)` is a pass; ids newer than the baseline (the TC-12xx ids, the e2e-lib step, TC-A-1000 reused,
TC-A-317 manual) are listed as `new` and never fail it; a pinned `test.fail` that starts passing fails it.

## Timed series (NFR-001, NFR-002, NFR-003)

Owner's machine (10 cores, Docker running local Supabase), Node 26.14.0, `E2E_WORKERS` unset (4), `retries: 0`, run 1
started with the stack stopped, a warm-up `pnpm build` and `--list` before the series, a `caffeinate` assertion held.
Commit `1e4e575` (the last code commit is `f2154c0`; `1e4e575` changes docs only). Per-step seconds of every run of the
day, including the earlier and abandoned series, are in [timings.md](timings.md) (§Full-gate runs, UTC times).

| Run | db:start+reset | test:supabase | lint | typecheck | test | build | test:e2e | Total |
|---|---|---|---|---|---|---|---|---|
| gate-12 | 18 | 111 | 0 | 1 | 50 | 2 | 648 | 830 s (13.8 min) |
| gate-13 | 9 | 111 | 0 | 1 | 50 | 1 | 641 | 813 s (13.6 min) |
| gate-14 | 9 | 110 | 0 | 1 | 48 | 1 | 640 | 811 s (13.5 min) |
| **median** | 9 | 111 | 0 | 1 | 50 | 1 | **641** | **813 s (13.6 min)** |
| **max** | 18 | 111 | 0 | 1 | 50 | 2 | 648 | **830 s (13.8 min)** |
| e2e-3, e2e-4 (E2E only) | | | | | | | 644, 638 | |

- NFR-001: median 813 s against under 840 s, slowest 830 s against at most 900 s. **Met.**
- NFR-002: E2E median 641 s over the three gate runs (640.3 to 648.3 s; 641 s over all five) against under 700 s. **Met.**
- NFR-003: five green E2E runs in a row at the default, `retries: 0`, no retry, no flaky test. **Met.**
- Every gate step passed in all three runs: `test:supabase` 94/94, Vitest domain 244/244, api 580/580, web 1186 + 2
  expected failures /1188, e2e-lib 171/171, E2E 834 passed (expected failures included) + 6 skipped (the hand-run
  audit spec) of 840. The `test` step is about 8 s longer than in the first series because the web wall-clock tests
  now run after the rest (TS-2 below).
- NFR-005: `TC-E-923` passed in `final` in all five runs (scope median 119 to 182 ms against 200 ms).

The first series of the day (`9f29189`, 827, 829 and 874 s; E2E median 665 s) missed the targets of that time
(13 and 14 min, 650 s) and led to the owner's decision; it and the abandoned runs stay in timings.md.

## Quick check (NFR-006)

`pnpm test:quick` with a committed one-line change in `apps/web/src/features/chains/components/chain-section.tsx`
(web Vitest related files, then the six `vc-*` specs on `parallel` + `serial`), stack running, servers started by
the command, warm caches, in a scratch worktree of HEAD (`1e4e575`), each run's output kept in
`e2e/.output/speed/quick-run-<n>.log`:

| Series | Runs (s) | Max | Target | Result |
|---|---|---|---|---|
| at `09fa3eb` | 99.9, 100.8, 98.4 | 100.8 s | 90 s then | – |
| at `9f29189` | 102.8, 101.2, 101.8 (exit 1, TS-2) | 102.8 s | 90 s then | – |
| **at `1e4e575`** | **108.4, 109.8, 109.6** | **109.8 s** | **under 110 s** | **met** |

The run is about 32 s of web Vitest (956 related tests; about 7 s more than before, since the ten wall-clock files now
run one at a time after the rest, the TS-2 fix) and about 75 s of Playwright (server start and global-setup warm-up, then
the 83 `vc-*` tests on 4 workers). **The margin is 0.2 s**: on a busier machine a run will go over 110 s.

## Case results

Output of `pnpm test:report:speed` on the series at `1e4e575` (exit 0: parity and feature reports pass), with the
scripted checks (`e2e/.output/speed/checks.json`): TC-A-1214..1223 and TC-E-1205 ran at `1e4e575`; TC-E-1211 at
`9f29189`; TC-A-1205, 1213 and TC-E-1209, 1212 earlier the same day (`09fa3eb`, `73ef708`); none of the code changes
since touches what those four check. Details are cut to fit.

| TC | Result | Where | Detail (from the run) |
|---|---|---|---|
| TC-A-1200 | pass | test-speed.test.ts | 1 tests |
| TC-A-1201 | pass | test-speed.test.ts | 1 tests |
| TC-A-1202 | pass | serial-scan.test.ts, test-speed.test.ts | 6 tests |
| TC-A-1203 | pass | test-speed.test.ts | 1 tests |
| TC-A-1204 | pass | test-speed.test.ts | 1 tests |
| TC-A-1205 | pass | test-speed-checks | ok: E2E_WORKERS="0": exit 1 in 1.3 s, names the variable and value true, report.json untouched true, ports left listening [] / ok: E2E_WORKERS="-1": exit 1 in 1.2 s, names the variable and value true, report.json untouched true, ports left listening [] / ok… |
| TC-A-1206 | pass | test-speed.test.ts | 1 tests |
| TC-A-1207 | pass | test-speed.test.ts | 17 tests |
| TC-A-1208 | pass | test-speed.test.ts | 15 tests |
| TC-A-1209 | pass | test-speed.test.ts | 8 tests |
| TC-A-1210 | pass | test-speed.test.ts | 1 tests |
| TC-A-1211 | pass | test-speed.test.ts | 48 tests |
| TC-A-1212 | pass | speed-report.test.ts | 19 tests |
| TC-A-1213 | pass | test-speed-checks | ok: E2E_AUDIT=1: exit 0, 90 states checked, 4 WRITES lines; writing states [import-step3-summary, settings-dialog-with-rate, undo-toast-visible, rename-dialog-gone-alert] (backup changed: [import-step3-summary, settings-dialog-with-rate]) vs fresh flags [im… |
| TC-A-1214 | pass | test-speed-checks | ok: exit 0 in 114 s; packages [@investhesis/web]; specs [vc-a11y.spec.ts,vc-chains.spec.ts,vc-keyboard.spec.ts,vc-privacy.spec.ts,vc-rename.spec.ts,vc-responsive.spec.ts] with reason true; shared lines 0; ran projects [parallel] files [vc-a11y.spec.ts,vc-ch… |
| TC-A-1215 | pass | test-speed-checks | ok: stack running, servers started by the command: 108.4 s (exit 0), 109.8 s (exit 0), 109.6 s (exit 0); max 109.8 s (target under 110 s) |
| TC-A-1216 | pass | test-speed-checks | ok: exit 0 in 0.1 s, prints "nothing to test" true, no runner started true, report.json untouched true |
| TC-A-1217 | pass | test-speed-checks | ok: apps/web/src/components/layout/app-layout.tsx: exit 0, shared line 1x naming the path true, packages [@investhesis/web], specs [] / ok: apps/web/src/lib/number-format.ts: exit 0, shared line 1x naming the path true, packages [@investhesis/web], specs []… |
| TC-A-1218 | pass | test-speed-checks | ok: exit 0; packages [@investhesis/domain,@investhesis/api,@investhesis/web]; 3 vitest calls, each "vitest related --run <changed files>" (not --changed, T-006) true; shared line 1x (no packages/domain/ map entry) |
| TC-A-1219 | pass | test-speed-checks | ok: Q1 (vitest exit 0, playwright exit 0): exit 0, both runners started true / ok: Q2 (vitest exit 1, playwright exit 0): exit 1, both runners started true / ok: Q3 (vitest exit 0, playwright exit 1): exit 1, both runners started true / ok: Q4 (vitest exit … |
| TC-A-1220 | pass | test-speed-checks | ok: row 1 committed: exit 0, packages [@investhesis/web], specs tl-* true / ok: row 2 staged: exit 0, packages [@investhesis/web], specs tl-* true / ok: row 3 unstaged: exit 0, packages [@investhesis/web], specs tl-* true / ok: row 4 untracked: exit 0, pack… |
| TC-A-1221 | pass | test-speed-checks | ok: HEAD~1 (docs only in range): exit 0, "nothing to test" true / ok: main (C1 in range): exit 0, packages [@investhesis/web], vc-* specs true / ok: no-such-ref: exit 2 before any runner (0 calls), message names the ref true |
| TC-A-1222 | pass | quick-map.test.ts; test-speed-checks | 4 tests / ok: row 1 (e2e/sl-import.spec.ts): 1 specs, union as expected true / ok: row 2 (e2e/lib/tl.ts): 7 specs, union as expected true / ok: row 3 (apps/web/src/features/chains/components/chain-section.tsx + e2e/sl-import.spec.ts): 7 specs, union as expe… |
| TC-A-1223 | pass | test-speed-checks | ok: e2e/vc-perf.spec.ts: exit 0, final run false, test:supabase started false, prints "covered only by the full gate" naming it true / ok: e2e/zz-api-logs.spec.ts: exit 0, final run false, test:supabase started false, prints "covered only by the full gate" … |
| TC-A-1224 | pass | test-speed.test.ts | 4 tests |
| TC-A-1225 | pass | test-speed.test.ts | 3 tests |
| TC-E-1200 | pass | parity | parity ok; last recorded run e2e-4 green |
| TC-E-1201 | pass | speed-report.test.ts; feature reports | 8 tests / 8 scripts |
| TC-E-1202 | pass | gate-runs | test:e2e 648 s, 641 s, 640 s; median 641 s (target < 700 s) |
| TC-E-1203 | pass | gate-runs | totals 830 s, 813 s, 811 s; median 813 s (< 840 s), max 830 s (<= 900 s); 3/3 green |
| TC-E-1204 | pass | speed-runs.test.ts; gate-runs | 1 tests / 5 green run(s) in a row at the end of 5 (need 5) |
| TC-E-1205 | pass | test-speed-checks | ok: E2E_WORKERS=1 pnpm test:e2e: exit 0 in 2031 s (baseline one-worker 2,453 s), expected 834, unexpected 0, skipped 6 / ok: parallel indices [0], 0 overlapping test pairs / ok: parity with the baseline over 227 E2E ids: PASS (same 1340, intended 4, changed… |
| TC-E-1206 | pass | timings.md (T-007) | 3 runs at 6 workers (m6r1 571 s green; m6r2 503 s failed: TC-E-1110 failed; `final` skipped; m6r3 549 s green); every failure has its cause and fix recorded |
| TC-E-1207 | pass | speed-runs.test.ts; gate-runs | 3 tests / gate-12 ordered, gate-13 ordered, gate-14 ordered, e2e-3 ordered, e2e-4 ordered; TC-E-923 passed in final every run; gate-12: TC-E-923 regroup of 200 stocks in 20 chains (browser): scope median 122.4 ms (max 203.2), filter median 96.0 ms (max 165.… |
| TC-E-1208 | pass | speed-runs.test.ts; gate-runs | 1 tests / 15 results over 5 runs, 0 failed, projects parallel |
| TC-E-1209 | pass | test-speed-checks | ok: test:e2e exit 1; 5 final tests, all skipped true / ok: test:report:vc TC-E-923: "SKIPPED"; user-auth v1.0 report TC-E-023 (zz-api-logs): "SKIPPED" / ok: test:report:speed exit 1, lists "TC-E-923 pass -> skip" true and "TC-E-023 pass -> skip" true |
| TC-E-1210 | pass | speed-runs.test.ts; gate-runs | 1 tests / gate-12 4 serial tests, no overlap, gate-13 4 serial tests, no overlap, gate-14 4 serial tests, no overlap, e2e-3 4 serial tests, no overlap, e2e-4 4 serial tests, no overlap |
| TC-E-1211 | pass | test-speed-checks | ok: 1 worker, --repeat-each=2: exit 0, 554 tests, 0 verdicts differ from e2e-2; 20 fresh results, each with a user no worker seed used true / ok: default workers: exit 0, 277 tests, 0 verdicts differ from e2e-2; 10 fresh results, each with a user no worker … |
| TC-E-1212 | pass | test-speed-checks | ok: exit 1; 2 of 44 TC-E-415 tests failed: [TC-E-415: no axe violations on a holdings or concentration state — concentration-expanded (light) \| TC-E-415: no axe violations on a holdings or concentration state — concentration-expanded (dark)] / ok: the Play… |
| TC-E-1213 | pass | speed-runs.test.ts; gate-runs | 1 tests / longest parallel/serial test 49 s (limit 60 s); top: 48 s TC-E-1008: the order of rows, options and groups does not depend on the language (i18n-data.spec.ts) \| 45 s TC-E-1107: the graph works with the keyboard alone and every focused link stays … |
| TC-E-1214 | pass | speed-runs.test.ts; gate-runs | 2 tests / e2e-4: language kept, every mock write inside a serial test; stocks 2 -> 3, lists 0 -> 0 |
| TC-U-1201 | pass | backup-diff.test.ts | 1 tests |
| TC-U-1202 | pass | backup-diff.test.ts | 1 tests |
| TC-U-1203 | pass | backup-diff.test.ts | 1 tests |
| TC-U-1204 | pass | projects.test.ts | 2 tests |
| TC-U-1205 | pass | projects.test.ts | 3 tests |
| TC-U-1206 | pass | projects.test.ts | 8 tests |
| TC-U-1207 | pass | projects.test.ts | 1 tests |
| TC-U-1208 | pass | state-tests.test.ts | 1 tests |
| TC-U-1209 | pass | state-tests.test.ts | 1 tests |
| TC-U-1210 | pass | state-tests.test.ts | 2 tests |
| TC-U-1211 | pass | state-tests.test.ts | 1 tests |
| TC-U-1212 | pass | state-tests.test.ts | 2 tests |
| TC-U-1213 | pass | quick-map.test.ts | 1 tests |
| TC-U-1214 | pass | quick-map.test.ts | 2 tests |
| TC-U-1215 | pass | quick-map.test.ts | 3 tests |
| TC-U-1216 | pass | quick-map.test.ts | 1 tests |
| TC-U-1217 | pass | quick-map.test.ts | 1 tests |

Notes on single cases:

- TC-A-1213: the audit found the four `fresh` states and no other; two of them (`undo-toast-visible`,
  `rename-dialog-gone-alert`) write and then undo, so their backup is unchanged but they send writes, as design.md says.
- TC-E-1201: the eight feature reports print one row per id; no row disagrees with the baseline. The
  `scripts/lib/speed-report.test.ts` rows under this id are the unit tests of the reading rules.
- TC-E-1205: `E2E_WORKERS=1 pnpm test:e2e` ran 2,031 s (the baseline one-worker run took 2,453 s), 834 passed, 6 skipped
  (the audit spec), one worker at a time with no overlap, and its verdicts equal the baseline.
- TC-E-1206: taken from T-007's three 6-worker runs (timings.md): one red run (TC-E-1110, F-VC-5, pinned) whose cause and
  fix are recorded, which the case allows.
- TC-E-1209: naming the five final files makes Playwright run `parallel` and `serial` in full, so the probe run is a
  whole suite plus the failing probe; every final test was skipped and both reports said SKIPPED.
- TC-E-1211: 554 state tests on one worker with `--repeat-each=2` and 277 at the default, every verdict equal to a
  green run; each `fresh` state ran as its own user.
- TC-E-1214: the mock user's language was the same before and after, and every write in `mock-server.log` falls inside
  a `serial` test (the `@serial` tests add a stock each run, as CLAUDE.md says).

## Findings

Both findings of the first report were fixed at their cause; none is open and nothing was pinned or loosened.

- **TS-1 (fixed): the one-worker run stalled in TC-E-520 because the machine slept, and showed another test's page
  because TC-E-1002 leaked two browser contexts.** The three TC-E-520 tests started at 12:55, 13:00 and 13:05 UTC; the
  pmset log shows a clamshell sleep at 19:55:09 +07 (12:55 UTC) with dark wakes at 20:00, 20:05 and 20:10 +07, so each
  test got a few seconds in a dark wake, the Vite page lost its server ("server connection lost. Polling for
  restart..."), the Filters sheet re-rendered, and the test ended only at the next wake. That is an environment
  problem: `scripts/gate-timing.mjs` and `scripts/test-speed-checks.mjs` now hold a `caffeinate` assertion (a closed lid
  still sleeps the machine). The page "signed in as an earlier user" was not the test's page: TC-E-1002 (`i18n-switch`)
  opened two contexts with `browser.newContext` and never closed them, so their signed-in pages stayed in the worker's
  browser, and Playwright's trace and failure screenshots include every open page. On one worker the browser lives for
  the whole run, so they were still there 20 tests later. TC-E-1002 now closes both in a `finally` (`544b8f1`). The
  stateTests seeds, storage, the sign-in helper and the test's own page were not involved. The one-worker run is green.
- **TS-2 (fixed): two web Vitest tests were timing-sensitive.**
  - TC-U-600 read the `Search: ptt` badge with `getByText` right after the address changed, but the badge renders
    once the router has committed it, which can be one render later. It now waits with `findByText` (`398cbcf`).
  - TC-U-937 (200 ms p95 of regrouping 200 stocks in jsdom) measured 70 to 82 ms alone but 200 to 243 ms when about a
    hundred jsdom files ran beside it on the same CPUs (it also failed once in a plain `vitest run` of the web
    package during this check). The ten web files with wall-clock thresholds now run in their own Vitest project,
    `web-timing`, after every other file (`sequence.groupOrder`) and one file at a time (`7ef435b`), the web
    counterpart of the E2E `final` project. TC-U-937 then measured 59 to 72 ms in six related runs. No threshold
    changed.
- **Also fixed during T-010** (each its own commit): TC-E-1116 read a random harness id holding "850" in tab storage
  (`958f0e9`, the id is letters only now); TC-E-902 read the view before its search applied (`9f29189`, waits for
  `q=t` and the view; 16/16 at 6 workers).
- **Environment**: gate-6 of the first series also stalled when the machine slept (lid closed); runs marked
  `interrupted` are left out of the series.

## Pinned findings

None added by T-010. The suite's existing pins are unchanged, and the four owner-decided verdict changes
(TC-E-1009 to pass; HF-8, F-VC-4, F-VC-5) are accepted by the speed report through
[intended-verdict-changes.json](intended-verdict-changes.json).
