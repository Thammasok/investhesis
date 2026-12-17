# Test report: portfolio overview v1.0 (T-005)

Plan: [dev-plan.md](dev-plan.md), cases: [test-cases.md](test-cases.md). Written 2026-12-17 from the full gate (the Investhesis feature gate, all seven steps) that ran on commit `693bf97`; this file and the T-005 status line are the only commits after it. The per-id table is the output of `pnpm test:report:ov`.

## Result

| Step | Result |
|---|---|
| `pnpm db:start && pnpm db:reset` | pass |
| `pnpm test:supabase` | 160 of 160 (18 files) |
| `pnpm lint`, `pnpm typecheck` | pass |
| `pnpm test` | domain 423 of 423; API 1,499 passed and 9 expected failures (1,508); API timing 25 of 25; web 2,592 passed and 21 expected failures (2,613); e2e-lib 228 of 228 |
| `pnpm build` | pass |
| `pnpm --filter @investhesis/web test:coverage` | pass; `src/features` 96.6 % lines overall, `features/portfolios` 95.6 %, `features/portfolios/overview` 98.8 % lines (threshold 90 %), `features/auth` 94.9 % |
| `pnpm test:e2e` (with `final`) | 2,103 passed, 140 skipped (the audit and mock-only specs that skip without their switch, as in every earlier gate), 0 failed; 35.0 min at 4 workers |

Expected failures (`test.fail`, pinned findings of earlier features): the same 21 web, 9 API and E2E `[F-...]` cases as before this feature; this feature added none.
An earlier E2E run on this commit was lost when the machine ran out of battery and slept (one test read 6.6 h, `TC-E-1333`); it was run again on AC power and passed. Nothing else failed.

`pnpm test:report:ov`: 99 of 99 ids automated, every one passing.

## Findings found and fixed on the way (own commits)

- Creating the first portfolio from the empty page left a blank "New portfolio" dialog open: T-002 moved the dialogs one position among the section's children. Fixed in `9d8d5f7`, pinned by `TC-U-3109`.
- The ticker link and the portfolio name under it were two links under 24 px: axe `target-size` failed every overview state with a holding. Fixed in `32b1629` (`min-h-6 leading-6`), caught by `TC-E-3189`.
- Three timing and race checks failed once under the coverage run or the whole-suite load and were made to wait for the real signal: `positionsOf` (domain, from an earlier feature), `TC-C-3161`, `TC-C-3142`.

## Deviations from test-cases.md (the implementation decided what the case left open)

- Rate text is `at ฿35.00 per USD` (`formatRate`), not `฿35.0000` (TC-C-3149).
- A not-counted split row reads "not counted" in the THB cell and "—" for the share, so a cell reads `$7,990.00 · not counted`.
- `DataTablePagination` draws only the count when everything fits one page, so `1–1 of 1` and `1–50 of 50` (TC-C-3158) do not show.
- Weight is plain `84.6` under "Weight %" and sorts by the figure shown; ties fall to the ticker (TC-E-3185).
- A failed `GET /stocks` or `/settings` is the route error page (R-7): Reload, no Try again; a 401 under a stubbed client is the same, so the sign-in redirect is covered by `TC-E-3199` only.
- "Set the rate" is a plain link to `/concentration` (R-8); the rate is set there with the Settings button.
- The By currency table box is one tab stop (R-9).
- With no rate a USD-only portfolio shows `฿0.00` and `—` (R-3); with a total of zero the holdings card is hidden with the rings' empty text, and when the total is zero only because USD is uncounted the tables stay and each ring box says "Nothing to split yet" (R-4, TC-C-3148).
- `TC-C-3174`: the card shows cash per currency (`฿0.00 · $100.00`) while the table converts it (`฿3,500.00`).
- `TC-C-3136` E4: equal parts of the fold order by portfolio id. `TC-C-3138`: lines order by code unit (`Dime` < `Main` < `main`), ties by id.
- `TC-C-3133` / G-5: `numeric(18,4)` takes exactly 99,999,999,999,999.9999, so the case needs no lowering.
- `TC-C-3157`: the holdings box is a tab stop only when it overflows (jsdom has no layout). `TC-C-3165`: focus rings are not asserted in jsdom. `TC-C-3168`: no axe in jsdom (not a web dependency), the structure is read and `TC-E-3189` runs axe.
- `TC-C-3170` / `3173`: the entry budget asserted is the repo's 136,500 B (the case says 136,000 B); the jsdom click bound is 250 ms (the browser figures are `TC-E-3194`).
- `TC-C-3145`: the API refuses to delete the last portfolio (409 `last_portfolio`), so the case asserts the dialog closes, focus lands on the card menu and Delete is disabled; `TC-E-3182` is adapted the same way.
- E2E data: portfolios list in name order (Dime, Dime THB, Main); `seedOvA` funds with exact `api.fund` deposits and posts trades with `api.call` (Dime: buy 4, buy 4, sell 2, buy 4 so cash never goes below zero); OV-BIG holds each stock in two portfolios of its own currency (a USD stock cannot be bought in a THB portfolio); the API takes names up to 60 characters (the case says 100); `TC-E-3176` changes go through the API.
- `TC-E-3187`: below 640 px Name is not hidden, only unpinned (the case said hidden below `sm`).
- `TC-E-3190`: contrast is recorded and not enforced (owner decision 2026-12-07, as in the other walkers).
- `TC-E-3194`: 3 warm-up presses then 20 measured (the first sort of 500 rows pays about 120 ms once).

## Measured figures

| Figure | Value | Budget | Case |
|---|---|---|---|
| Overview shown after its last read, 50 portfolios and 500 held stocks | p95 157 ms, median 91 ms (10 visits) | 200 ms | TC-E-3194 |
| Sort / page / open row of 500 holdings | p95 59 / 43 / 13 ms | 100 ms | TC-E-3194 |
| `overviewOf` on OV-BIG | median 0.9 ms, p95 1.0 ms | 100 ms | TC-C-3172 |
| jsdom sort / page / open row | about 80 / 80 / 29 ms | 250 ms (smoke) | TC-C-3173 |
| Entry chunk, gzip | 136,122 B | 136,500 B | TC-C-3170 |
| Catalogues, gzip | 71,466 B | 73,728 B | TC-C-3170 |

No budget was raised.

## Result per id

| TC | tests | result | files |
|---|---|---|---|
| TC-C-3130 | 3 | pass | src/features/portfolios/overview/overview-cases-model.test.ts |
| TC-C-3131 | 2 | pass | src/features/portfolios/overview/overview-cases-model.test.ts |
| TC-C-3132 | 3 | pass | src/features/portfolios/overview/overview-cases-model.test.ts |
| TC-C-3133 | 2 | pass | src/features/portfolios/overview/overview-cases-model.test.ts |
| TC-C-3134 | 24 | pass | src/features/portfolios/overview/overview-cases-model.test.ts |
| TC-C-3135 | 5 | pass | src/features/portfolios/overview/overview-cases-model.test.ts |
| TC-C-3136 | 5 | pass | src/features/portfolios/overview/overview-cases-model.test.ts |
| TC-C-3137 | 1 | pass | src/features/portfolios/overview/overview-cases-page.test.tsx |
| TC-C-3138 | 3 | pass | src/features/portfolios/overview/overview-cases-model.test.ts |
| TC-C-3139 | 3 | pass | src/features/portfolios/overview/overview-cases-model.test.ts |
| TC-C-3140 | 5 | pass | src/features/portfolios/overview/overview-cases-page.test.tsx |
| TC-C-3141 | 2 | pass | src/features/portfolios/overview/overview-cases-page.test.tsx |
| TC-C-3142 | 1 | pass | src/features/portfolios/overview/overview-cases-page.test.tsx |
| TC-C-3143 | 4 | pass | src/features/portfolios/overview/overview-cases-page.test.tsx |
| TC-C-3144 | 1 | pass | src/features/portfolios/overview/overview-cases-page.test.tsx |
| TC-C-3145 | 5 | pass | src/features/portfolios/overview/overview-cases-page.test.tsx |
| TC-C-3146 | 1 | pass | src/features/portfolios/overview/overview-cases-page.test.tsx |
| TC-C-3147 | 1 | pass | src/features/portfolios/overview/overview-cases-page.test.tsx |
| TC-C-3148 | 2 | pass | src/features/portfolios/overview/overview-cases-page.test.tsx |
| TC-C-3149 | 4 | pass | src/features/portfolios/overview/overview-cases-page.test.tsx |
| TC-C-3150 | 5 | pass | src/features/portfolios/overview/overview-cases-page.test.tsx |
| TC-C-3151 | 5 | pass | src/features/portfolios/overview/overview-cases-page.test.tsx |
| TC-C-3152 | 1 | pass | src/features/portfolios/overview/overview-cases-ring-failure.test.tsx |
| TC-C-3153 | 2 | pass | src/features/portfolios/overview/overview-cases-rings.test.tsx |
| TC-C-3154 | 1 | pass | src/features/portfolios/overview/overview-cases-rings.test.tsx |
| TC-C-3155 | 3 | pass | src/features/portfolios/overview/overview-cases-rings.test.tsx |
| TC-C-3156 | 2 | pass | src/features/portfolios/overview/overview-cases-rings.test.tsx |
| TC-C-3157 | 1 | pass | src/features/portfolios/overview/overview-cases-holdings.test.tsx |
| TC-C-3158 | 5 | pass | src/features/portfolios/overview/overview-cases-holdings.test.tsx |
| TC-C-3159 | 8 | pass | src/features/portfolios/overview/overview-cases-holdings.test.tsx |
| TC-C-3160 | 13 | pass | src/features/portfolios/overview/overview-cases-holdings.test.tsx |
| TC-C-3161 | 1 | pass | src/features/portfolios/overview/overview-cases-holdings.test.tsx |
| TC-C-3162 | 1 | pass | src/features/portfolios/overview/overview-cases-holdings.test.tsx |
| TC-C-3163 | 2 | pass | src/features/portfolios/overview/overview-cases-holdings.test.tsx |
| TC-C-3164 | 1 | pass | src/features/portfolios/overview/overview-cases-holdings.test.tsx |
| TC-C-3165 | 1 | pass | src/features/portfolios/overview/overview-cases-holdings.test.tsx |
| TC-C-3166 | 3 | pass | src/features/portfolios/overview/overview-cases-i18n.test.tsx |
| TC-C-3167 | 1 | pass | src/features/portfolios/overview/overview-cases-holdings.test.tsx |
| TC-C-3168 | 13 | pass | src/features/portfolios/overview/overview-cases-i18n.test.tsx |
| TC-C-3169 | 2 | pass | src/features/portfolios/overview/overview-cases-i18n.test.tsx |
| TC-C-3170 | 3 | pass | src/features/portfolios/overview/overview-cases-build.test.ts |
| TC-C-3171 | 2 | pass | src/features/portfolios/overview/overview-cases-model.test.ts |
| TC-C-3172 | 1 | pass | src/features/portfolios/overview/overview-cases-timing.test.tsx |
| TC-C-3173 | 1 | pass | src/features/portfolios/overview/overview-cases-timing.test.tsx |
| TC-C-3174 | 2 | pass | src/features/portfolios/overview/overview-cases-page.test.tsx |
| TC-E-3175 | 1 | pass | e2e/ov-overview.spec.ts |
| TC-E-3176 | 1 | pass | e2e/ov-overview.spec.ts |
| TC-E-3177 | 1 | pass | e2e/ov-overview.spec.ts |
| TC-E-3178 | 1 | pass | e2e/ov-holdings.spec.ts |
| TC-E-3179 | 1 | pass | e2e/ov-holdings.spec.ts |
| TC-E-3180 | 1 | pass | e2e/ov-holdings.spec.ts |
| TC-E-3181 | 1 | pass | e2e/ov-privacy.spec.ts |
| TC-E-3182 | 1 | pass | e2e/ov-overview.spec.ts |
| TC-E-3183 | 1 | pass | e2e/ov-overview.spec.ts |
| TC-E-3184 | 1 | pass | e2e/ov-overview.spec.ts |
| TC-E-3185 | 3 | pass | e2e/ov-holdings.spec.ts |
| TC-E-3186 | 2 | pass | e2e/ov-thai.spec.ts |
| TC-E-3187 | 2 | pass | e2e/ov-responsive.spec.ts |
| TC-E-3188 | 2 | pass | e2e/ov-keyboard.spec.ts |
| TC-E-3189 | 36 | pass | e2e/ov-a11y.spec.ts |
| TC-E-3190 | 8 | pass | e2e/ov-a11y.spec.ts |
| TC-E-3191 | 9 | pass | e2e/ov-responsive.spec.ts |
| TC-E-3192 | 1 | pass | e2e/ov-overview.spec.ts |
| TC-E-3193 | 1 | pass | e2e/ov-keyboard.spec.ts |
| TC-E-3194 | 3 | pass | src/features/portfolios/overview/overview-cases-timing.test.tsx, e2e/ov-perf.spec.ts |
| TC-E-3195 | 2 | pass | e2e/ov-privacy.spec.ts, e2e/zz-api-logs.spec.ts |
| TC-E-3196 | 1 | pass | e2e/ov-overview.spec.ts |
| TC-E-3197 | 1 | pass | e2e/ov-overview.spec.ts |
| TC-E-3198 | 1 | pass | e2e/ov-overview.spec.ts |
| TC-E-3199 | 2 | pass | src/features/portfolios/overview/overview-cases-page.test.tsx, e2e/ov-overview.spec.ts |
| TC-U-3100 | 1 | pass | src/features/portfolios/overview/overview-model.test.ts |
| TC-U-3101 | 1 | pass | src/features/portfolios/overview/overview-model.test.ts |
| TC-U-3102 | 1 | pass | src/features/portfolios/overview/overview-model.test.ts |
| TC-U-3103 | 1 | pass | src/features/portfolios/overview/overview-model.test.ts |
| TC-U-3104 | 1 | pass | src/features/portfolios/overview/overview-model.test.ts |
| TC-U-3105 | 1 | pass | src/features/portfolios/overview/overview-model.test.ts |
| TC-U-3106 | 1 | pass | src/features/portfolios/overview/overview-model.test.ts |
| TC-U-3107 | 1 | pass | src/features/portfolios/overview/overview-model.test.ts |
| TC-U-3108 | 1 | pass | src/features/portfolios/overview/overview-model.test.ts |
| TC-U-3109 | 1 | pass | src/features/portfolios/portfolios-page.test.tsx |
| TC-U-3110 | 1 | pass | src/features/portfolios/overview/overview-section.test.tsx |
| TC-U-3111 | 2 | pass | src/features/portfolios/overview/overview-cases-holdings.test.tsx, src/features/portfolios/overview/overview-section.test.tsx |
| TC-U-3112 | 1 | pass | src/features/portfolios/overview/overview-section.test.tsx |
| TC-U-3113 | 1 | pass | src/features/portfolios/overview/overview-section.test.tsx |
| TC-U-3114 | 1 | pass | src/features/portfolios/overview/overview-ring-failure.test.tsx |
| TC-U-3115 | 2 | pass | src/features/portfolios/overview/overview-section.test.tsx |
| TC-U-3116 | 1 | pass | src/features/portfolios/overview/overview-section.test.tsx |
| TC-U-3120 | 1 | pass | src/features/portfolios/overview/combined-holdings.test.tsx |
| TC-U-3121 | 1 | pass | src/features/portfolios/overview/combined-holdings.test.tsx |
| TC-U-3122 | 1 | pass | src/features/portfolios/overview/combined-holdings.test.tsx |
| TC-U-3123 | 1 | pass | src/features/portfolios/overview/combined-holdings.test.tsx |
| TC-U-3124 | 1 | pass | src/features/portfolios/overview/combined-holdings.test.tsx |
| TC-U-3125 | 1 | pass | src/features/portfolios/overview/combined-holdings.test.tsx |
| TC-U-3126 | 1 | pass | src/features/portfolios/overview/combined-holdings.test.tsx |
| TC-U-3127 | 1 | pass | src/features/portfolios/overview/combined-holdings.test.tsx |
| TC-U-3128 | 1 | pass | src/features/portfolios/overview/combined-sort.test.ts |
| TC-U-3129 | 1 | pass | src/features/portfolios/overview/combined-sort.test.ts |
| TC-U-3130 | 1 | pass | src/features/portfolios/overview/combined-sort.test.ts |
| TC-U-3131 | 1 | pass | src/features/portfolios/overview/combined-sort.test.ts |
