---
feature: portfolio-cash v1.0
date: 2026-12-16
head: 198c392
status: decided
---

# Retrospective: Portfolio Cash v1.0

## Facts

| Item | Value | Evidence |
|---|---|---|
| Tasks / planned effort / elapsed | 8 / 6 days / about 19 h from the first task commit to the gate | dev-plan.md, 5c51de7 .. 198c392 |
| Blocked tasks | none | dev-plan.md |
| Owner rejections | none; T-001..T-007 approved 2026-12-16 | dev-plan.md |
| Fix commits inside the feature | 7: id-range move, backup alias in e2e, OpenAPI path pin, opening-deposit overflow, TC-E-1334 twice, build of a test helper | 5c51de7, 6bff3d4, 87f7662, 7fd245e, 24e3d45, a8e02d9, 198c392 |
| Work outside the plan | older tests that assert the `Backup` alias, 8 API tests that made Main by trade, E2E seeds that move or delete portfolios, 3 tabs always shown (ADR-010) | 5166ad4, 3e720ad, ddbbdef |
| Feature gate runs until green | 2: the first ran on a half-stopped stack (1,141 API failures, ECONNREFUSED); the second was green | gate logs 2026-12-16 |
| Flaky tests found / fixed | TC-E-1334 (fixed twice); TC-U-1543, TC-C-1545, TC-C-2146 failed once under shared load, passed alone | 24e3d45, a8e02d9, dev-plan T-003, T-005 |
| Findings pinned / not automated / not verified | F-CASH-4 pinned; 8 not automated (R-1, R-3, R-4, R-5, R-10); none unverified | test-report.md |
| Performance | cash POST p95 20 ms and first page p95 102 ms at 1,000 + 1,000 added | performance-baseline.md |

Last actions: AI-R2 held (T-008 reached review with the full gate green on 198c392). AI-R5 held (the one build fix, 198c392,
is not a lint or typing repair). The other lines under "To verify" are not shown either way by this feature.

## What worked

- The balance rule lives once in `packages/domain` (`cashLedger`, `firstNegativeCash`) and the API and the web both call it, so the live preview and the server answer agreed (TC-U-3250, TC-U-3253).
- `fundFor` kept every older test's id and assertion while the rule turned on (T-004 acceptance: nothing loosened).
- Test design ran in parallel and found ten undecided behaviours before code, so they became owner questions instead of pinned guesses (7024944).

## Feedback between roles

| From -> to | Feedback | Evidence |
|---|---|---|
| tester -> planner | Requirements left ten behaviours undecided (limit scope, largest amount, blank note, time zone) | test-cases.md R-1..R-10 |
| developer -> planner / designer | Plan and design held wrong or missing numbers: a miscalculated expected value, a check that let a rate-only deposit through, a budget of 136,000 B against a 136,500 B constant, trade rows with no shares or price | T-004, T-002, T-005 friction lines |
| developer -> planner | "Changed behaviour" missed tests and seeds: the OpenAPI path pin, the e2e `Backup` alias, page-move seeds, ADR-010 tab tests | 87f7662, 6bff3d4, ddbbdef |
| tester -> developer | A test helper under `src/` broke `pnpm build` after the task gates passed | 198c392 |
| gate -> everyone | A half-stopped Supabase stack looked like 1,141 test failures; the gate script kept going after a failed step | gate log 2026-12-16, T-005 friction |

## Proposed actions

| Id | Action | Target file | Evidence | Verify by | Owner decision |
|---|---|---|---|---|---|
| CASH-R1 | Plans list every test and seed a changed rule or alias touches, from a search of `apps/`, `packages/`, `e2e/`, `scripts/` | `.claude/skills/solution-planner/` | 87f7662, 6bff3d4, ddbbdef | no friction line about an unlisted test or seed | accepted (owner 2026-12-16) |
| CASH-R2 | `db-start.mjs` recovers from a leftover container; gate scripts stop at the first failed step | `scripts/db-start.mjs`, `.claude/rules/test-gate.md` | gate log 2026-12-16 | no gate run lost to a half-stopped stack | accepted (owner 2026-12-16) |
| CASH-R3 | One id scheme per slice, with a map from task contract ids to TC-A/C/E | `.claude/skills/solution-planner/`, `.claude/skills/software-tester-design/` | T-005 friction | no friction line about two id schemes | accepted (owner 2026-12-16) |
| CASH-R4 | Requirements checklist for limits, ceilings, blank text and time zone | `.claude/skills/requirements-engineering/` | R-1..R-10 | fewer than 3 cases blocked by owner questions | accepted (owner 2026-12-16) |
| CASH-R5 | `test:quick` on a clean `main` falls back to the last commit | `scripts/test-quick.mjs` | T-008 friction | no friction line about test:quick selecting nothing | accepted (owner 2026-12-16) |

## For the owner (also quoted in the gate report)

1. The plan's "Changed behaviour" list missed tests that a shared rule touches; most unplanned work came from there (CASH-R1).
2. Decision wanted: answers to R-1..R-10; 8 cases stay unautomated until then, and the 5,000-entry limit scope (R-1) is not settled.
3. Risk carried forward: the E2E run takes 31.5 min, over the 30 min target (owner decision 2026-12-15).
