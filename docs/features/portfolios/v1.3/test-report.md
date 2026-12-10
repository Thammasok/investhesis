---
version: 1.3
status: active
date: 2026-12-10
requires: dev-plan.md
---

# Test Report: Portfolio Detail Tabs

Full Investhesis gate on the tree of the T-002 commit (2026-12-10): all green.

| Step | Result |
|---|---|
| `pnpm db:start && pnpm db:reset` | ok |
| `pnpm test:supabase` | 132 / 132 |
| `pnpm lint`, `pnpm typecheck` | ok |
| `pnpm test` | domain 322, api 979, web 1,805 + 2 expected failures, e2e-lib 185 |
| `pnpm build` | ok |
| `pnpm test:e2e` | 1,463 passed, 137 skipped by project dependencies, 0 failed (19.5 min) |

Expected failures (`test.fail` / `it.fails`): the older pinned findings of other slices only; none from this slice.

## Cases

All 14 ids of the plan are automated and pass (`pnpm test:report:pt`):

| TC | tests | result | files |
|---|---|---|---|
| TC-E-2300 | 2 | pass | e2e/pt-tabs.spec.ts |
| TC-E-2301 | 1 | pass | e2e/pt-tabs.spec.ts |
| TC-E-2302 | 1 | pass | e2e/pt-keyboard.spec.ts |
| TC-E-2303 | 24 | pass | e2e/pt-a11y.spec.ts |
| TC-E-2304 | 3 | pass | e2e/pt-responsive.spec.ts |
| TC-E-2305 | 1 | pass | e2e/pt-thai.spec.ts |
| TC-E-2306 | 1 | pass | e2e/pt-tabs.spec.ts |
| TC-U-2300 | 1 | pass | src/features/portfolios/portfolio-tabs.test.tsx |
| TC-U-2301 | 2 | pass | src/features/portfolios/portfolio-tabs.test.tsx |
| TC-U-2302 | 1 | pass | src/features/portfolios/portfolio-tabs.test.tsx |
| TC-U-2303 | 1 | pass | src/features/portfolios/portfolio-tabs.test.tsx |
| TC-U-2304 | 1 | pass | src/features/portfolios/portfolio-tabs.test.tsx |
| TC-U-2305 | 1 | pass | src/features/portfolios/portfolio-tabs-load.test.tsx |
| TC-U-2306 | 1 | pass | src/features/portfolios/portfolio-tabs.test.tsx |

## Notes

- Retired with the Trades card (2026-12-10, see v1.2 `test-report.md`): the trade-card cases of v1.2. The v1.2 ring cases
  now open `?tab=weights`; TC-E-2202 and TC-E-2200 (second) switch tabs.
- Three wall-clock specs of other slices (`vc-perf` TC-E-923, `vcm-perf` TC-E-1332 and TC-E-1333) failed once in a run that took
  33 minutes on a loaded machine and passed alone and in the next full run. Their margins are thin (TC-E-923 max 204 ms against
  200 ms); a busy machine fails them.
- The Thai tab texts (หุ้น, สัดส่วน, มุมมองพอร์ต) and the bad-tab note were written by Claude and need a native review.
