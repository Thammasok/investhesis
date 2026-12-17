---
feature: portfolio-overview v1.0
date: 2026-12-17
head: 5cd32c2
status: proposed
---

# Retrospective: Portfolio Overview v1.0

## Facts

| Item | Value | Evidence |
|---|---|---|
| Tasks / planned effort / elapsed | 5 / 3.5 days / about 13 h from the first task commit to the gate (05:29 to 18:13 on 2026-12-17) | dev-plan.md, 764c9cd .. 5cd32c2 |
| Blocked tasks | none (T-005 stopped once on a product bug and the fix was in the task's remit) | dev-plan.md |
| Owner rejections | none yet | dev-plan.md |
| Fix commits inside the feature | 2 product fixes: blank dialog after the first portfolio is created (T-002 layout), ticker and portfolio links under 24 px (T-003) | 9d8d5f7, 32b1629 |
| Work outside the plan | older tests changed by T-002 and T-003: TC-U-1970, TC-U-1971, TC-C-1900, TC-E-1900, TC-U-3114, E2E TC-E-2022; `revalidateUnlessQueryOnly` on the index route; ring loading moved to `components/ring/ring-view.tsx` | f6ad8dc, ab04e11, T-002 and T-003 friction |
| Feature gate runs until green | 2: the first E2E run was lost when the laptop ran out of battery and slept (one test read 6.6 h); the second, on AC power, was green | test-report.md |
| Flaky tests found / fixed | `positionsOf` timing (domain, older), TC-C-3161, TC-C-3142, the `ov-perf` sort and page timing; all failed only under the coverage run or whole-suite load | 6be7990, e2d580b, bb7cc3f |
| Findings pinned / not automated / not verified | none pinned; 99 of 99 ids automated; 9 deviations from test-cases.md recorded | test-report.md |
| Performance | overview shown after its last read p95 157 ms (budget 200); sort 59 ms, page 43 ms, open row 13 ms (budget 100); `overviewOf` p95 1.0 ms; entry chunk 136,122 B of 136,500 B (378 B left) | performance-baseline.md, TC-E-3194, TC-C-3170 |

Last actions, answered from this feature's evidence:

- AI-R2 worked: T-005 reached review with the full gate green on `693bf97`.
- AI-R1 came back: T-002 and T-003 changed other slices' tests, and the plan quoted an entry budget (136,000 B) that was already exceeded (T-002 friction).
- CASH-R1 came back: the same two friction lines (T-002 "existing tests ... the plan did not list them", T-003 "adding a stock-name column broke two tests of other slices").
- CASH-R4 came back: nine cases wait on owner questions R-1..R-9 (test-cases.md).
- CASH-R3 worked: no friction line about two id schemes.
- CASH-R5 worked: no friction line about `test:quick` selecting nothing.
- PROC-R2, PROC-R3, PROC-R4 worked: no task ran a baseline suite, no review stop came after a single task, and every task report named its E2E specs.

## What worked

- The pure model came first (T-001): its exact figures and the `foldSlices` extraction were stable through T-002 and T-003, and `overviewOf` has a measured p95 of 1.0 ms (TC-C-3172).
- A hand-checked dataset (OV-A) in the plan gave the same numbers to the model, the page and the E2E specs, so the cards, split tables and holdings agreed (TC-U-3101, TC-U-3120).
- `test:quick` with `--repeat-each=3` caught two real regressions inside tasks (`pf-a11y`, `TC-E-1900` in T-002; TC-E-2022 in T-003) before the feature gate.
- Reusing shadcn parts (`Card`, `Table`, `Alert`, `Collapsible`, `DataTable`) left no hand-written UI beyond one commented focus wrapper (`split-card.tsx`).

## Feedback between roles

| From -> to | Feedback | Evidence |
|---|---|---|
| tester -> planner | Nine behaviours were undecided (order of By portfolio, rate text, no-rate USD-only portfolio, zero total, sort across currencies, expanded rows after a sort, failed reads, the rate link, the legend tab stop); the build decided each | test-cases.md R-1..R-9, T-002 and T-003 friction |
| developer -> planner / designer | The plan named an entry budget of 136,000 B against a repo budget of 136,500 B; it asked for a sort click in T-002 that T-003 builds; it left the revalidation rule off the index route | T-002 friction, 3 lines |
| developer -> planner | The plan listed no test for the page's old states (empty, first create) or for the tests a new block on `/portfolios` breaks | 9d8d5f7, T-002 and T-005 friction |
| tester -> tester | Cases asked for things the app and the API do not do (`aria-sort` absent, a 100-character name when the API takes 60, `1–50 of 50` on one page) | T-005 friction, test-report.md |
| tester -> developer | axe `target-size` on stacked links failed only at T-005 because T-003's task gate ran no axe | 32b1629, T-005 friction |
| gate -> everyone | Three checks passed alone and failed under load; each cost a restart of about 40 min | 6be7990, e2d580b, bb7cc3f |

## Proposed actions

| Id | Action | Target file | Evidence | Verify by | Owner decision |
|---|---|---|---|---|---|
| OV-R1 | Test design checks each expected value against the catalogues, the API schema and the shared components before it freezes the cases, and lists the states of an existing page that a new block must keep (empty, first create) | `.claude/skills/software-tester-design/` | T-005 friction (TC-C-3159, TC-C-3163, TC-E-3187), 9d8d5f7 | no case in the next test report is changed because the app or schema cannot do it | accepted (owner 2026-12-17) |
| OV-R2 | A task that adds a screen, table or card runs the a11y walker for its states in its own task gate, through a `quick-map.json` entry that selects the `*-a11y` spec | `.claude/skills/react-vite-developer/`, `.claude/rules/test-gate.md` | 32b1629, T-005 friction | no axe failure first found in the automate-tests task | accepted (owner 2026-12-17) |
| OV-R3 | The design's shared-surfaces row for a page change names the existing tests of that page (header text, headings, table counts, allowlists), from a search of `apps/web/src`, `e2e/` for the page's route | `.claude/skills/solution-planner/` | T-002 and T-003 friction, TC-U-1970, TC-U-1971, TC-C-1900, TC-E-1900, TC-U-3114, TC-E-2022 | no `friction:` line about a test of another slice the plan did not list (CASH-R1 came back for the same cause) | accepted (owner 2026-12-17) |
| OV-R4 | Tests that press a control right after the address changes wait for the rendered state first; dataset helpers run once against the real API before the specs that use them are written | `.claude/skills/software-tester-automation/` | 6be7990, e2d580b, bb7cc3f, T-005 friction | no test race first seen at the feature gate (AI-R6) | accepted (owner 2026-12-17) |

## For the owner (also quoted in the gate report)

1. Most unplanned work came from a new block on an existing page: two product regressions (9d8d5f7, 32b1629) and six tests of other slices (OV-R2, OV-R3).
2. Decision wanted: answers to R-1..R-9. The build chose a reading for each (test-report.md, Deviations); say which to keep. Most visible: "Set the rate" is a plain link to `/concentration`, not a `?settings=rate` address that opens the rate dialog (R-8).
3. Risk carried forward: the entry chunk has 378 B of its 136,500 B budget left, so the next feature that touches the entry needs a budget decision; the E2E run took 35.0 min, over the 30 min target (owner decision 2026-12-15).
