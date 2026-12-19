---
feature: ai-providers v1.1
date: 2026-12-19
head: 97d3ac6
status: proposed
---

# Retrospective: AI Providers v1.1 (zero-setup dev secret)

## Facts

| Item | Value | Evidence |
|---|---|---|
| Tasks / planned effort / elapsed | 4 / 1.5 days / T-001..T-003 on 2026-12-14 (21:24), T-004 left open until the gate on 2026-12-19 | dev-plan.md, 4093577 .. 97d3ac6 |
| Blocked tasks | none | dev-plan.md |
| Owner rejections | none yet | dev-plan.md |
| Fix commits inside the feature | 0 product fixes; 3 test fixes found at the gate: privacy sentinel match, scope pick retry, retry without explicit timeouts | 7dbb87f, 1208ae1, 97d3ac6 |
| Work outside the plan | none in the product; the two fixed specs belong to hc-privacy and value chains | 7dbb87f, 1208ae1 |
| Feature gate runs until green | 5: (1) TC-E-414 failed, (2) lost to a sleeping laptop on battery (5.3 h, 108 timeouts), (3) TC-E-902 and TC-E-701 failed, (4) TC-A-1209 rejected my first fix, (5) green | test-report.md, "Gate risks" |
| Flaky tests found / fixed | TC-E-414 (fixed), TC-E-902 (fixed), TC-E-701 (cause found from the trace: a `dispatchEvent` on the empty-state button that vanished hung 56 s; fixed in `e2e/lib/tl.ts`, no full-gate run since) | 7dbb87f, 97d3ac6 |
| Findings pinned / not automated / not verified | none pinned; 20 of 20 ids automated; 2 hand checks not automated | test-report.md |
| Performance | generator start-up median 38.9 ms (budget 100 ms); E2E run 34.8 min with `final`, over the 30 min target | performance-baseline.md |

Last actions, answered from this feature's evidence:

- **AI-R6** (test:quick repeats specs to find races early): **came back.** TC-E-414, TC-E-902 and TC-E-701 were first seen at the feature gate. They are older specs that no task of this feature changed, so `test:quick` (which selects the `ai-*` specs only) could not have found them.
- **AI-R7** (warn on battery): **came back.** Run 2 started on battery and was lost to sleep, and no battery warning is in its log (`gate2.log`). Run 6 was also started on battery and its log does print the warning (in the `pnpm test` step), but nobody read it before the E2E step. Portfolio-overview lost a run the same way. The warning exists; it is not stopping a run.

## What worked

- Pure planner plus a thin I/O shell: 20 of 20 cases pass with no browser, and the generator costs 38.9 ms (`scripts/lib/dev-secret.ts`, TC-U-3000..3007, TC-A-3010..3017).
- The guard `TC-A-1209` stopped a timeout that the first scope-pick fix had added (`97d3ac6`).
- Reading the failing log line (`responseTime: 36.48291700001573`) showed TC-E-414 was a coincidence, not a leak.

## Feedback between roles

| From -> to | Feedback | Evidence |
|---|---|---|
| tester -> developer | Privacy scans that search a shared log for a decimal sentinel must match whole numbers, since request timings are decimals | 7dbb87f |
| developer -> developer | A helper that checks `isVisible` and then acts on that same locator can block with no timeout if the element is replaced in between; use one `or` locator for alternatives | `e2e/lib/tl.ts` |
| gate -> everyone | A failed spec's `e2e/.output/results/<spec>` folder is wiped by the next Playwright run; copy it before reproducing, or the trace of an unexplained flake (TC-E-701) is lost | TC-E-701 |
| gate -> everyone | Retries in E2E helpers must use the default timeouts, since TC-A-1209 forbids a larger number | 97d3ac6 |

## Proposed actions

| Id | Action | Target file | Evidence | Verify by | Owner decision |
|---|---|---|---|---|---|
| ADS-R1 | Add to the automation skill: a test that searches a log or body for a decimal sentinel matches it as a whole number (not preceded or followed by a digit or a dot) | software-tester-automation | TC-E-414, 7dbb87f | no test fails because a sentinel matched a timing or id | done (`a732c67`, owner 2026-12-19) |
| ADS-R2 | Say in `test-gate.md`: when a gate failure is not understood, copy `e2e/.output/results/<spec>` somewhere before any other Playwright run | test-gate.md | TC-E-701 has no trace left | the next unexplained flake has a trace to read | done (`1f06c68`, owner 2026-12-19) |
| ADS-R3 | Make the battery warning stop a gate run, not only print: a run on battery asks for the charger before the E2E step (the warning printed in run 6 and was not read; run 2's log had none, so also check why) | `scripts/lib/power.ts`, `e2e/global-setup.ts` | AI-R7 came back, `gate2.log` | a gate run started on battery prints the warning in the first 20 lines of its log | pending |

## For the owner (also quoted in the gate report)

1. Four of the five gate runs were lost to things this feature did not change (a coincidence in an older privacy test, a sleeping laptop, two older flaky specs and my own first fix).
2. Decision wanted: the E2E run took 34.8 min with `final` (29.0 min without), over the 30 min target; fewer walker tests or 6 workers is the owner's choice (`performance-baseline.md`, "The test suite itself").
3. Risk carried forward: the TC-E-701 fix has no full-gate run yet (run 6 was lost to battery power, and its 7 failures all pass alone); the next gate is its first.
