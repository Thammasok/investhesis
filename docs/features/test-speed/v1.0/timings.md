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

## Chosen default

**None yet: T-007 is blocked.** No worker count meets NFR-002's 420 s. The machine is CPU bound from 6 workers
on: the summed test time grows from about 2000 s (4 workers) to 2600 s (6) and 3100 to 3500 s (8), so 8 workers
gain only about 50 s over 6 and fail more often. During a run `chrome-headless-shell` takes 450 to 600 % CPU,
Node (Vite dev server, API, Playwright) 100 to 140 %. The default stays at 4 until the owner decides.

What T-007 already cut (same checks): the four Thai and graph loops are split, the screen-state walkers no longer
open and settle `/stocks` before each state, the test session is stored by an init script instead of a guest
page load, the serial project runs beside the parallel one, and TC-E-126 runs in `final`. At 4 workers that took
the suite from 786 s (start of T-007) to a 612 s median.

## Parallel-only failures still open

Seen once or twice in the nine runs above, not fixed yet (they need a look at their wait):

- TC-E-1110 (`vcg-rename`, 6 and 8 workers): no "Saved AI and Semis" toast after the keyboard-only rename;
  the keys are pressed right after the dialog appears, likely before focus reaches the name box.
- TC-E-123 (`sl-lists`, 4 workers): no "Removed from Watching" toast after Enter on the focused button.
- TC-E-1104 (`vcg-draw`, 8 workers): the graph region did not show after Lanes then Graph.
- TC-E-720 (`tl-a11y`, 8 workers): the thesis skeleton was gone before it was counted.
