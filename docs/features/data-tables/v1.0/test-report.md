---
version: 1.0
status: active
date: 2026-12-09
requires: test-cases.md
---

# Test Report: Data Tables (T-007)

Produced by `pnpm test:report:unit`, `pnpm test:e2e` and `pnpm test:report:dt` after a full gate on the tree of T-007.

## Gate run (T-007)

| Step | Result |
|---|---|
| `pnpm db:start && pnpm db:reset` | ok |
| `pnpm test:supabase` | 132 / 132 |
| `pnpm lint` | ok (exit 0; existing warnings only) |
| `pnpm typecheck` | ok (also type-checks `e2e/`) |
| Vitest | domain 322, api 968 + 9 (timing pass), web 1,742 passed + 2 expected fail, e2e-lib 185 |
| `pnpm build` | ok |
| `pnpm test:e2e` | 1,392 passed, 137 skipped (the usual contrast and guarded blocks), 0 failed (18.9 min) |

Expected failures: the two earlier `it.fails` pins of the web suite and `TC-E-2104 [F-DT-2]` (below).
Two web tests (`TC-C-2106`, `TC-C-2129`) were added after this run so the report would cover every case;
they pass in a targeted run, and the full suite is run again on the final HEAD of the feature.

## Findings

| Id | Status | What |
|---|---|---|
| F-DT-1 | fixed | At 800-1024 px with the sidebar open the stock and holdings pages scrolled sideways by up to 256 px: the app layout's `SidebarInset` is a flex item without `min-w-0`, so a wide table widened it. The 360 px and 1280 px checks of the earlier slices could not see it. Fixed with `min-w-0` (`app-layout.tsx`); the dt-scroll and dt-responsive specs measure every table at 360, 640, 768 and 1280 px. |
| F-DT-2 | **open, owner decision** | FR-003 pins Name from 640 px and FR-005 caps the pinned area at half the box, but from 768 px the sidebar is open and leaves a box of about 464 px, so Star + Ticker + Name (296 px) is 64 % of it. Holds at 640 px (no sidebar) and 1024 px. Pinned as `test.fail` in `TC-E-2104 [F-DT-2]`. Options: pin Name only from 1024 px, or accept the wider pinned area at 768-1023 px. |
| F-DT-3 | fixed | Picking a portfolio on Transactions from a page past the end of that portfolio's rows landed on page 2: the silent page correction wrote over the reset to page 1. Fixed with a `resetting` ref in `transactions-section.tsx` (`TC-C-2138`). |
| F-DT-4 | fixed | The pinned Name column was 224 px (Ticker 120), which broke FR-005 at 640 px. Now Ticker 104 and Name 136 on the stock table, Ticker 104 and Name 176 on Holdings, both truncated with the full text in `title`. |

## Not automated or skipped, and why

- `TC-E-2131` (the earlier slices' responsive and a11y walkers still pass) is covered by the full gate itself, not by a separate test.
- `TC-E-2132` (measured contrast of the divider, pagination bar, disabled buttons) is skipped under the owner decision of 2026-12-07 (`e2e/lib/axe.ts`); the two tests are kept and skip with that reason.
- `DT_STATES` lives in `e2e/lib/dt.ts` (like `PC_STATES`), not in `e2e/lib/states.ts` as the plan said. It has 16 states, run as 4 variants in `dt-a11y` and 6 in `dt-responsive`.
- Wall-clock: `TC-E-2125` measured sort p95 164 ms and page p95 133 ms on 1,000 stocks (limit 200 ms), so there is little margin; `TC-C-2146` (jsdom) passes in `web-timing`.

## Per-id results

| TC | tests | result | files |
|---|---|---|---|
| TC-C-2100 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2101 | 3 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2102 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2103 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2104 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2105 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2106 | 1 | pass (added after the report run, green in the targeted run) | apps/web/src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2107 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2110 | 2 | pass | src/features/portfolios/portfolio-holdings-cases.test.tsx, src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2111 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2112 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2113 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2114 | 5 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2115 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2116 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2120 | 7 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2121 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2122 | 2 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2123 | 3 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2124 | 8 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2125 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2126 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2127 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2128 | 3 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2129 | 1 | pass (added after the report run, green in the targeted run) | apps/web/src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2130 | 5 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2131 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2132 | 2 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2133 | 4 | pass | src/features/portfolios/portfolio-holdings-cases.test.tsx |
| TC-C-2134 | 2 | pass | src/features/portfolios/portfolio-holdings-cases.test.tsx |
| TC-C-2135 | 1 | pass | src/features/portfolios/portfolio-holdings-cases.test.tsx |
| TC-C-2136 | 3 | pass | src/features/transactions/transactions-cases.test.tsx |
| TC-C-2137 | 4 | pass | src/features/transactions/transactions-cases.test.tsx |
| TC-C-2138 | 1 | pass | src/features/transactions/transactions-cases.test.tsx |
| TC-C-2139 | 1 | pass | src/features/transactions/transactions-cases.test.tsx |
| TC-C-2140 | 1 | pass | src/features/transactions/transactions-cases.test.tsx |
| TC-C-2141 | 3 | pass | src/features/lists/pinned-tables-cases.test.tsx |
| TC-C-2142 | 1 | pass | src/features/lists/pinned-tables-cases.test.tsx |
| TC-C-2143 | 1 | pass | src/features/lists/pinned-tables-cases.test.tsx |
| TC-C-2144 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2145 | 1 | pass | src/features/stocks/stock-table-cases.test.tsx |
| TC-C-2146 | 1 | pass | src/features/stocks/stock-table-timing-cases.test.tsx |
| TC-C-2147 | 3 | pass | src/components/data-table/data-table-static.test.ts |
| TC-E-2100 | 1 | pass | e2e/dt-scroll.spec.ts |
| TC-E-2101 | 96 | pass | e2e/dt-responsive.spec.ts |
| TC-E-2102 | 1 | pass | e2e/dt-scroll.spec.ts |
| TC-E-2103 | 2 | pass | e2e/dt-scroll.spec.ts |
| TC-E-2104 | 3 | pass + expected failure | e2e/dt-scroll.spec.ts |
| TC-E-2105 | 2 | pass | e2e/dt-columns.spec.ts |
| TC-E-2106 | 4 | pass | e2e/dt-columns.spec.ts |
| TC-E-2107 | 1 | pass | e2e/dt-pages.spec.ts |
| TC-E-2108 | 1 | pass | e2e/dt-pages.spec.ts |
| TC-E-2109 | 3 | pass | e2e/dt-pages.spec.ts |
| TC-E-2110 | 1 | pass | e2e/dt-pages.spec.ts |
| TC-E-2111 | 1 | pass | e2e/dt-pages.spec.ts |
| TC-E-2112 | 2 | pass | e2e/dt-pages.spec.ts |
| TC-E-2113 | 1 | pass | e2e/dt-pages.spec.ts |
| TC-E-2114 | 1 | pass | e2e/dt-pages.spec.ts |
| TC-E-2115 | 1 | pass | e2e/dt-responsive.spec.ts |
| TC-E-2116 | 1 | pass | e2e/dt-pages.spec.ts |
| TC-E-2117 | 1 | pass | e2e/dt-pages.spec.ts |
| TC-E-2118 | 1 | pass | e2e/dt-scroll.spec.ts |
| TC-E-2119 | 1 | pass | e2e/dt-scroll.spec.ts |
| TC-E-2120 | 64 | pass | e2e/dt-a11y.spec.ts |
| TC-E-2121 | 4 | pass | e2e/dt-keyboard.spec.ts |
| TC-E-2122 | 1 | pass | e2e/dt-responsive.spec.ts |
| TC-E-2123 | 1 | pass | e2e/dt-responsive.spec.ts |
| TC-E-2124 | 1 | pass | e2e/dt-columns.spec.ts |
| TC-E-2125 | 1 | pass | e2e/dt-perf.spec.ts |
| TC-E-2126 | 1 | pass | e2e/dt-perf.spec.ts |
| TC-E-2127 | 1 | pass | e2e/dt-columns.spec.ts |
| TC-E-2128 | 1 | pass | e2e/dt-columns.spec.ts |
| TC-E-2129 | 1 | pass | e2e/dt-scroll.spec.ts |
| TC-E-2130 | 1 | pass | e2e/dt-perf.spec.ts |
| TC-E-2131 | 0 | NOT AUTOMATED |  |
| TC-E-2132 | 2 | SKIPPED | e2e/dt-a11y.spec.ts |
| TC-E-2133 | 1 | pass | e2e/dt-columns.spec.ts |
| TC-U-2100 | 1 | pass | src/components/data-table/data-table.test.tsx |
| TC-U-2101 | 1 | pass | src/components/data-table/data-table.test.tsx |
| TC-U-2102 | 1 | pass | src/components/data-table/data-table.test.tsx |
| TC-U-2103 | 1 | pass | src/components/data-table/data-table.test.tsx |
| TC-U-2104 | 3 | pass | src/components/data-table/page-address.test.ts, src/features/stock-filters/filter-address.test.ts, src/features/stocks/stock-table-pages.test.tsx |
| TC-U-2105 | 2 | pass | src/components/data-table/page-address.test.ts, src/features/stock-filters/filter-address.test.ts |
| TC-U-2106 | 1 | pass | src/components/data-table/page-address.test.ts |
| TC-U-2107 | 1 | pass | src/components/data-table/data-table-store.test.ts |
| TC-U-2108 | 2 | pass | src/components/data-table/data-table-store.test.ts |
| TC-U-2109 | 2 | pass | src/components/data-table/data-table.test.tsx |
| TC-U-2110 | 3 | pass | src/components/data-table/data-table.test.tsx, src/features/stocks/stock-table-pages.test.tsx |
| TC-U-2111 | 1 | pass | src/components/data-table/data-table.test.tsx |
| TC-U-2112 | 1 | pass | src/components/data-table/data-table.test.tsx |
| TC-U-2113 | 1 | pass | src/components/data-table/data-table.test.tsx |
| TC-U-2120 | 3 | pass | src/features/stocks/sort-stocks.test.ts, src/features/stocks/stock-table-pages.test.tsx |
| TC-U-2121 | 1 | pass | src/features/stocks/sort-stocks.test.ts |
| TC-U-2122 | 1 | pass | src/features/stocks/sort-stocks.test.ts |
| TC-U-2123 | 2 | pass | src/features/stock-filters/filter-address.test.ts, src/features/stocks/sort-stocks.test.ts |
| TC-U-2124 | 1 | pass | src/features/stocks/stock-table-pages.test.tsx |
| TC-U-2125 | 2 | pass | src/features/stocks/stock-table-pages.test.tsx |
| TC-U-2126 | 1 | pass | src/features/stocks/stock-table-pages.test.tsx |
| TC-U-2127 | 1 | pass | src/features/stocks/stock-table-pages.test.tsx |
| TC-U-2128 | 1 | pass | src/features/stocks/stock-table-pages.test.tsx |
| TC-U-2129 | 3 | pass | src/features/transactions/transactions-table.test.tsx, src/features/stocks/stock-table-pages.test.tsx |
| TC-U-2130 | 2 | pass | src/features/stocks/stock-table-pages.test.tsx |
| TC-U-2131 | 1 | pass | src/features/stocks/stock-table-timing.test.tsx |
| TC-U-2140 | 1 | pass | src/features/portfolios/detail-sort.test.ts |
| TC-U-2141 | 3 | pass | src/features/portfolios/detail-sort.test.ts, src/features/portfolios/portfolio-holdings-table.test.tsx |
| TC-U-2142 | 1 | pass | src/features/portfolios/detail-sort.test.ts |
| TC-U-2143 | 2 | pass | src/features/portfolios/portfolio-holdings-table.test.tsx, src/features/portfolios/portfolios-cases-b.test.tsx |
| TC-U-2144 | 3 | pass | src/features/portfolios/portfolio-holdings-table.test.tsx, src/features/transactions/transactions-table.test.tsx |
| TC-U-2145 | 1 | pass | src/features/portfolios/portfolio-holdings-table.test.tsx |
| TC-U-2160 | 2 | pass | src/features/transactions/transactions-sort.test.ts, src/features/transactions/transactions-table.test.tsx |
| TC-U-2161 | 1 | pass | src/features/transactions/transactions-sort.test.ts |
| TC-U-2162 | 1 | pass | src/features/transactions/transactions-sort.test.ts |
| TC-U-2163 | 1 | pass | src/features/transactions/transactions-sort.test.ts |
| TC-U-2164 | 2 | pass | src/features/transactions/transactions-sort.test.ts |
| TC-U-2165 | 1 | pass | src/features/transactions/transactions-table.test.tsx |
| TC-U-2166 | 1 | pass | src/features/transactions/transactions-table.test.tsx |
| TC-U-2167 | 1 | pass | src/features/transactions/transactions-table.test.tsx |
| TC-U-2168 | 1 | pass | src/features/transactions/transactions-table.test.tsx |
| TC-U-2180 | 1 | pass | src/features/lists/lists-table.test.tsx |
| TC-U-2181 | 1 | pass | src/features/concentration/concentration-page.test.tsx |
| TC-U-2182 | 2 | pass | src/features/imports/preview-table.test.tsx |
