---
version: 1.4
status: active
date: 2026-12-11
requires: dev-plan.md
---

# Test Report: Portfolio Weights Layout

Full Investhesis gate on the tree of the T-002 commit (`059f9c3` plus the changes committed as `1c25ef0` and `0d384be`,
2026-12-11 10:18-10:43): all green.

| Step | Result |
|---|---|
| `pnpm db:start && pnpm db:reset` | ok |
| `pnpm test:supabase` | 137 / 137 |
| `pnpm lint`, `pnpm typecheck` | ok |
| `pnpm test` | domain 331, api 1,042 + 185 quiet timing, web 1,881 + 2 expected failures, e2e-lib 13 |
| `pnpm build` | ok |
| `pnpm test:e2e` | 1,553 passed, 139 skipped by project dependencies, 0 failed (21.4 min) |

Expected failures (`test.fail` / `it.fails`): the older pinned findings of other slices only (F-CE-1, F-DT-2, F-I18N-1,
F-I18N-3, F-I18N-4, F-VC-3); none from this slice.

## Cases

All 9 ids of the plan are automated and pass (`pnpm test:report:unit` and `pnpm test:e2e` first, then `pnpm test:report:pwl`):

| TC | tests | result | files |
|---|---|---|---|
| TC-E-2500 | 4 | pass | e2e/pwl-layout.spec.ts |
| TC-E-2501 | 2 | pass | e2e/pwl-layout.spec.ts |
| TC-E-2502 | 1 | pass | e2e/pwl-layout.spec.ts |
| TC-E-2503 | 1 | pass | e2e/pwl-layout.spec.ts |
| TC-E-2504 | 8 | pass | e2e/pwl-layout.spec.ts |
| TC-U-2500 | 1 | pass | src/features/portfolios/portfolio-weights-layout.test.tsx |
| TC-U-2501 | 1 | pass | src/features/portfolios/portfolio-weights-layout.test.tsx |
| TC-U-2502 | 1 | pass | src/features/portfolios/portfolio-weights-layout.test.tsx |
| TC-U-2503 | 1 | pass | src/features/portfolios/portfolio-weights-layout.test.tsx |

## Notes

- **R-1 changed during T-002 (owner decision 2026-12-11).** The first rule put the ring beside the list from 640 px of
  screen. TC-E-2500 measured the list at 192 px at 768 px with the sidebar open: names cut after a few letters and every
  weight wrapped onto a second line. The row is now a container query on the card content (`@container`, `@xl:flex-row`,
  36rem): side by side at 768 px with the sidebar closed and from 1024 px with it open, stacked at 360 px and at 768 px
  with it open. Weights carry `whitespace-nowrap`.
- **Rounded ring (owner request 2026-12-11, `059f9c3`).** Not a plan task: the ring's slices have a 6 px corner radius
  (Recharts shrinks it on thin slices). TC-U-2239 of v1.2 pins it.
- The gate runs that led here found five flaky tests of other slices, each fixed in its own commit: `1b9f2e2` and `1c73438`
  (TC-E-923 scope budget raised to 300 ms by the owner, recorded in the TC-A-1209 guard), `3ee0584` (TC-E-1776 waits for
  the star save), `6f310d3` (TC-E-2481 waits for the post-delete focus), `d1abc69` (`pickScope` waits for the Radix list to
  open and close; TC-E-902) and `4f53e73` (TC-C-1125 waits for the canvas fit). One run broke on a half-built Vite
  dependency cache when the owner's dev server stopped mid-run (`apps/web/node_modules/.vite`, shared by every Vite server
  of `apps/web`); removing the temp folder fixed it.
