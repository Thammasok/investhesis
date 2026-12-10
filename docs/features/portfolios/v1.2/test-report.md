---
version: 1.2
status: active
date: 2026-12-10
requires: test-cases.md
---

# Test Report: Portfolio Weights Ring and Trade List

Full Investhesis gate on HEAD `abe09ee` (clean tree, 2026-12-10): all green.

| Step | Result |
|---|---|
| `pnpm db:start && pnpm db:reset` | pass |
| `pnpm test:supabase` | 132 passed (12 files) |
| `pnpm lint`, `pnpm typecheck` | pass |
| `pnpm test` | domain 322, API 979, web 1,814 passed + 2 expected failures, e2e-lib 185 |
| `pnpm build` | pass |
| `pnpm test:e2e` | 1,446 passed, 137 skipped (project dependencies), 0 failed (19.5 min) |

Per-case table from `pnpm test:report:pw` (`scripts/portfolio-weights-report.mjs`): all 68 ids are
automated and pass. The two expected failures are older pinned findings, not this slice's.

Not measured in this run: the coverage thresholds of the plan (85 % for `modules/transactions`, 70 % for
`features/`); `test:coverage` was not run.

## Change 2026-12-10: the Trades card was removed

The owner removed the Trades card from `/portfolios/:id`. These cases are **retired** with it (their automation was deleted):
`TC-U-2210..2213` (the stock column's sort), `TC-U-2240..2248` (the card, its streaming, its failure and timing),
`TC-C-2205`, `TC-C-2206`, `TC-E-2203`, `TC-E-2204` and `TC-E-2212`. The page now shows the Weights card alone: a portfolio with
nothing held (sold out or empty) shows only the empty card (`TC-U-2252`, `TC-C-1906`, `TC-E-2205` follow that). The API endpoint
`GET /portfolios/{id}/transactions` and its cases (`TC-A-2200..2203`) stay; `TC-E-2213` also asserts the page no longer reads it.
Everything above that mentions the Trades card is the history of this slice.

## Findings of T-008

- **F-PW-1 (fixed)** the stock page's `#transactions` landing focused the skeleton's heading and lost
  focus when the streamed log remounted the section. Found by `TC-E-2204`; fixed in `transactions-section.tsx`
  (the landing waits for the loaded state). jsdom cannot reproduce it (`TC-U-2214`, streamed file, passes
  either way); the browser spec is the guard.
- **F-PW-2 (known behaviour, not changed)** `setSearchParams` changes the address before React renders it, so a
  write made within milliseconds of another can start from the older address (`use-filter-state.ts`). The
  specs `TC-E-2203` and `TC-C-2205` wait for the rendered `aria-sort` between writes.
- **F-PW-3 (fixed in T-006)** Recharts' `Pie` is a tab stop by default (`rootTabIndex`); axe caught it.
- On `/portfolios/:id` the first data table, Columns button and pagination bar are the Trades card's;
  the older data-table and portfolio specs name the holdings by caption.
- The Trades count text has no thousands separator ("1000 trades"), as the shared count format does elsewhere.
- Thai strings were written by the developer and need a native review.

## Results per case

| TC | tests | result | files |
|---|---|---|---|
| TC-A-2200 | 1 | pass | src/modules/transactions/transactions.portfolio-list.cases.test.ts |
| TC-A-2201 | 1 | pass | src/modules/transactions/transactions.portfolio-list.cases.test.ts |
| TC-A-2202 | 1 | pass | src/modules/transactions/transactions.portfolio-list.cases.test.ts |
| TC-A-2203 | 1 | pass | src/modules/transactions/transactions.portfolio-list.timing.test.ts |
| TC-C-2200 | 1 | pass | src/features/portfolios/portfolio-weights-cases.test.tsx |
| TC-C-2201 | 5 | pass | src/features/portfolios/portfolio-weights-cases.test.tsx |
| TC-C-2202 | 2 | pass | src/features/portfolios/portfolio-weights-cases.test.tsx |
| TC-C-2203 | 5 | pass | src/features/portfolios/portfolio-weights-cases.test.tsx |
| TC-C-2204 | 1 | pass | src/features/portfolios/portfolio-weights-cases.test.tsx |
| TC-C-2205 | 1 | pass | src/features/portfolios/portfolio-weights-cases.test.tsx |
| TC-C-2206 | 1 | pass | src/features/portfolios/portfolio-weights-cases.test.tsx |
| TC-C-2207 | 2 | pass | src/features/portfolios/portfolio-weights-cases.test.tsx |
| TC-C-2208 | 2 | pass | src/features/portfolios/portfolio-weights-cases.test.tsx |
| TC-C-2209 | 1 | pass | src/features/portfolios/components/ring/ring-build.test.ts |
| TC-E-2200 | 2 | pass | e2e/pw-ring.spec.ts |
| TC-E-2201 | 1 | pass | e2e/pw-ring.spec.ts |
| TC-E-2202 | 1 | pass | e2e/pw-ring.spec.ts |
| TC-E-2203 | 2 | pass | e2e/pw-trades.spec.ts |
| TC-E-2204 | 2 | pass | src/features/transactions/transactions-landing-streamed.test.tsx, e2e/pw-trades.spec.ts |
| TC-E-2205 | 1 | pass | e2e/pw-ring.spec.ts |
| TC-E-2206 | 1 | pass | e2e/pw-ring.spec.ts |
| TC-E-2207 | 2 | pass | e2e/pw-a11y.spec.ts |
| TC-E-2208 | 36 | pass | e2e/pw-a11y.spec.ts |
| TC-E-2209 | 3 | pass | e2e/pw-responsive.spec.ts |
| TC-E-2210 | 1 | pass | e2e/pw-keyboard.spec.ts |
| TC-E-2211 | 1 | pass | e2e/pw-thai.spec.ts |
| TC-E-2212 | 1 | pass | e2e/pw-perf.spec.ts |
| TC-E-2213 | 1 | pass | e2e/pw-ring.spec.ts |
| TC-U-2200 | 2 | pass | src/modules/transactions/transactions.portfolio-list.timing.test.ts, src/modules/transactions/transactions.portfolio-list.test.ts |
| TC-U-2201 | 1 | pass | src/modules/transactions/transactions.portfolio-list.test.ts |
| TC-U-2202 | 1 | pass | src/modules/transactions/transactions.portfolio-list.test.ts |
| TC-U-2203 | 1 | pass | src/modules/transactions/transactions.portfolio-list.test.ts |
| TC-U-2204 | 1 | pass | src/modules/transactions/transactions.portfolio-list.test.ts |
| TC-U-2205 | 1 | pass | src/modules/transactions/transactions.portfolio-list.test.ts |
| TC-U-2206 | 1 | pass | src/modules/transactions/transactions.portfolio-list.test.ts |
| TC-U-2210 | 1 | pass | src/features/transactions/transactions-sort-portfolio.test.ts |
| TC-U-2211 | 1 | pass | src/features/transactions/transactions-sort-portfolio.test.ts |
| TC-U-2212 | 1 | pass | src/features/transactions/transactions-sort-portfolio.test.ts |
| TC-U-2213 | 1 | pass | src/features/transactions/transactions-sort-portfolio.test.ts |
| TC-U-2214 | 2 | pass | src/features/transactions/transactions-landing-streamed.test.tsx, src/features/transactions/transactions-landing.test.tsx |
| TC-U-2215 | 2 | pass | src/features/transactions/transactions-landing.test.tsx |
| TC-U-2220 | 2 | pass | src/theme/chart-tokens.test.ts |
| TC-U-2221 | 2 | pass | src/theme/chart-tokens.test.ts |
| TC-U-2222 | 3 | pass | src/features/portfolios/components/ring/ring-fence.test.ts |
| TC-U-2223 | 3 | pass | src/features/portfolios/components/ring/ring-build.test.ts |
| TC-U-2230 | 1 | pass | src/features/portfolios/portfolio-ring-model.test.ts |
| TC-U-2231 | 1 | pass | src/features/portfolios/portfolio-ring-model.test.ts |
| TC-U-2232 | 1 | pass | src/features/portfolios/portfolio-ring-model.test.ts |
| TC-U-2233 | 1 | pass | src/features/portfolios/portfolio-ring-model.test.ts |
| TC-U-2234 | 1 | pass | src/features/portfolios/portfolio-ring-card.test.tsx |
| TC-U-2235 | 1 | pass | src/features/portfolios/portfolio-ring-card.test.tsx |
| TC-U-2236 | 1 | pass | src/features/portfolios/portfolio-ring-card.test.tsx |
| TC-U-2237 | 1 | pass | src/features/portfolios/portfolio-ring-card.test.tsx |
| TC-U-2238 | 1 | pass | src/features/portfolios/portfolio-ring-card-load.test.tsx |
| TC-U-2239 | 1 | pass | src/features/portfolios/portfolio-ring-motion.test.tsx |
| TC-U-2240 | 2 | pass | src/features/portfolios/portfolio-panel.test.tsx, src/features/portfolios/portfolio-trades-card.test.tsx |
| TC-U-2241 | 2 | pass | src/features/portfolios/portfolio-panel.test.tsx, src/features/portfolios/portfolio-trades-card.test.tsx |
| TC-U-2242 | 1 | pass | src/features/portfolios/portfolio-trades-card.test.tsx |
| TC-U-2243 | 1 | pass | src/features/portfolios/portfolio-trades-card.test.tsx |
| TC-U-2244 | 1 | pass | src/features/portfolios/portfolio-trades-card.test.tsx |
| TC-U-2245 | 1 | pass | src/features/portfolios/portfolio-trades-card.test.tsx |
| TC-U-2246 | 1 | pass | src/features/portfolios/portfolio-trades-card.test.tsx |
| TC-U-2247 | 1 | pass | src/features/portfolios/portfolio-trades-card.test.tsx |
| TC-U-2248 | 1 | pass | src/features/portfolios/portfolio-trades-timing.test.tsx |
| TC-U-2250 | 1 | pass | src/features/portfolios/portfolio-panel.test.tsx |
| TC-U-2251 | 1 | pass | src/features/portfolios/portfolio-panel.test.tsx |
| TC-U-2252 | 1 | pass | src/features/portfolios/portfolio-panel.test.tsx |
| TC-U-2253 | 1 | pass | src/features/portfolios/portfolio-panel.test.tsx |
