---
version: 1.0
status: approved
date: 2026-11-27
requires: requirements.md
---

# System Design: Faster Test Suite

The gate goes under 14 minutes (median; first target 10, relaxed to 13 and then 14 by the owner on 2026-12-03) by changing only the E2E layer:

1. Run the E2E files on several Playwright workers instead of one.
2. Fence off the few tests that share state.
3. Turn the long "loop over every screen state" tests into one test per state, so the work spreads
   evenly across workers.

A small `pnpm test:quick` command covers day-to-day development. Product code, Vitest configs,
`test:supabase` and `supabase/config.toml` stay unchanged ([FR-003](requirements.md#fr-003)).

## Time budget

Measured on 2026-11-27 (warm caches, stack already running):

| Gate step | Now | Target |
|---|---|---|
| `pnpm db:start && pnpm db:reset` | about 11 s | same |
| `pnpm test:supabase` | 107 s | same (out of scope) |
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | about 4 s (warm), up to about 60 s cold | same |
| `pnpm test` | about 21 s | same |
| `pnpm test:e2e` | 1,296 s | **median under 700 s** ([NFR-002](requirements.md#nfr-002); first 420 s, then 650 s; owner decision 2026-12-03 after T-010 measured 665 s) |
| **Total** | about 25 min (2026-11-27; the T-001 baseline gate on 2026-12-02 took about 44 min) | **median under 14 min, no run over 15** ([NFR-001](requirements.md#nfr-001); owner decision 2026-12-03 after T-010 measured 829 s median; first 10 min) |

E2E work today is 1,278 s of test time on one worker. On 4 workers that is about 320 s. Add
about 100 s of extra seeding, since each worker seeds its own data, and about 40 s of server
start-up and warm-up. That gives an estimated 6–7 minutes. With 6 workers the estimate is about
5 minutes. The worker count is chosen by measurement in the dev plan, not fixed here.

Owner decision, 2026-12-03: the targets were relaxed after T-007 measured `pnpm test:e2e` medians of 612 s on 4 workers, 549 s on 6 and about 550 s on 8 (CPU-bound from 6 workers on; [timings.md](timings.md)). The estimate above did not hold: the browsers saturate the CPU, so the summed test time grows with the worker count (about 2,000 s on 4 workers, 2,600 s on 6, 3,100 to 3,500 s on 8).

## Architecture Overview

```mermaid
flowchart TD
  GS[globalSetup: wait for stack and servers, warm up Vite] --> P
  GS --> S
  P["project 'parallel'<br/>workers: E2E_WORKERS, default 4<br/>fullyParallel"] --> F
  S["project 'serial'<br/>workers: 1<br/>mock-mode user tests"] --> F
  F["project 'final'<br/>workers: 1, runs after both<br/>timing test + whole-log scan"]
```

All three projects share the one pair of servers per mode that `webServer` starts today. The
`parallel` and `serial` projects run at the same time; `serial` only limits its own tests to one
worker. `final` starts after both finish.

## Components

| Component | Responsibility |
|---|---|
| `e2e/playwright.config.ts` | Three projects, `parallel`, `serial` and `final` (see [ADR-001](#key-decisions)). `workers` = `E2E_WORKERS` (default chosen in the dev plan, 4 to start). `fullyParallel: true` on `parallel`. Tests tagged `@serial` go to `serial`, which runs alongside `parallel`; the timing specs `zz-api-logs`, `vc-perf`, `vcg-perf`, `i18n-perf` and `sl-perf` go to `final` (T-002, T-007). `retries: 0` stays. |
| Tag `@serial` | Marks a test that uses the one fixed mock-mode user: `auth-mock-mode`, `TC-E-129` in `sl-resilience`, `TC-E-422` in `hc-holdings` and `TC-E-1022` in `i18n-switch` (confirmed by the audit, [FR-006](requirements.md#fr-006)). |
| `e2e/lib/state-tests.ts` (new) | `stateTests({ id, title, states, seed, enter, check, variants, fails, userOf })` generates one test per state, and per variant such as light/dark, titled `TC-E-415: <title> — <state> (<variant>)`. It provides the seeded context as a **worker-scoped fixture** (seeded once per worker), and a fresh **test-scoped** seed for states marked `fresh: true` ([ADR-003](#key-decisions)). `fails(state, variant)` pins a finding on exactly the generated tests it concerns; each test carries a `seed-user` annotation (T-003, T-004). |
| State lists in `e2e/lib/states.ts` | Gain an optional `fresh: true` flag on states that write data. The audit found four: `import-step3-summary`, `settings-dialog-with-rate`, `undo-toast-visible` and `rename-dialog-gone-alert` (see [Coupling audit](#coupling-audit-fr-006)). |
| The state-looping specs | `sl-a11y`, `sl-responsive`, `hc-a11y`, `hc-responsive`, `tl-a11y`, `tl-responsive`, `vc-a11y`, `vc-responsive`, `sfe-a11y`, `sfe-responsive`, plus the contrast loops in them such as `TC-E-919`. Rewritten to call `stateTests`. The checks in `check(page, state)` are moved over unchanged ([FR-004](requirements.md#fr-004)). |
| `scripts/*-report.mjs` | Already take the worst result of every test carrying an id (`results` map, `rank`), so a split TC fails if any state fails ([FR-005](requirements.md#fr-005)). Only the "tests" column grows. Checked, not rewritten. |
| `scripts/test-quick.mjs` (new) + `pnpm test:quick` | Lists the changed files itself (`<ref>...HEAD`, staged, unstaged, untracked) and runs `vitest related --run` with them in each package concerned (all three for `packages/domain`). Builds the E2E spec list itself, mapped specs from `e2e/quick-map.json` plus changed specs plus specs that import a changed e2e file, and passes it as file filters to `playwright test --project=parallel --project=serial`, which skips `final`. It does not use `--only-changed`: Playwright intersects it with file filters (T-006, [ADR-004](#key-decisions)). |
| `e2e/quick-map.json` (new) | Path-prefix → spec-glob pairs, for example `apps/web/src/features/chains/` → `vc-*`. |
| `CLAUDE.md`, `.claude/rules/test-gate.md` | Describe the two tiers, `E2E_WORKERS`, the three projects and the `@serial` tag ([FR-008](requirements.md#fr-008)). |

## Coupling audit (FR-006)

Confirmed by [T-001](dev-plan.md#t-001--baseline-snapshot-and-coupling-audit) on 2026-12-02 (baseline gate on
`44fbffd`: E2E 400 tests, 2,453 s on one worker; verdicts in [baseline-verdicts.json](baseline-verdicts.json)).

| Shared thing | Who uses it | Safe in parallel? | Design |
|---|---|---|---|
| Sign-in rate limit | Every test (`signedIn` from node, plus `openSignedIn`) | **Yes.** 45 sign-ins in 2.5 s all succeeded on 2026-11-27, and the 4-worker run of 2026-12-02 had no sign-in failure | No change |
| A fresh `@example.test` user per test | `sl`, `hc`, `tl`, `vc`, `vcg`, `sfe`, `i18n` specs | Yes | No change |
| The one fixed mock-mode user (`MOCK_USER_ID`) | `auth-mock-mode`, `TC-E-129` in `sl-resilience`, `TC-E-422` in `hc-holdings`, **`TC-E-1022` in `i18n-switch`** (found by the audit: it saves the mock user's language as `th`, so a mock-mode test running beside it would render in Thai), and `globalSetup`'s warm-up (read-only, before any test) | No | `@serial` → `serial` project (the four tests below) |
| `dev-server.log`, sentinel scans | `hc-privacy`, `sfe-privacy`, `vc-privacy`, `tl-resilience`, `sl-import`, plus `i18n-privacy` and `vcg-network` (found by the audit) | Yes. Each waits for its own request id, then looks for its own unique sentinel. Other workers' lines cannot contain that sentinel unless the product leaks it, which is the defect the test exists to catch. All passed on 4 workers. | No change |
| `dev-server.log`, whole-log scan | `zz-api-logs` | Only after all other tests | `final` project |
| CPU, for wall-clock thresholds | `vc-perf` `TC-E-923` (median under 200 ms) | No: on 4 workers the scope median rose from 122 ms to 163 ms (max 215 ms), close to the limit ([NFR-005](requirements.md#nfr-005)) | `final` project |
| CPU, other wall-clock checks | `TC-E-419` (`hc-concentration`, p95 < 200 ms), `TC-E-1016` (`i18n-perf`, p95 ≤ 200 ms), `TC-E-1117` (`vcg-perf`, medians < 300 ms) | Passed on 4 workers with room (TC-E-1016 p95 78 ms against 68 ms alone; TC-E-1117 medians at most 113 ms) | No change; [T-007](dev-plan.md#t-007--tune-workers-and-make-the-parallel-suite-stable) watches them over its five runs and moves any that flakes to `final` |
| Request-count checks | `TC-E-406`, `TC-E-419`, `TC-E-507` | Yes: they count requests, not time | No change |
| Data written by a screen state | see the state table below | No, if the seed is shared per worker | `fresh: true` |
| Ports 5173/3000, 5273/3100 | All | Yes: one server pair per mode, shared by all workers | No change |
| `.output/*.json` side files (`hc-contrast`, `sfe-contrast`, `regroup-timings`, `audit-states`) | one spec each | Yes: each file is written by one describe block's `afterAll` | No change |

**Screen states that write.** `E2E_AUDIT=1 pnpm test:e2e audit-states` entered all 90 states of `STATES`,
`HC_STATES`, `TL_STATES`, `VC_STATES`, `VCG_STATES` and `SFE_STATES` and compared every seeded user's
`GET /exports/backup.json` before and after (`backupDiff`, `e2e/lib/backup-diff.ts`), and also recorded every 2xx
write the page or node sent. Four states write; the other 86 are confirmed fresh-free (no write, no backup change;
the 409 states `stock-new-409-alert` and `list-create-dialog-409` send a write that is refused, and
`import-step2-all-statuses` only posts `/imports/preview`, which stores nothing).

| List | State | What it writes | Net change | Design |
|---|---|---|---|---|
| `STATES` | `import-step3-summary` | `POST /imports`: a new list (`Axe <time>`) and the new stock `NEWA` | Yes: one stock, one list | `fresh: true` |
| `HC_STATES` | `settings-dialog-with-rate` | `PATCH /settings` from node: `usdThbRate` `36.25` | Yes: `settings.usdThbRate`, `settings.usdThbRateUpdatedAt` | `fresh: true` |
| `TL_STATES` | `undo-toast-visible` | `POST` a thesis entry from node, then the page `DELETE`s it | None, but a later state would see the entry if the state stops half way | `fresh: true` |
| `VC_STATES` | `rename-dialog-gone-alert` | `DELETE /chains/<id>` then `POST /chains/restore` from node | None, but the chain is gone if the state stops half way | `fresh: true` |

**Tests that need `@serial`** (all use the fixed mock-mode user): `auth-mock-mode.spec.ts` (`TC-E-028`), `TC-E-129` in `sl-resilience`, `TC-E-422` in `hc-holdings`, `TC-E-1022` in `i18n-switch`. None of them
failed in the 4-worker run, but only by timing: `TC-E-1022` switches the shared user to Thai while it runs.

**Failures only in parallel.** One run of the whole suite with `--workers=4` and `fullyParallel: true` (not
committed) on 2026-12-02: 398 passed, 2 failed, 6 skipped (the audit spec), 699 s. Both reproduce with
`--repeat-each` on 4 workers and never on 1.

| Test | Symptom | Cause | Planned fix ([T-007](dev-plan.md#t-007--tune-workers-and-make-the-parallel-suite-stable)) |
|---|---|---|---|
| `TC-E-1009 [F-I18N-5]` in `i18n-a11y` (`test.fail`, `en` and `th`) | "Expected to fail, but passed" in 9 of 16 repeats on 4 workers, 0 of 16 on 1 | axe runs right after the account menu becomes visible, while its open animation is still running. The contrast violation (4.36:1 and 4.46:1 on the avatar initials) is measured on the half-faded menu; once `getAnimations()` on the menu have finished, the menu has **no** violation (8 of 8 runs on 1 worker, both languages). On one worker axe always lands mid-animation, under load it sometimes lands after it. | Wait for the menu's animations to finish before axe (the right signal, not a timeout). The `test.fail` then fails, because F-I18N-5 is a measuring artefact rather than a product defect: report it to the owner, who decides whether to retire F-I18N-5 (the test-gate rule forbids removing the pin without that). |
| `TC-E-926` in `vc-chains` | After Back and Forward the page is `/stocks`, not the chains view (5 of 12 repeats on 4 workers) | The test's only entry before `/chains` is `openSignedIn`'s `/auth/forgot-password`. Back returns to that guest page, whose `redirectIfSignedIn` loader sends a signed-in visitor to `/stocks` and drops the Forward entry. On one worker Forward runs before the redirect lands; under load the redirect wins. Waiting for `/stocks` after Back makes it fail 12 of 12. | Reach `/chains` in the app (sign in on `/stocks`, then the Value chains nav link) so Back stays inside the app. Tried on 4 workers: the address check then passed 12 of 12, and a second race showed (3 of 12): the titles are read once after `settled` and can still show the old name `AI & Semis`, so the read becomes `expect.poll(() => chainTitles(page))`. If the old name persists after the poll, it is a product finding (stale data after Back during the post-rename re-read, as F-6) and is pinned, not fixed, in this slice. |

## Interfaces

There is no API or schema change. The developer-facing interface:

- **Full gate:** unchanged commands. `pnpm test:e2e` now runs on `E2E_WORKERS` workers (default
  from the dev plan). `E2E_WORKERS=1 pnpm test:e2e` gives today's behaviour, for debugging.
- **One file or test:** unchanged (`pnpm test:e2e sl-import`, `-g "TC-E-109"`). The `-g` option
  now also matches a single state: `-g "TC-E-415.*concentration-expanded"`.
- **Quick check:** `pnpm test:quick [ref]`, where `ref` defaults to `main`. It prints:
  - which Vitest packages ran
  - which spec files were chosen and why
  - when a changed path has no entry in `quick-map.json`, a line `shared code changed: run the
    full gate before review`

  It ends with Vitest's and Playwright's exit status.

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|---|---|---|---|
| ADR-001: How to run the shared-state tests | (a) whole suite serial (today); (b) `test.describe.configure({ mode: 'serial' })` in each file; (c) separate Playwright projects with `TestProject.workers` and `dependencies` | **(c)** | (b) only orders tests inside one file; other files still run beside them on the same mock user. Project-level `workers: 1` (Playwright ≥ 1.52, here 1.65.1) fences them off across files. `final` uses `dependencies: ['parallel', 'serial']`. |
| ADR-002: Parallelism unit | (a) parallel files only; (b) `fullyParallel` (parallel tests) | **(b)** on `parallel` | The five a11y files take 670 s and would each sit on one worker under (a), so E2E could not go below about 200 s for `sl-a11y` alone, and the spread would be uneven. Per-test spreading is needed once the loops are split. |
| ADR-003: Seeded data for split state tests | (a) seed per test; (b) seed once per worker (worker fixture); (c) (b) plus a fresh seed for states that write | **(c)** | (a) adds about 1–2 s × about 300 tests. (b) alone lets a writing state change what a later state sees. (c) keeps the cost low and the states independent. The audit proves independence by running every non-fresh state and comparing the user's `GET /exports/backup.json` before and after. |
| ADR-004: Choosing E2E specs for the quick check | (a) `--only-changed` alone; (b) a path → spec map; (c) run everything | **(b), with the changed specs and helpers found by the command itself** (amended in T-006: Playwright intersects `--only-changed` with file filters, so combining them dropped the mapped specs) | Specs do not import app code, so `--only-changed` misses a change in `apps/web/src` or `apps/api/src`. It does catch changed specs and `e2e/lib`. A short map in the repo is explicit and reviewable. Unmapped shared code (layout, `lib/`, domain) is reported, not guessed. |
| ADR-005: Default worker count | 2, 4, 6, 8 | **Measured in the dev plan, starting at 4** | The same machine runs Docker Supabase and two Vite + API pairs, and CPU starvation is the main flake risk ([NFR-003](requirements.md#nfr-003)). The plan picks the smallest count that meets [NFR-002](requirements.md#nfr-002) with 5 green runs in a row. **Owner decision, 2026-12-03: the default stays 4**, to leave CPU for other work on the machine; 6 was faster (549 s median against 612 s) but is CPU-bound and failed more often. |
| ADR-006: Auth rate limit | Raise it for tests; mint sessions via the Admin API; leave it | **Leave it** | Not hit (probe 2026-11-27). [OQ-1](requirements.md#oq-1) closed. |

## Risks

- **`final` is skipped when `parallel` or `serial` has a failure** (Playwright skips dependants of
  a failed project). The run is red anyway, but `zz-api-logs` and `TC-E-923` then show as
  skipped. The report scripts already print `SKIPPED` for that, so it is visible, not hidden.
  Using `teardown` instead was considered; it is meant for cleanup and its run-on-failure
  behaviour would need proof, so it is not used.
- **Load-sensitive waits.** Some `expect` timeouts (10 s) may be too short under 4–6 workers. A
  test that fails only in parallel is fixed at its cause, for example by waiting for the right
  signal. Raising timeouts or adding retries is not the fix ([NFR-003](requirements.md#nfr-003)).
- **One Vite dev server per mode, serving several browsers.** The first-visit dependency
  re-optimisation is already absorbed by `globalSetup`'s warm-up. If a new route is added later
  and not warmed, a parallel run could reload a page mid-test. The warm-up list stays the guard.
- **The test count in reports changes** (307 → about 550). [NFR-004](requirements.md#nfr-004)
  compares TC ids and verdicts, not counts.

## Dependencies

- **`@playwright/test` 1.65.1** (installed): `TestProject.workers` (since 1.52), `dependencies`,
  `--only-changed`, tags (`{ tag: '@serial' }`) and worker-scoped fixtures.
- **Vitest 5** (installed): `vitest related --run <files>`.
- No new packages.
