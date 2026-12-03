# Test speed v1.0: E2E timings (T-007)

Measured on 2026-12-03 on the owner's machine (Apple silicon, 10 cores, Node 26.14.0, local Supabase in
Docker, other desktop apps open), commit `a9a1437`, `pnpm test:e2e` from the repo root with `E2E_WORKERS` set,
`retries: 0`. Wall time is the whole command (Supabase check, web servers, global setup, the three projects).
The runs were interleaved (4, 6, 8, then again) so slow periods of the machine fall on every count.

## Runs

| Run | Workers | Wall time | Passed | Failed | Skipped | Notes |
|---|---|---|---|---|---|---|
| m4r1 | 4 | 640 s | 833 | 0 | 6 | green |
| m6r1 | 6 | 571 s | 833 | 0 | 6 | green |
| m8r1 | 8 | 470 s | 826 | 2 | 11 | TC-E-1104, TC-E-1110 failed; `final` skipped (about 55 s not run) |
| m4r2 | 4 | 612 s | 833 | 0 | 6 | green |
| m6r2 | 6 | 503 s | 827 | 1 | 11 | TC-E-1110 failed; `final` skipped |
| m8r2 | 8 | 494 s | 827 | 1 | 11 | TC-E-1110 failed; `final` skipped |
| m4r3 | 4 | 591 s | 827 | 1 | 11 | TC-E-123 failed; `final` skipped |
| m6r3 | 6 | 549 s | 833 | 0 | 6 | green |
| m8r3 | 8 | 531 s | 827 | 1 | 11 | TC-E-720 failed; `final` skipped |

"Passed" counts expected failures (`test.fail`) as passed, as Playwright does. The 6 skipped tests are the
hand-run audit (`E2E_AUDIT`); a failed run also skips the 5 tests of `final`.

| Workers | Median wall time | Sum of `parallel` test time | Target (NFR-002) |
|---|---|---|---|
| 4 | 612 s | 1987 to 2095 s | under 420 s: not met |
| 6 | 549 s | 2525 to 2627 s | not met |
| 8 | 494 s (every run failed, so `final` never ran; with it about 550 s) | 3113 to 3538 s | not met |

## Chosen default: 4 workers (owner decision, 2026-12-03)

No worker count met the first NFR-002 target of 420 s. The owner relaxed NFR-002 to a median under 650 s and
NFR-001 to a gate median under 13 minutes with no run over 14, and kept the default at 4 workers to leave CPU for
other work on the machine. 6 workers were faster (549 s median) but are CPU-bound: the summed test time grows from
about 2,000 s (4 workers) to 2,600 s (6) and 3,100 to 3,500 s (8), so 8 gains little over 6 and failed more often.
During a run `chrome-headless-shell` takes 450 to 600 % CPU and Node (Vite dev server, API, Playwright) 100 to
140 %. Running E2E on a production build is carried as a follow-up in `docs/todo.md`.

What T-007 cut (same checks): the four Thai and graph loops are split, the screen-state walkers no longer open and
settle `/stocks` before each state, the test session is stored by an init script instead of a guest page load, the
serial project runs beside the parallel one, and TC-E-126 runs in `final`. At 4 workers that took the suite from
786 s (start of T-007) to the 612 s median above.

## Five runs in a row at the default (NFR-003)

2026-12-03, commit `afa100f`, `E2E_WORKERS` unset (4), `retries: 0`, back to back, no change between runs. The
local database was not reset before the series (the gate resets it); it held about 14,700 users and 132,000
stocks left by the day's earlier runs.

| Run | Wall time | Passed | Failed | Flaky | Skipped |
|---|---|---|---|---|---|
| s4-1 | 627 s | 834 | 0 | 0 | 6 |
| s4-2 | 653 s | 834 | 0 | 0 | 6 |
| s4-3 | 632 s | 834 | 0 | 0 | 6 |
| s4-4 | 659 s | 834 | 0 | 0 | 6 |
| s4-5 | 671 s | 834 | 0 | 0 | 6 |

All five are green with no retry and no flaky test; the only non-plain outcomes are the pinned findings
(`TC-E-407 [HF-8]`, `TC-E-926 [F-VC-4]`, `TC-E-1110 [F-VC-5]` and the earlier pins). The median of the first
three runs (TC-E-1202's measure) is **632 s**, under 650 s. The median of all five is **653 s**, 3 s over; the
times rose run after run (627 s to 671 s).

Longest tests over the five runs (no test in `parallel` or `serial` over 60 s, TC-E-1213):

| Longest | Test |
|---|---|
| 52 s | TC-E-1008 (`i18n-data`) |
| 46 s | TC-E-1107 (`vcg-interact`) |
| 27 s | TC-E-1005 (`i18n-data`) |
| 26 s | TC-E-923 (`vc-perf`, final) |
| 23 s | TC-E-1015 [F-I18N-4] (`i18n-privacy`) |
| 18 s | TC-E-1010 (`i18n-a11y`) |
| 18 s | TC-E-1108 (`vcg-interact`) |
| 16 s | TC-E-914 (`vc-chains`) |
| 14 s | TC-E-1110 [F-VC-5] (`vcg-rename`) |
| 14 s | TC-E-1117 (`vcg-perf`, final) |

## Parallel-only failures found by the measurement runs, and their fixes

- TC-E-1110 (`vcg-rename`, 6 and 8 workers): the chain menu's content unmounts after its close animation, focuses its
  trigger, and the dialog's focus trap returns focus to the name box with `select()`, so the next key replaced what
  was typed ("mis", "I and Semis"). The case types once the menu content has left the page and waits for Lanes to
  be pressed before Graph. The product race is finding **F-VC-5**, pinned (`b6d53e0`).
- TC-E-1104 (`vcg-draw`, 8 workers): the Graph click came before the Lanes click had re-rendered the switch, and a
  click on the pressed button is ignored by design. The case waits for Lanes to be pressed (`0021c24`).
- TC-E-123 (`sl-lists`, 4 workers): the Add to list picker returns focus to its trigger when its content unmounts;
  focus had already moved to Remove from Watching, was pulled back, and Enter reopened the picker. The case waits for
  the picker content to leave the page (`42c89db`).
- TC-E-720 (`tl-a11y`, 8 workers): the `section-loading` state waited for any `aria-busy` element, and the page
  skeleton is one; the state now waits for the busy block inside the Thesis card (`afa100f`).

Each fix passed `--repeat-each` 16 to 24 times at 6 workers (TC-E-720 also 24 times at 8).

## Full-gate runs (T-010)

`scripts/gate-timing.mjs` on 2026-12-03 (dates in UTC; +07 is 7 hours later). The series that counts is the three gate runs and two E2E-only runs at `1e4e575`, judged against the targets of the owner decision 2026-12-03 (gate median under 840 s, no run over 900 s, E2E median under 700 s); the series at `9f29189` (median 829 s, E2E 665 s) missed the targets of that time and led to that decision. The earlier runs are kept for the record (why each was left out: [test-report.md](test-report.md#timed-series-nfr-001-nfr-002-nfr-003)).

<!-- gate-timing:start (written by scripts/gate-timing.mjs from e2e/.output/speed/gate-runs.json) -->
Seconds per step, wall time from the child process (✗ = the step failed and the run stopped there).

| Run | Date | Commit | Workers | db:start+reset | test:supabase | lint | typecheck | test | build | test:e2e | Total | Result |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| gate-1 | 2026-12-03 08:11 | `1fd5c09` | default (4) | 18 | 111 | 0 | 2 | 44 | 2 | 702 | 878 | green |
| gate-2 | 2026-12-03 08:26 | `1fd5c09` | default (4) | 11 | 111 | 0 | 2 | 43 | 2 | 696 | 863 | green |
| gate-3 | 2026-12-03 08:40 | `1fd5c09` | default (4) | 10 | 110 | 0 | 2 | 42 | 1 | 649 ✗ | 815 | red at test:e2e |
| gate-4 | 2026-12-03 08:56 | `958f0e9` | default (4) | 16 | 111 | 0 | 2 | 43 | 2 | 658 | 830 | green |
| gate-5 | 2026-12-03 09:10 | `958f0e9` | default (4) | 9 | 110 | 0 | 2 | 41 | 2 | 670 | 834 | green |
| gate-6 | 2026-12-03 09:23 | `958f0e9` | default (4) | 9 | 111 | 0 | 1 | 197 ✗ | – | – | 319 | interrupted: the machine slept (lid closed, pmset log: Clamshell Sleep 16:26:27, maintenance sleep 16:26:45-16:29:14 +07) during the test step, which then timed out |
| gate-7 | 2026-12-03 10:56 | `e1a7e64` | default (4) | 31 | 111 | 0 | 1 | 39 | 2 | 606 ✗ | 790 | red at test:e2e |
| gate-8 | 2026-12-03 11:09 | `e1a7e64` | default (4) | 9 | – | – | – | – | – | – | 9 | interrupted: stopped by hand in test:supabase: gate-7 failed TC-E-902 (a test race), so the series at this commit was abandoned |
| gate-9 | 2026-12-03 11:11 | `9f29189` | default (4) | 16 | 110 | 0 | 2 | 39 | 2 | 659 | 827 | green |
| gate-10 | 2026-12-03 11:25 | `9f29189` | default (4) | 10 | 110 | 0 | 1 | 41 | 2 | 665 | 829 | green |
| gate-11 | 2026-12-03 11:39 | `9f29189` | default (4) | 10 | 110 | 0 | 2 | 42 | 2 | 709 | 874 | green |
| e2e-1 | 2026-12-03 11:53 | `9f29189` | default (4) | – | – | – | – | – | – | 709 | 709 | green |
| e2e-2 | 2026-12-03 12:05 | `9f29189` | default (4) | – | – | – | – | – | – | 650 | 650 | green |
| gate-12 | 2026-12-03 14:04 | `1e4e575` | default (4) | 18 | 111 | 0 | 1 | 50 | 2 | 648 | 830 | green |
| gate-13 | 2026-12-03 14:18 | `1e4e575` | default (4) | 9 | 111 | 0 | 1 | 50 | 1 | 641 | 813 | green |
| gate-14 | 2026-12-03 14:31 | `1e4e575` | default (4) | 9 | 110 | 0 | 1 | 48 | 1 | 640 | 811 | green |
| e2e-3 | 2026-12-03 14:45 | `1e4e575` | default (4) | – | – | – | – | – | – | 644 | 644 | green |
| e2e-4 | 2026-12-03 14:56 | `1e4e575` | default (4) | – | – | – | – | – | – | 638 | 638 | green |

At `1e4e575`: green full-gate runs: 3; median total 813 s (target under 840 s), max 830 s (target at most 900 s). Median `test:e2e` over green runs: 641 s (target under 700 s).
<!-- gate-timing:end -->
