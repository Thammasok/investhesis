# Perf budgets on a busy machine (2026-12-14)

## What happened

The feature gate of AI Providers v1.0 failed three runs in a row on the wall-clock specs of the `final` project
(TC-E-2487, 2125, 2673, 1016, 2874, 126, 923, 1333) and once on TC-E-718 in `parallel`. The AI code is in none of them.

## Analysis

The same specs on commit `572224a` (whose gate passed at 19:00 the same day) failed the same way in the evening, so
the code did not get slower. Every figure was about twice its quiet value, on unrelated screens:

| Spec | Quiet (19:00 gate, and after the fix) | Busy (evening) | Old budget |
|---|---|---|---|
| TC-E-126 stocks table render | 133-139 ms | 257-279 ms | 200 ms |
| TC-E-1016 language switch p95 | 129-140 ms | 233-255 ms | 200 ms |
| TC-E-2125 sort p95 | 147-152 ms | 238-321 ms | 200 ms |
| TC-E-2487 CEO filter p95 | 73-131 ms | 241-283 ms | 200 ms |
| TC-E-2673 Expand all p95 | 168 ms | 252-285 ms | 200 ms |
| TC-E-2874 notes list after reload | 626-779 ms | 1,235-1,409 ms | 1,000 ms |
| TC-E-1333 chain move p95 | 2.06-2.47 s | 3.73-4.06 s | 2.5 s |
| TC-E-718 200 thesis entries | 1.05-1.23 s | 1.58 s (4 workers) | 1.5 s |

The Mac has 4 performance and 6 efficiency cores. While other processes held the performance cores (an editor helper
near 100 %, Spotlight's `mds` near 50 %, `suggestd` near 100 %), Chromium's renderer ran on an efficiency core: a
uniform 2x. Battery power was ruled out (quiet figures on battery). Load average was a poor guide; the share of
busy cores just before measuring is a better one.

## Changes (owner decision 2026-12-14: "set new limits and analyse")

1. Quiet guard: every final timing spec waits in a `beforeAll` until at most 30 % of all cores are busy (20 % until 2026-12-15) for two 3 s
   samples (up to 90 s), then measures; if the machine never gets quiet it logs the busiest processes
   (`e2e/lib/quiet.ts`, test `e2e/lib/quiet.test.ts`).
2. TC-E-718 moved from `tl-entries.spec.ts` (`parallel`, beside three other workers) to `tl-perf.spec.ts` (`final`).
3. Budgets raised only where the quiet figure was above about 75 % of the budget:
   TC-E-1333 move 2.5 s -> 3 s, TC-E-2874 list 1 s -> 1.2 s, TC-E-2673 Expand all 200 -> 250 ms,
   TC-E-718 1.5 s -> 1.8 s. Every other budget is unchanged (quiet figures are 50-75 % of them).

## Redesign worth doing (not done here)

- F-NT-4: `/notes` mounts every note; windowing the list would bring TC-E-2874 back under 1 s with room, and fix the
  pinned pick and search cases.
- F-VCM-2: a chain move waits for the re-read and redraws all 200 chain cards; moving the card in place (optimistic
  order) and redrawing only the two cards that swapped would bring TC-E-1333 back under 2.5 s.

Both are product work with their own plan; when done, put the two budgets back.
