---
version: 1.0
status: blocked
date: 2026-12-10
feature: ceo-style
task: T-007
---

# Test report: CEO Style v1.0 (T-007)

Cases are in [test-cases.md](test-cases.md). Per-id table: `pnpm test:report:unit`, then a full
`pnpm test:e2e`, then `pnpm test:report:ce` (`scripts/ceo-style-report.mjs`).

## Gate (run on HEAD 8300da0 plus the commit that follows it; the tree also held the owner's uncommitted portfolios v1.4 edits)

| Step | Result |
|---|---|
| `pnpm db:start && pnpm db:reset` | pass |
| `pnpm test:supabase` | 137 of 137 |
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | pass |
| `pnpm test` | domain 331, api 1,042 (+13 quiet timing pass), web 1,881 (+2 expected failures), scripts 137, e2e-lib 185: all pass |
| `pnpm test:e2e` | 1,515 passed, 7 failed, 139 skipped (6 are `audit-states`; the rest is the `final` project, skipped because `parallel` had failures) |

The E2E run used `E2E_WEB_PORT=5174 E2E_API_PORT=3001` because the owner's dev servers hold :5173 and :3000.

Of the 7 E2E failures, 6 were caused by this slice and are fixed (`e2e/lib/hc.ts` `pickOption` matched the
option "Style" as a substring, which now also matches "CEO style"; re-run: pass). One is open:

- **TC-E-718** (`tl-entries`, thesis log NFR-002: 200 entries on screen within 1 s of arriving) measures
  1,005 to 1,056 ms on every run (about ten runs), budget 1,000 ms. It is not caused by the CEO card:
  with `CeoPanel` removed from the stock page it measures 1,020 ms and 1,027 ms. Suspects not yet isolated: the
  owner's theme and font commit 8c28c3e, or machine load (Edge and a VM were running). No full green gate yet, so
  T-007 cannot go to review.

## Findings

- **F-CE-1** (open, pinned with `test.fail` in `e2e/ce-responsive.spec.ts`, TC-E-2482): at 360 px, with a 100-character
  CEO name, the Edit and Delete buttons wrap to a second line (about 88 px below the year) because the entry
  header is `flex-wrap`; test-cases.md says they stay on the first line. They stay inside the row and are 28 px.
- Fixed in tests: backup v9 and 27-column CSV expectations in `sfe-export`, `vcm-forms`, `vc-chains`, `tl-entries`,
  `pc-portfolios`, `sr-entries`; `ce-perf.spec.ts` added to `FINAL_SPECS` and to the two tests that list them.

## Deviations from test-cases.md (pinned by the tests)

- `STOCK_FILTERS` has 21 entries and `ceoStyle` sits after `volatility`, before `indexMembership`, not last.
- A filter value in the wrong case is accepted case-insensitively. Group by lists CEO style after Market, before
  Index membership. A year entered without a CEO name is caught on screen before sending.
- TC-E-2478 proves the no-rows state through the UI; the migration on populated data is TC-A-2454.
- TC-E-2481 skips measured contrast (owner decision 2026-12-07) and runs axe on the `wcag2a/aa/21` tags only
  (best-practice landmark rules fire on the shared layout).

## Not yet done

- The per-id table (`pnpm test:report:ce`) needs a complete `pnpm test:e2e` run, which needs TC-E-718 fixed first.
- `ce-perf` (TC-E-2487) passes alone: filter p95 65 ms, Group by p95 146 ms including two clicks (budget 200 ms).
