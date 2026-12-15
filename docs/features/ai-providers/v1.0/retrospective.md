---
feature: ai-providers v1.0
date: 2026-12-14
head: 0cc10b2
status: decided
---

# Retrospective: AI Providers v1.0

The first retrospective, written after the fact from the commits, the dev plan and the test report
(the tasks had no `friction:` lines yet). Template: `.claude/knowledges/retrospective.md`.

## Facts

| Item | Value | Evidence |
|---|---|---|
| Tasks / planned effort / elapsed | 7 / about 6 days / about 26 h from plan to T-007 in review | `c7bba65` (12-12 21:09) to `bf72e09` (12-13 22:48) |
| Blocked tasks | none | dev-plan.md |
| Owner rejections | none; T-001..T-006 approved one by one the same day | `df12f51`, `ec94229` |
| Fix commits inside the feature | 4: two right after T-001 (web catalogue strings, dot-only model ids R-1), two lint/typing fixes in T-007 | `37e772b`, `3bbc436`, `43c1482`, `e1e29aa` |
| Work outside the plan | entry budget raised to 136,500 B (owner decision), account-menu key walks of two other features changed, static URL scans widened for the key-page links | `ffd0ea4`, `572224a` |
| Feature gate | green on `0cc10b2` (2026-12-14 16:25) after 14 full runs that day; each red run had one or a few failures, almost all outside this slice | gate logs, commits `2441210`..`0cc10b2` |
| Found by the gate runs | 2 product bugs (notes row focus after a late re-read `bb40e69`; paste Try again swallowed `d71fa62`) and 1 product bug from a stalled perf spec (chains skipped the re-read after a save while the browser said offline, `3adf484`); 9 test races (act before the screen caught up) fixed in their own commits | `bb40e69`, `d71fa62`, `3adf484`, `851753a`..`13fc7b9` |
| Environment | the Mac slept with the lid closed on battery (13:01-13:05, one run lost); other apps slowed every wall-clock figure for minutes at a time | `pmset -g log`, gate logs |
| Perf gate changed | quiet-CPU guard, four budgets raised (owner 2026-12-14), then up to three measuring rounds per spec (owner 2026-12-14) | `8b22be0`, `5f306fa`, `0cc10b2` |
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
| gate -> tester | Nine older tests across features acted before the screen caught up (a menu still closing, a re-read not in, an address write still waiting); each showed in only one run of fourteen, so a single green run never proved them. | `851753a`, `5073ccb`, `3814e89`, `92b5b47`, `9a45f19`, `d266799`, `13fc7b9` |
| gate -> owner | A full run takes 45-55 min; with one rare failure per run, reaching green cost most of a day. | gate logs |

## Proposed actions

| Id | Action | Target file | Evidence | Owner decision |
|---|---|---|---|---|
| AI-R1 | In Phase 2, add a **Shared surfaces** row to the `## Capacity` section: entry chunk (new routes, catalogues), the account menu and sidebar, static scans (URLs, literals, import fences), other features' E2E walks; each touched surface becomes a line in a task's description. | `.claude/skills/solution-planner/SKILL.md` | `ffd0ea4`, `572224a` | done (`0e771e1`, owner accepted 2026-12-15) |
| AI-R2 | Make the feature gate owned: the automate-tests task (T-00N of the planner template) is not moved to `review` until the full gate is green on HEAD, unrelated failures included; its report records the gate run. | `.claude/skills/solution-planner/SKILL.md` (T-003 automate template), `.claude/rules/test-gate.md` | test-report.md, `bf72e09` | done (`93f580d`, owner accepted 2026-12-15) |
| AI-R3 | When designing cases needs a behaviour the design does not state, raise it as an `R-x` question to the owner and record the answer in `design.md` before automating; "pinned as built" only for behaviour the owner has seen. | `.claude/skills/software-tester-design/SKILL.md` | R-2..R-5, TC-U-2942 | done (`d9eb0c2`, owner accepted 2026-12-15) |
| AI-R4 | Before review, run each new E2E spec with `--repeat-each=5` on 4 workers, and put every wall-clock assertion in the quiet passes (`*.timing.test.ts`, `TIMING_FILES`, `FINAL_SPECS`) from the start. | `.claude/skills/software-tester-automation/SKILL.md` | `2441210`, `7ce1e1a`, `305f9a2` | done (`b041209`, owner accepted 2026-12-15) |
| AI-R6 | Add a "race finder" step to `pnpm test:quick`: repeat the E2E specs it selects with `--repeat-each=3` on 4 workers, and repeat the changed web test files 3 times, so a race shows before the full gate. | `scripts/test-quick.mjs`, `.claude/rules/test-gate.md` | the nine test races above | done (`6500d4b`, TEST_QUICK_REPEAT=1 turns it off, owner 2026-12-14) |
| AI-R7 | Make the gate script refuse to start on battery or with the lid able to sleep (check `pmset -g batt` and warn), since a sleep mid-run loses 30-50 min. | gate script, `.claude/rules/test-gate.md` | `pmset -g log` 13:01 | done (`51c28f7`; warns on battery and in Low Power Mode and keeps the machine awake, does not refuse; owner accepted 2026-12-15) |
| AI-R5 | Add a pre-commit check (`pnpm lint` and `pnpm typecheck` on staged packages) so a commit never needs a lint-only follow-up. Needs a tool choice (a Claude Code hook in `.claude/settings.json`, or a git hook package). | `.claude/settings.json` or `package.json` | `43c1482`, `e1e29aa` | done (`71af839`, plain git hook, owner 2026-12-14) |

Smaller notes, no action proposed: the report script lists `final` ids as NOT AUTOMATED when run
without `final` (TC-E-2931); TC-A-314 takes 99 s alone, close to its 120 s limit.

## For the owner

1. Nobody owned the feature gate: T-007 reached review with the whole suite red, and reaching green
   took 14 full runs, which found 3 real product bugs and 9 test races (AI-R2, AI-R4, AI-R6).
2. Decisions wanted: AI-R1..R7, and the tool for AI-R5. Open: the Financials tab race (a switch
   clicked within a split second of picking the tab can be lost: fix it, or pin it as F-FIN-16).
3. Carried forward: F-AI-1..4 open; the Anthropic auth header is unverified until `pnpm test:ai-live`
   runs with a real key; the feature gate of ai-providers v1.0 still has to be run green.
