---
feature: ai-providers v1.0
date: 2026-12-14
head: 98581f0
status: proposed
---

# Retrospective: AI Providers v1.0

The first retrospective, written after the fact from the commits, the dev plan and the test report
(the tasks had no `friction:` lines yet). Template: `docs/overview/retrospective-template.md`.

## Facts

| Item | Value | Evidence |
|---|---|---|
| Tasks / planned effort / elapsed | 7 / about 6 days / about 26 h from plan to T-007 in review | `c7bba65` (12-12 21:09) to `bf72e09` (12-13 22:48) |
| Blocked tasks | none | dev-plan.md |
| Owner rejections | none; T-001..T-006 approved one by one the same day | `df12f51`, `ec94229` |
| Fix commits inside the feature | 4: two right after T-001 (web catalogue strings, dot-only model ids R-1), two lint/typing fixes in T-007 | `37e772b`, `3bbc436`, `43c1482`, `e1e29aa` |
| Work outside the plan | entry budget raised to 136,500 B (owner decision), account-menu key walks of two other features changed, static URL scans widened for the key-page links | `ffd0ea4`, `572224a` |
| Feature gate | not green yet: the whole-suite E2E run (34 min) failed TC-E-124 and TC-E-2726 (outside this slice), so `final` was skipped; TC-A-314 timed out (99 s alone, 120 s limit) | test-report.md "Gate risks" |
| Flaky tests fixed after T-007 went to review | TC-E-2933 (2 of 24 runs on 4 workers), TC-A-1350 (outlier check under load), notes search timing | `2441210`, `7ce1e1a`, `305f9a2` |
| Findings pinned | F-AI-1..4 | test-report.md |
| Not automated / not verified | TC-E-2931 shows NOT AUTOMATED (it lives in `final`, the report ran without it); the Anthropic header is not checked against the real API | test-report.md |
| Test ids | TC-A-2912..2919 have no case (numbering gap between plan and test cases) | test-report.md |
| Performance | TC-E-2940 passes (first card within 1 s) but no figure was recorded | performance-baseline.md "Gaps" |

## What worked

- **The risk list paid off.** Risk R-1 in the plan (model ids that collapse a URL path) was caught by
  the T-006 cases and fixed in T-001 within minutes (`3bbc436`).
- **The fake provider** (answers from the key's last word) made every E2E path deterministic with no
  real network: 98 E2E tests passed on the first full slice run.
- **Clear scope:** ADR-006 ruled out an eval task because nothing sends a prompt; no time went into a
  speculative LLM client.
- Coverage 99.4 % (`ai-connections`) and 100 % (`integrations/ai`) against an 85 % bar.

## Feedback between roles

| From -> to | Feedback | Evidence |
|---|---|---|
| tester -> planner | T-006 had to pin four behaviours the design never decided (R-2 save with no active row, R-3 DELETE without the secret, R-4 throwing adapter, R-5 unknown last word). They are product decisions; they belong in `design.md` before the cases are written, not "pinned as built" after. | test-report.md "Decisions pinned as built", `38c88e2` |
| tester -> planner | The plan numbered API cases 2900..2911 and the test cases started at 2920, leaving a gap that the report has to explain. | test-report.md |
| developer -> planner | The plan did not list the shared surfaces the feature touches: the entry chunk (a new route and a catalogue), the account menu (other features' keyboard walks), the static URL scans. Each surfaced as a failing test of another feature and an unplanned change. | `ffd0ea4`, `572224a` |
| developer -> designer | The UX spec gave the visual order of Cancel and Save but not the DOM order, so Tab reaches Save first (F-AI-4). | test-report.md F-AI-4 |
| gate -> developer | Two commits only fixed lint and typing of the commit before; `git.md` says every commit lints and typechecks. | `43c1482`, `e1e29aa` |
| gate -> tester | T-007 went to review with the whole suite red (two unrelated E2E failures, `final` skipped); the report says "the full gate is run by the orchestrator, not by T-007" while the task's acceptance criteria say "full gate green on HEAD". Nobody owned the feature gate. | test-report.md, `bf72e09` |
| gate -> tester | A new keyboard spec failed 2 of 24 runs on 4 workers; it was found the next morning, after review. Two other wall-clock checks broke under the load of the same run. | `2441210`, `7ce1e1a`, `305f9a2` |

## Proposed actions

| Id | Action | Target file | Evidence | Owner decision |
|---|---|---|---|---|
| AI-R1 | In Phase 2, add a **Shared surfaces** row to the `## Capacity` section: entry chunk (new routes, catalogues), the account menu and sidebar, static scans (URLs, literals, import fences), other features' E2E walks; each touched surface becomes a line in a task's description. | `.claude/skills/solution-planner/SKILL.md` | `ffd0ea4`, `572224a` | pending |
| AI-R2 | Make the feature gate owned: the automate-tests task (T-00N of the planner template) is not moved to `review` until the full gate is green on HEAD, unrelated failures included; its report records the gate run. | `.claude/skills/solution-planner/SKILL.md` (T-003 automate template), `.claude/rules/test-gate.md` | test-report.md, `bf72e09` | pending |
| AI-R3 | When designing cases needs a behaviour the design does not state, raise it as an `R-x` question to the owner and record the answer in `design.md` before automating; "pinned as built" only for behaviour the owner has seen. | `.claude/skills/software-tester-design/SKILL.md` | R-2..R-5, TC-U-2942 | pending |
| AI-R4 | Before review, run each new E2E spec with `--repeat-each=5` on 4 workers, and put every wall-clock assertion in the quiet passes (`*.timing.test.ts`, `TIMING_FILES`, `FINAL_SPECS`) from the start. | `.claude/skills/software-tester-automation/SKILL.md` | `2441210`, `7ce1e1a`, `305f9a2` | pending |
| AI-R5 | Add a pre-commit check (`pnpm lint` and `pnpm typecheck` on staged packages) so a commit never needs a lint-only follow-up. Needs a tool choice (a Claude Code hook in `.claude/settings.json`, or a git hook package). | `.claude/settings.json` or `package.json` | `43c1482`, `e1e29aa` | pending |

Smaller notes, no action proposed: the report script lists `final` ids as NOT AUTOMATED when run
without `final` (TC-E-2931); TC-A-314 takes 99 s alone, close to its 120 s limit.

## For the owner

1. Nobody owned the feature gate: T-007 reached review with the whole suite red and three flaky
   tests were found afterwards (AI-R2, AI-R4).
2. Decisions wanted: AI-R1..R5, and the tool for AI-R5.
3. Carried forward: F-AI-1..4 open; the Anthropic auth header is unverified until `pnpm test:ai-live`
   runs with a real key; the feature gate of ai-providers v1.0 still has to be run green.
