---
version: 1.0
status: review
date: 2026-12-03
task: T-010
---

# Test report: Faster Test Suite

Results of every case of [test-cases.md](test-cases.md): the 17 `TC-U-1201..1217` cases of the task contracts and the
41 `TC-A-1200..1225` and `TC-E-1200..1214` cases. The case table is the output of `pnpm test:report:speed` after the
series below and `pnpm test:report:unit`, with the scripted checks of `scripts/test-speed-checks.mjs`.

**Result: 54 of 58 cases pass, 4 fail.** Three fail on time targets: TC-A-1215 (quick check 101 to 103 s against
90 s, NFR-006), TC-E-1202 (E2E median 665 s against 650 s, NFR-002) and TC-E-1203 (gate median 829 s against 780 s,
maximum 874 s against 840 s, NFR-001). One fails on behaviour: TC-E-1205, the one-worker fallback run, had three
TC-E-520 tests overrun their timeout (finding **TS-1**, cause not found). Every other case passes, including NFR-004
parity (every baseline id present, verdicts unchanged apart from the four owner-decided changes), five green E2E runs
in a row (NFR-003), the timing tests running alone in `final` (NFR-005) and every placement, report and quick-check
behaviour case. Nothing is pinned: the time misses are measurements, not tests, and TS-1 does not occur in the gate.
The targets were not changed. All four need the owner (see Findings).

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

Owner's machine (10 cores, Docker running local Supabase), Node 26.14.0, `E2E_WORKERS` unset (4), `retries: 0`,
run 1 started with the stack stopped, a warm-up `pnpm build` and `--list` before the series. Per-step seconds of
every run, including the abandoned ones, are in [timings.md](timings.md) (§Full-gate runs, UTC times).

| Run (commit `9f29189`) | db:start+reset | test:supabase | lint | typecheck | test | build | test:e2e | Total |
|---|---|---|---|---|---|---|---|---|
| gate-9 | 16 | 110 | 0 | 2 | 39 | 2 | 659 | 827 s (13.8 min) |
| gate-10 | 10 | 110 | 0 | 1 | 41 | 2 | 665 | 829 s (13.8 min) |
| gate-11 | 10 | 110 | 0 | 2 | 42 | 2 | 709 | 874 s (14.6 min) |
| **median** | 10 | 110 | 0 | 2 | 41 | 2 | **665** | **829 s (13.8 min)** |
| **max** | 16 | 110 | 0 | 2 | 42 | 2 | 709 | **874 s (14.6 min)** |
| e2e-1, e2e-2 (E2E only) | | | | | | | 709, 650 | |

- NFR-001: median 829 s against under 780 s (13 min), maximum 874 s against at most 840 s (14 min). **Not met.**
- NFR-002: E2E median 665 s over the three gate runs (and over all five) against under 650 s. **Not met.**
- NFR-003: five green E2E runs in a row at the default, `retries: 0`, no retry, no flaky test. **Met.**
- Every gate step passed in all three runs: `test:supabase` 94/94, Vitest domain 244/244, api 580/580, web 1186 + 2
  expected failures /1188, e2e-lib 171/171, E2E 834 passed (expected failures included) + 6 skipped (the hand-run
  audit spec) of 840.

The E2E step measured 612 to 671 s in T-007's runs this morning and 650 to 709 s here; with nothing else of the suite
running, the rest of the gate is a steady 165 to 175 s, so the gate median meets 13 minutes only when E2E stays under
about 610 s, and a run stays under 14 minutes only when E2E stays under about 670 s. The owner's desktop apps (a
browser, Discord) were open during the series.

Runs left out of the series (all in timings.md): gate-1 and gate-2 (`1fd5c09`, 878 s and 863 s, green) and gate-3
(red: TC-E-1116, a test defect, fixed in `958f0e9`); gate-4 and gate-5 (`958f0e9`, 830 s and 834 s, green) and gate-6
(interrupted: the machine slept with the lid closed, pmset log 16:26-16:29 +07, and the `test` step timed out);
gate-7 (`e1a7e64`, red: TC-E-902, a test defect, fixed in `9f29189`) and gate-8 (stopped by hand). Every green run of
the day was between 827 and 878 s.

## Quick check (NFR-006)

`pnpm test:quick` with a committed one-line change in `apps/web/src/features/chains/components/chain-section.tsx`
(web Vitest related files, then the six `vc-*` specs on `parallel` + `serial`), stack running, servers started by
the command, warm caches, in a scratch worktree of HEAD:

| Series | Runs (s) | Max | Target | Result |
|---|---|---|---|---|
| at `09fa3eb` (12:05 +07) | 99.9, 100.8, 98.4 | 100.8 s | under 90 s | not met |
| at `9f29189` (19:20 +07, re-measured) | 102.8, 101.2, 101.8 | 102.8 s | under 90 s | **not met** |

T-005 brought it from 118 s to 98 s; it is still 9 to 13 s over. Each run spends about 25 s in web Vitest (the files
related to the change: 956 tests, since `chain-section.tsx` reaches most of the chains feature) and about 75 s in
Playwright (server start and global-setup warm-up about 30 s, the 83 `vc-*` tests about 45 s on 4 workers). The third
run at `9f29189` exited 1: Playwright passed (83/83), and web Vitest failed, see finding TS-2. The setting with the stack
stopped (G-5) was not measured: the stack was kept running for the gate series.

## Case results

Output of `pnpm test:report:speed` on the series at `9f29189` (exit 0: parity and feature reports pass), with the
scripted checks of the same day (`e2e/.output/speed/checks.json`; TC-A-1205, 1213, 1216..1223 and TC-E-1209, 1212
ran at `09fa3eb`/`73ef708`, before the two test fixes and the report change, none of which touch what they check;
TC-A-1214, 1215, TC-E-1205 and 1211 ran at `9f29189`). Details are cut to fit.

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
| TC-A-1214 | pass | test-speed-checks | ok: exit 0 in 107 s; packages [@investhesis/web]; specs [vc-a11y.spec.ts,vc-chains.spec.ts,vc-keyboard.spec.ts,vc-privacy.spec.ts,vc-rename.spec.ts,vc-responsive.spec.ts] with reason true; shared lines 0; ran projects [parallel] files [vc-a11y.spec.ts,vc-ch… |
| TC-A-1215 | **FAIL** | test-speed-checks | FAILED: stack running, servers started by the command: 102.8 s (exit 0), 101.2 s (exit 0), 101.8 s (exit 1); max 102.8 s (target under 90 s) |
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
| TC-E-1200 | pass | parity | parity ok; last recorded run e2e-2 green |
| TC-E-1201 | pass | speed-report.test.ts; feature reports | 8 tests / 8 scripts |
| TC-E-1202 | **FAIL** | gate-runs | test:e2e 659 s, 665 s, 709 s; median 665 s (target < 650 s) |
| TC-E-1203 | **FAIL** | gate-runs | totals 827 s, 829 s, 874 s; median 829 s (< 780 s), max 874 s (<= 840 s); 3/3 green |
| TC-E-1204 | pass | speed-runs.test.ts; gate-runs | 1 tests / 5 green run(s) in a row at the end of 5 (need 5) |
| TC-E-1205 | **FAIL** | test-speed-checks | FAILED: E2E_WORKERS=1 pnpm test:e2e: exit 1 in 3071 s (baseline one-worker 2,453 s), expected 826, unexpected 3, skipped 11 / FAILED: parallel indices [0,-1], 0 overlapping test pairs / FAILED: parity with the baseline over 227 E2E ids: FAIL (same 1334, int… |
| TC-E-1206 | pass | timings.md (T-007) | 3 runs at 6 workers (m6r1 571 s green; m6r2 503 s failed: TC-E-1110 failed; `final` skipped; m6r3 549 s green); every failure has its cause and fix recorded |
| TC-E-1207 | pass | speed-runs.test.ts; gate-runs | 3 tests / gate-9 ordered, gate-10 ordered, gate-11 ordered, e2e-1 ordered, e2e-2 ordered; TC-E-923 passed in final every run; gate-9: TC-E-923 regroup of 200 stocks in 20 chains (browser): scope median 143.4 ms (max 212.8), filter median 88.8 ms (max 151.1)… |
| TC-E-1208 | pass | speed-runs.test.ts; gate-runs | 1 tests / 15 results over 5 runs, 0 failed, projects parallel |
| TC-E-1209 | pass | test-speed-checks | ok: test:e2e exit 1; 5 final tests, all skipped true / ok: test:report:vc TC-E-923: "SKIPPED"; user-auth v1.0 report TC-E-023 (zz-api-logs): "SKIPPED" / ok: test:report:speed exit 1, lists "TC-E-923 pass -> skip" true and "TC-E-023 pass -> skip" true |
| TC-E-1210 | pass | speed-runs.test.ts; gate-runs | 1 tests / gate-9 4 serial tests, no overlap, gate-10 4 serial tests, no overlap, gate-11 4 serial tests, no overlap, e2e-1 4 serial tests, no overlap, e2e-2 4 serial tests, no overlap |
| TC-E-1211 | pass | test-speed-checks | ok: 1 worker, --repeat-each=2: exit 0, 554 tests, 0 verdicts differ from e2e-2; 20 fresh results, each with a user no worker seed used true / ok: default workers: exit 0, 277 tests, 0 verdicts differ from e2e-2; 10 fresh results, each with a user no worker … |
| TC-E-1212 | pass | test-speed-checks | ok: exit 1; 2 of 44 TC-E-415 tests failed: [TC-E-415: no axe violations on a holdings or concentration state — concentration-expanded (light) \| TC-E-415: no axe violations on a holdings or concentration state — concentration-expanded (dark)] / ok: the Play… |
| TC-E-1213 | pass | speed-runs.test.ts; gate-runs | 1 tests / longest parallel/serial test 56 s (limit 60 s); top: 48 s TC-E-1008: the order of rows, options and groups does not depend on the language (i18n-data.spec.ts) \| 45 s TC-E-1107: the graph works with the keyboard alone and every focused link stays … |
| TC-E-1214 | pass | speed-runs.test.ts; gate-runs | 2 tests / e2e-2: language kept, every mock write inside a serial test; stocks 2 -> 3, lists 0 -> 0 |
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
- TC-E-1206: taken from T-007's three 6-worker runs (timings.md): one red run (TC-E-1110, F-VC-5, pinned) whose cause and
  fix are recorded, which the case allows.
- TC-E-1207: `TC-E-923` passed in `final` in all five runs (scope median 120 to 185 ms against 200 ms).
- TC-E-1209: naming the five final files makes Playwright run `parallel` and `serial` in full, so the probe run is a
  whole suite plus the failing probe; every final test was skipped and both reports said SKIPPED.
- TC-E-1211: 554 state tests on one worker with `--repeat-each=2` and 277 at the default, every verdict equal to run
  e2e-2; each `fresh` state ran as its own user.
- TC-E-1214: the mock user's language was the same before and after, and every write in `mock-server.log` falls inside
  a `serial` test (the `@serial` tests add a stock each run, as CLAUDE.md says).
- TC-E-1205 "parallel indices [0,-1]": -1 is the index of the skipped `final` tests (they never got a worker); the run
  did use one worker at a time, with no overlap. The case fails on the three timeouts and on the parity of that run
  (those three ids plus the five skipped final ids).

## Findings and decisions for the owner

### Decisions needed

1. **NFR-001 and NFR-002 are not met at the default of 4 workers** on this machine today: gate median 829 s (13.8 min)
   and maximum 874 s (14.6 min) against 13 and 14 min; E2E median 665 s against 650 s. Every green gate run of the day
   (nine, 827 to 878 s) was over 13 min. T-007's morning runs were 612 to 671 s for E2E alone; the afternoon ran 650 to
   709 s with the owner's desktop apps open. Options: accept the figures, raise the targets again, measure 6 workers
   (549 s median in T-007, CPU-bound), or the follow-up in `docs/todo.md` (E2E on a production build).
2. **NFR-006 is not met**: the quick check takes 101 to 103 s against 90 s (98 s after T-005). Options: accept, or cut
   the Playwright start (global-setup warms every route; the quick check could warm only the routes of its specs).

### Findings

- **TS-1 (open, cause not found): TC-E-520 overran its 60 s timeout by about 4 minutes, three times, in the one-worker
  run** (`E2E_WORKERS=1 pnpm test:e2e`, TC-E-1205). In each, `prepare` opened the Filters sheet and clicked the Themes
  section trigger, which Playwright reported as "not stable" and then "detached from the DOM" over and over; the test
  ended only after about 300 s, and the worker was replaced. It hit one test in each of three consecutive workers,
  then the fourth worker ran the remaining 195 tests clean. The failure screenshots show three pages in the failing
  test's context, one signed in as a user of an earlier `i18n-switch` test, which the test never opened. It did not
  happen in an isolated one-worker run of `sfe-a11y` (46/46), nor in any of the 9 gate or E2E runs at 4 workers. Not
  pinned (the gate never runs one worker and the case passes there); evidence in
  `e2e/.output/speed/one-worker/report.json` and the trace. The one-worker fallback (FR-001) is therefore not proven
  green; it needs a look before anyone relies on `E2E_WORKERS=1`.
- **TS-2 (open): two web Vitest tests are timing-sensitive outside the gate.** In `vitest related` runs of the web
  package (the quick check), TC-U-937 (`chains-page.test.tsx`, a 200 ms p95 of regrouping in jsdom) measured 204 ms
  and 200.4 ms, and TC-U-600 (`filter-toolbar.test.tsx`) read the `Search: ptt` badge with `getByText` right after
  the address changed, before the badge rendered; 2 of 6 runs failed by hand, 1 of 3 timed quick-check runs. Neither
  failed in the 9 gate runs. TC-U-600's fix is a wait on the right signal (`findByText`); TC-U-937 is a wall-clock
  threshold, which this slice may not loosen. Not fixed here: a code commit after the timed series would have needed
  a new series.
- **Fixed during T-010** (each its own commit, proven before the series): TC-E-1116 read a random harness id holding
  "850" in tab storage (`958f0e9`, the id is letters only now); TC-E-902 read the view before its search applied
  (`9f29189`, waits for `q=t` and the view; 16/16 at 6 workers).
- **Environment**: gate-6 stalled when the machine slept with the lid closed (pmset log); `scripts/gate-timing.mjs`
  now holds a `caffeinate` assertion and leaves runs marked `interrupted` out of the series.

### Pinned findings

None added by T-010. The suite's existing pins are unchanged, and the four owner-decided verdict changes
(TC-E-1009 to pass; HF-8, F-VC-4, F-VC-5) are accepted by the speed report through
[intended-verdict-changes.json](intended-verdict-changes.json).
