---
version: 1.0
status: active
date: 2026-12-11
requires: dev-plan.md, test-cases.md
---

# Test report: Stock Detail Tabs

Results of T-004 (automation of the cases in [test-cases.md](test-cases.md)) and of the full gate on a clean `HEAD`.

## Verdict

All 69 ids of the slice (`TC-U-27xx` from the dev plan, `TC-C-2720..2749`, `TC-E-2720..2746`) are automated and pass. No finding is pinned
with `test.fail`. One real defect found by the automation (F-ST-1) was fixed in this slice.

## Full gate

Run on `d43317d` (clean tree apart from two files of another session, `docs/todo.md` and `docs/features/stock-notes/`, which this slice does not touch):

| Step | Result |
|---|---|
| `pnpm db:start && pnpm db:reset` | pass |
| `pnpm test:supabase` | 137 / 137 |
| `pnpm lint` | pass (0 errors; warnings that were already there) |
| `pnpm typecheck` | pass (includes `e2e/`) |
| `pnpm test` | domain 347 / 347, api 1042 / 1042 (+ 13 / 13 timing pass), web 1938 / 1938 (includes 2 pinned expected failures that pass), e2e-lib 185 / 185 |
| `pnpm build` | pass |
| `pnpm test:e2e` | 1611 passed, 139 skipped, 0 failed, 0 flaky (21.7 min) |

The 139 skipped Playwright tests are tests the suite skips by design in other slices (none is in this slice's ids); the count was 154 in the first
full runs of this task and 139 in the last two. `test.fail` pins: this slice added none.

## Cases

`pnpm test:report:unit`, then `pnpm test:report:st`:

| TC | tests | result | files |
|---|---|---|---|
| TC-C-2720 | 13 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2721 | 3 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2722 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2723 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2724 | 4 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2725 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2726 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2727 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2728 | 4 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2729 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2730 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2731 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2732 | 8 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2733 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2734 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2735 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2736 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2737 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2738 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2739 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2740 | 3 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2741 | 1 | pass | src/features/stocks/stock-tabs-landing.test.tsx |
| TC-C-2742 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2743 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2744 | 6 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2745 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2746 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2747 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2748 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-C-2749 | 1 | pass | src/features/stocks/stock-tabs-cases-b.test.tsx |
| TC-E-2720 | 1 | pass | e2e/st-tabs.spec.ts |
| TC-E-2721 | 1 | pass | e2e/st-tabs.spec.ts |
| TC-E-2722 | 1 | pass | e2e/st-tabs.spec.ts |
| TC-E-2723 | 1 | pass | e2e/st-tabs.spec.ts |
| TC-E-2724 | 1 | pass | e2e/st-tabs.spec.ts |
| TC-E-2725 | 1 | pass | e2e/st-tabs.spec.ts |
| TC-E-2726 | 1 | pass | e2e/st-tabs.spec.ts |
| TC-E-2727 | 1 | pass | e2e/st-tabs.spec.ts |
| TC-E-2728 | 1 | pass | e2e/st-tabs.spec.ts |
| TC-E-2729 | 1 | pass | e2e/st-landing.spec.ts |
| TC-E-2730 | 1 | pass | e2e/st-landing.spec.ts |
| TC-E-2731 | 1 | pass | e2e/st-landing.spec.ts |
| TC-E-2732 | 1 | pass | e2e/st-landing.spec.ts |
| TC-E-2733 | 1 | pass | e2e/st-keyboard.spec.ts |
| TC-E-2734 | 1 | pass | e2e/st-keyboard.spec.ts |
| TC-E-2735 | 8 | pass | e2e/st-a11y.spec.ts |
| TC-E-2736 | 8 | pass | e2e/st-a11y.spec.ts |
| TC-E-2737 | 8 | pass | e2e/st-a11y.spec.ts |
| TC-E-2738 | 8 | pass | e2e/st-a11y.spec.ts |
| TC-E-2739 | 3 | pass | e2e/st-responsive.spec.ts |
| TC-E-2740 | 1 | pass | e2e/st-thai.spec.ts |
| TC-E-2741 | 1 | pass | e2e/st-responsive.spec.ts |
| TC-E-2742 | 1 | pass | e2e/st-thai.spec.ts |
| TC-E-2743 | 2 | pass | e2e/st-responsive.spec.ts |
| TC-E-2744 | 1 | pass | e2e/st-tabs.spec.ts |
| TC-E-2745 | 1 | pass | e2e/st-tabs.spec.ts |
| TC-E-2746 | 1 | pass | e2e/st-keyboard.spec.ts |
| TC-U-2700 | 2 | pass | src/features/stocks/stock-tab.test.ts, src/features/stocks/stock-tabs-cases.test.tsx |
| TC-U-2701 | 1 | pass | src/features/stocks/stock-tab.test.ts |
| TC-U-2702 | 1 | pass | src/features/stocks/stock-tabs-cases.test.tsx |
| TC-U-2703 | 1 | pass | src/features/stocks/stock-tabs-cases.test.tsx |
| TC-U-2704 | 1 | pass | src/features/stocks/stock-tabs-cases.test.tsx |
| TC-U-2705 | 1 | pass | src/features/stocks/stock-tabs-cases.test.tsx |
| TC-U-2706 | 1 | pass | src/features/stocks/stock-tabs-cases.test.tsx |
| TC-U-2707 | 1 | pass | src/features/stocks/stock-tabs-cases.test.tsx |
| TC-U-2708 | 1 | pass | src/features/stocks/stock-tabs-cases.test.tsx |
| TC-U-2710 | 1 | pass | src/features/stocks/stock-tabs-cases.test.tsx |
| TC-U-2711 | 1 | pass | src/features/stocks/stock-tabs-cases.test.tsx |
| TC-U-2712 | 3 | pass | src/features/portfolios/portfolio-holdings-table.test.tsx, src/features/portfolios/portfolio-ring-card.test.tsx, src/features/stocks/first-buy-form.test.tsx |

## Findings

| Id | Status | What |
|---|---|---|
| F-ST-1 | fixed in `d22510f` | Two quick tab switches (keys or clicks) could leave the page on the wrong tab, or the address disagreeing with the page. Radix ignores a click on the tab it still thinks is selected, and React Router lets a slower earlier address write land after a later one. Found as a flaky `TC-C-2738` and `TC-E-2733`. The page now shows the picked tab at once and writes the address one at a time (`views/stock-detail.tsx`: `picked`, `queued`). `TC-E-2746` presses five keys with no wait and passed 16 of 16 runs (48 / 48 with its two siblings). |
| G-1 | resolved by the owner, 2026-12-11 | R-2 worded as built: below `lg` the order is Classification, Value chains, Relations, Lists, Thesis. |
| G-2 | resolved by the owner, 2026-12-11 | R-7 worded as built: Tab goes tab list, panel, first control (Radix gives the panel `tabIndex=0`). |

## What else changed besides the slice

| Commit | Why |
|---|---|
| `340be3d`, `cf76ee2` | `TC-A-030` (Auth) failed once under the full run: Auth can purge the stale refresh token before the reuse, answering `refresh_token_not_found` instead of `refresh_token_already_used`. Owner decision (option 1): accept either rejection, with no session; the `TC-A-1210` guard allows exactly that reviewed change. |
| `9b9c85d` | `dt-perf` `TC-E-2130` opened the trade table on Overview; it runs only in the final project, so the first gates never reached it. |
| `d43317d` | `TC-C-2012` (portfolio restore Undo) read the Undo toast before it was raised; it failed once in a unit re-run under load. The test now waits for the toast. |

## Notes

- A `getClientRects` stub is needed in jsdom for the landing cases: the inactive panels are hidden by a Tailwind class, which jsdom does not apply.
- The landing remembers its history entry key at module level, so `TC-C-2741` (router state) is in its own file `stock-tabs-landing.test.tsx`.
- `TC-E-2730` was redesigned from "router state from the ring" to "the holdings ticker link": no screen sets the `{ portfolioId }` state any more, so that landing is covered by `TC-C-2741` alone.
- The test-report commit is docs-only and comes after the gate run.
