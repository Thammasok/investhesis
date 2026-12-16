# Test report: Portfolio Cash v1.0

Full Investhesis gate on HEAD `198c392`, 2026-12-16 (clean tree except docs; the stack was restarted with
`db:stop`, `db:start`, `db:reset` first because a leftover container had blocked the first start).

| Step | Result |
|---|---|
| `pnpm db:start && pnpm db:reset` | ok |
| `pnpm test:supabase` | 160 / 160 (18 files) |
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | ok |
| `pnpm test` domain | 423 / 423 |
| `pnpm test` api | 1,499 passed, 9 expected fail (149 files) |
| `pnpm test` web | 2,421 passed, 21 expected fail (255 files) |
| `pnpm test` e2e-lib | 221 / 221 (14 files) |
| `pnpm test:e2e` (with `final`) | 2,021 passed, 0 failed, 140 skipped, 31.5 min |

The 140 E2E skips are other features' a11y state variants and `audit-states` (skipped without `E2E_AUDIT`), none in a cash spec.

Coverage (`test:coverage`, thresholds enforced): domain 97.24 % lines (95 %), api 96.44 % lines, `modules/cash` 94.30 % lines
(85 %), web 94.38 % lines (70 % for `features`).

Timings (final): TC-E-3229 first page after the tab press with 1,000 trades and 1,000 entries p95 102 ms; a deposit save
p95 20 ms, a trade save p95 22 ms; full reload to first row about 430 ms.

## Findings pinned with `test.fail`

- **F-CASH-4** (TC-E-3207, TC-C-3218): a same-day withdrawal with no time before a sell at 12:00 is refused, but the second
  line about an earlier time is not shown for a sell with no time (`cash-model.ts` `sameDaySell`, ux-design.md).

## Not automated (blocked by the owner's open questions, test-cases.md R-1..R-10)

TC-A-3221 (R-3), 3222, 3223 (R-4), 3224 (R-5), 3225 (R-10), 3282, 3283, 3284 (R-1). They stay blocked until the owner answers.

## Per TC id

| TC | tests | result | files |
|---|---|---|---|
| TC-A-3200 | 10 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3201 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3202 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3203 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3204 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3205 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3206 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3207 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3208 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3209 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3210 | 11 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3211 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3212 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3213 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3214 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3215 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3216 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3217 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3218 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3219 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3220 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3221 | 0 | NOT AUTOMATED |  |
| TC-A-3222 | 0 | NOT AUTOMATED |  |
| TC-A-3223 | 0 | NOT AUTOMATED |  |
| TC-A-3224 | 0 | NOT AUTOMATED |  |
| TC-A-3225 | 0 | NOT AUTOMATED |  |
| TC-A-3226 | 4 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3227 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3228 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3229 | 1 | pass | src/modules/cash/cash.cases.test.ts |
| TC-A-3230 | 7 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3231 | 1 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3232 | 1 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3233 | 1 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3234 | 1 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3235 | 1 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3236 | 1 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3237 | 1 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3238 | 5 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3239 | 1 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3240 | 1 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3241 | 1 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3242 | 1 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3243 | 6 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3244 | 1 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3245 | 1 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3246 | 1 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3247 | 1 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3248 | 1 | pass | src/modules/cash/cash.cases.rules.test.ts |
| TC-A-3250 | 11 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3251 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3252 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3253 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3254 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3255 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3256 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3257 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3258 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3259 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3260 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3261 | 6 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3262 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3263 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3264 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3265 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3266 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3267 | 7 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3268 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3269 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3270 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3271 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3272 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3273 | 1 | pass | src/modules/cash/cash.cases.trades.test.ts |
| TC-A-3275 | 5 | pass | src/modules/cash/cash.cases.concurrency.test.ts |
| TC-A-3276 | 1 | pass | src/modules/cash/cash.cases.concurrency.test.ts |
| TC-A-3277 | 1 | pass | src/modules/cash/cash.cases.concurrency.test.ts |
| TC-A-3278 | 1 | pass | src/modules/cash/cash.cases.concurrency.test.ts |
| TC-A-3279 | 1 | pass | src/modules/cash/cash.cases.concurrency.test.ts |
| TC-A-3280 | 2 | pass | src/modules/cash/cash.cases.concurrency.test.ts |
| TC-A-3281 | 1 | pass | src/modules/cash/cash.cases.concurrency.test.ts |
| TC-A-3282 | 0 | NOT AUTOMATED |  |
| TC-A-3283 | 0 | NOT AUTOMATED |  |
| TC-A-3284 | 0 | NOT AUTOMATED |  |
| TC-A-3285 | 1 | pass | src/modules/cash/cash.cases.privacy.test.ts |
| TC-A-3286 | 2 | pass | src/modules/cash/cash.cases.supabase.test.ts |
| TC-A-3287 | 3 | pass | src/modules/cash/cash.cases.privacy.test.ts |
| TC-A-3288 | 1 | pass | src/modules/cash/cash.cases.privacy.test.ts |
| TC-A-3289 | 1 | pass | src/modules/cash/cash.cases.privacy.test.ts |
| TC-A-3290 | 4 | pass | src/modules/cash/cash.cases.backup.test.ts |
| TC-A-3291 | 1 | pass | src/modules/cash/cash.cases.backup.test.ts |
| TC-A-3292 | 1 | pass | src/modules/cash/cash.cases.backup.test.ts |
| TC-A-3293 | 1 | pass | src/modules/cash/cash.cases.backup.test.ts |
| TC-A-3294 | 1 | pass | src/modules/cash/cash.cases.timing.test.ts |
| TC-A-3295 | 1 | pass | src/modules/cash/cash.cases.backup.test.ts |
| TC-A-3296 | 6 | pass | scripts/portfolio-cash-migration.test.ts |
| TC-A-3297 | 1 | pass | scripts/portfolio-cash-migration.test.ts |
| TC-A-3298 | 1 | pass | scripts/portfolio-cash-migration.test.ts |
| TC-A-3299 | 1 | pass | scripts/portfolio-cash-migration.test.ts |
| TC-C-3200 | 13 | pass | src/features/cash/cash-cases-tab.test.tsx |
| TC-C-3201 | 1 | pass | src/features/cash/cash-cases-tab.test.tsx |
| TC-C-3202 | 1 | pass | src/features/cash/cash-cases-tab.test.tsx |
| TC-C-3203 | 2 | pass | src/features/cash/cash-cases-tab.test.tsx |
| TC-C-3204 | 1 | pass | src/features/cash/cash-cases-tab.test.tsx |
| TC-C-3205 | 1 | pass | src/features/cash/cash-cases-tab.test.tsx |
| TC-C-3206 | 1 | pass | src/features/cash/cash-cases-tab.test.tsx |
| TC-C-3207 | 1 | pass | src/features/cash/cash-cases-tab.test.tsx |
| TC-C-3208 | 1 | pass | src/features/cash/cash-cases-tab.test.tsx |
| TC-C-3209 | 1 | pass | src/features/cash/cash-cases-tab.test.tsx |
| TC-C-3210 | 1 | pass | src/features/cash/cash-cases-tab.test.tsx |
| TC-C-3211 | 1 | pass | src/features/cash/cash-cases-tab.test.tsx |
| TC-C-3212 | 19 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3213 | 1 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3214 | 6 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3215 | 4 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3216 | 1 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3217 | 1 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3218 | 3 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3219 | 1 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3220 | 1 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3221 | 13 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3222 | 1 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3223 | 1 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3224 | 1 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3225 | 1 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3226 | 2 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3227 | 1 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3228 | 1 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3229 | 1 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3230 | 1 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3231 | 1 | pass | src/features/cash/cash-cases-dialog.test.tsx |
| TC-C-3232 | 3 | pass | src/features/cash/cash-cases-dialog.test.tsx, src/features/cash/cash-cases-toast.test.tsx |
| TC-C-3233 | 9 | pass | src/features/cash/cash-cases-trade.test.tsx |
| TC-C-3234 | 1 | pass | src/features/cash/cash-cases-trade.test.tsx |
| TC-C-3235 | 1 | pass | src/features/cash/cash-cases-trade.test.tsx |
| TC-C-3236 | 1 | pass | src/features/cash/cash-cases-trade.test.tsx |
| TC-C-3237 | 1 | pass | src/features/cash/cash-cases-trade.test.tsx |
| TC-C-3238 | 1 | pass | src/features/cash/cash-cases-trade.test.tsx |
| TC-C-3239 | 1 | pass | src/features/cash/cash-cases-trade.test.tsx |
| TC-C-3240 | 1 | pass | src/features/cash/cash-cases-trade.test.tsx |
| TC-C-3241 | 1 | pass | src/features/cash/cash-cases-trade.test.tsx |
| TC-C-3242 | 8 | pass | src/features/cash/cash-cases-trade.test.tsx |
| TC-C-3243 | 1 | pass | src/features/cash/cash-cases-trade.test.tsx |
| TC-C-3244 | 2 | pass | src/features/cash/cash-cases-trade.test.tsx |
| TC-C-3245 | 1 | pass | src/features/cash/cash-cases-trade.test.tsx |
| TC-C-3246 | 1 | pass | src/features/cash/cash-cases-trade.test.tsx |
| TC-C-3247 | 5 | pass | src/features/cash/cash-cases-trade.test.tsx |
| TC-C-3248 | 2 | pass | src/features/cash/cash-cases-trade.test.tsx |
| TC-C-3249 | 1 | pass | src/features/cash/cash-cases-trade.test.tsx |
| TC-C-3250 | 4 | pass | src/features/cash/cash-cases-a11y.test.tsx |
| TC-C-3251 | 8 | pass | src/features/cash/cash-cases-a11y.test.tsx, src/features/cash/cash-cases-build.test.ts |
| TC-C-3252 | 3 | pass | src/features/cash/cash-cases-a11y.test.tsx |
| TC-C-3253 | 6 | pass | src/features/cash/cash-cases-a11y.test.tsx |
| TC-C-3254 | 1 | pass | src/features/cash/cash-cases-a11y.test.tsx |
| TC-C-3255 | 3 | pass | src/features/cash/cash-cases-toast.test.tsx |
| TC-C-3256 | 2 | pass | src/features/cash/cash-cases-a11y.test.tsx |
| TC-C-3257 | 2 | pass | src/features/cash/cash-cases-a11y.test.tsx |
| TC-E-3200 | 1 | pass | e2e/cash-tab.spec.ts |
| TC-E-3201 | 1 | pass | e2e/cash-tab.spec.ts |
| TC-E-3202 | 1 | pass | e2e/cash-tab.spec.ts |
| TC-E-3203 | 1 | pass | e2e/cash-dialogs.spec.ts |
| TC-E-3204 | 1 | pass | e2e/cash-tab.spec.ts |
| TC-E-3205 | 1 | pass | e2e/cash-tab.spec.ts |
| TC-E-3206 | 1 | pass | e2e/cash-dialogs.spec.ts |
| TC-E-3207 | 2 | pass + expected failure | e2e/cash-dialogs.spec.ts |
| TC-E-3208 | 1 | pass | e2e/cash-trades.spec.ts |
| TC-E-3209 | 1 | pass | e2e/cash-trades.spec.ts |
| TC-E-3210 | 1 | pass | e2e/cash-tab.spec.ts |
| TC-E-3211 | 1 | pass | e2e/cash-trades.spec.ts |
| TC-E-3212 | 1 | pass | e2e/cash-trades.spec.ts |
| TC-E-3213 | 1 | pass | e2e/cash-dialogs.spec.ts |
| TC-E-3214 | 1 | pass | e2e/cash-dialogs.spec.ts |
| TC-E-3215 | 1 | pass | e2e/cash-dialogs.spec.ts |
| TC-E-3216 | 1 | pass | e2e/cash-dialogs.spec.ts |
| TC-E-3217 | 1 | pass | e2e/cash-privacy.spec.ts |
| TC-E-3218 | 2 | pass | e2e/cash-privacy.spec.ts, e2e/zz-api-logs.spec.ts |
| TC-E-3219 | 1 | pass | e2e/cash-tab.spec.ts |
| TC-E-3220 | 1 | pass | e2e/cash-tab.spec.ts |
| TC-E-3221 | 1 | pass | e2e/cash-tab.spec.ts |
| TC-E-3222 | 1 | pass | e2e/cash-tab.spec.ts |
| TC-E-3223 | 1 | pass | e2e/cash-keyboard.spec.ts |
| TC-E-3224 | 1 | pass | e2e/cash-keyboard.spec.ts |
| TC-E-3225 | 1 | pass | e2e/cash-responsive.spec.ts |
| TC-E-3226 | 2 | pass | e2e/cash-responsive.spec.ts |
| TC-E-3227 | 1 | pass | e2e/cash-thai.spec.ts |
| TC-E-3228 | 1 | pass | e2e/cash-thai.spec.ts |
| TC-E-3229 | 2 | pass | e2e/cash-perf.spec.ts |
| TC-E-3230 | 4 | pass | e2e/cash-a11y.spec.ts |
| TC-E-3231 | 4 | pass | e2e/cash-a11y.spec.ts |
| TC-E-3232 | 4 | pass | e2e/cash-a11y.spec.ts |
| TC-E-3233 | 4 | pass | e2e/cash-a11y.spec.ts |
| TC-E-3234 | 4 | pass | e2e/cash-a11y.spec.ts |
| TC-E-3235 | 4 | pass | e2e/cash-a11y.spec.ts |
| TC-E-3236 | 4 | pass | e2e/cash-a11y.spec.ts |
| TC-E-3237 | 4 | pass | e2e/cash-a11y.spec.ts |
| TC-E-3238 | 4 | pass | e2e/cash-a11y.spec.ts |
| TC-E-3239 | 4 | pass | e2e/cash-a11y.spec.ts |
| TC-E-3240 | 4 | pass | e2e/cash-a11y.spec.ts |
| TC-E-3241 | 4 | pass | e2e/cash-a11y.spec.ts |
| TC-E-3242 | 4 | pass | e2e/cash-a11y.spec.ts |
| TC-E-3243 | 4 | pass | e2e/cash-a11y.spec.ts |
| TC-E-3244 | 14 | pass | e2e/cash-responsive.spec.ts |
| TC-U-3200 | 3 | pass | src/cash.test.ts |
| TC-U-3201 | 2 | pass | src/cash.test.ts |
| TC-U-3202 | 2 | pass | src/cash.test.ts |
| TC-U-3203 | 1 | pass | src/cash.test.ts |
| TC-U-3204 | 1 | pass | src/cash.test.ts |
| TC-U-3205 | 2 | pass | src/cash.test.ts |
| TC-U-3206 | 4 | pass | src/cash.test.ts |
| TC-U-3207 | 2 | pass | src/cash.test.ts |
| TC-U-3208 | 4 | pass | src/cash.test.ts |
| TC-U-3209 | 2 | pass | src/export.test.ts |
| TC-U-3210 | 1 | pass | src/db/cash.constraints.test.ts |
| TC-U-3211 | 1 | pass | src/db/cash.constraints.test.ts |
| TC-U-3212 | 1 | pass | src/db/cash.constraints.test.ts |
| TC-U-3213 | 1 | pass | src/db/cash.constraints.test.ts |
| TC-U-3214 | 1 | pass | scripts/portfolio-cash-integration.test.ts |
| TC-U-3215 | 1 | pass | scripts/portfolio-cash-integration.test.ts |
| TC-U-3220 | 1 | pass | src/modules/cash/cash.routes.test.ts |
| TC-U-3221 | 1 | pass | src/modules/cash/cash.routes.test.ts |
| TC-U-3222 | 1 | pass | src/modules/cash/cash.routes.test.ts |
| TC-U-3223 | 1 | pass | src/modules/cash/cash.routes.test.ts |
| TC-U-3224 | 1 | pass | src/modules/cash/cash.routes.test.ts |
| TC-U-3225 | 1 | pass | src/modules/cash/cash.routes.test.ts |
| TC-U-3226 | 1 | pass | src/modules/cash/cash.routes.test.ts |
| TC-U-3227 | 1 | pass | src/modules/cash/cash.routes.test.ts |
| TC-U-3228 | 1 | pass | src/modules/cash/cash.routes.test.ts |
| TC-U-3230 | 1 | pass | src/modules/cash/cash.rules.test.ts |
| TC-U-3231 | 1 | pass | src/modules/cash/cash.rules.test.ts |
| TC-U-3232 | 1 | pass | src/modules/cash/cash.rules.test.ts |
| TC-U-3233 | 1 | pass | src/modules/cash/cash.rules.test.ts |
| TC-U-3234 | 3 | pass | src/modules/cash/cash.rules.test.ts, src/features/cash/trade-cash.test.ts |
| TC-U-3235 | 2 | pass | src/modules/cash/cash.rules.test.ts, src/features/cash/trade-cash.test.ts |
| TC-U-3236 | 1 | pass | src/modules/cash/cash.rules.test.ts |
| TC-U-3237 | 2 | pass | src/modules/cash/cash.rules.test.ts, src/features/cash/trade-cash.test.ts |
| TC-U-3240 | 2 | pass | src/features/cash/cash-tab.test.tsx |
| TC-U-3241 | 4 | pass | src/features/cash/cash-flows.test.tsx, src/features/cash/cash-tab.test.tsx |
| TC-U-3242 | 3 | pass | src/features/cash/cash-tab.test.tsx |
| TC-U-3243 | 7 | pass | src/features/cash/cash-dialog.test.tsx, src/features/cash/cash-flows.test.tsx |
| TC-U-3244 | 5 | pass | src/features/cash/cash-dialog.test.tsx, src/features/cash/cash-flows.test.tsx |
| TC-U-3245 | 2 | pass | src/features/cash/cash-delete.test.tsx |
| TC-U-3246 | 1 | pass | src/features/cash/cash-card.test.tsx |
| TC-U-3247 | 2 | pass | src/features/cash/cash-thai.test.tsx |
| TC-U-3250 | 2 | pass | src/features/cash/cash-trade.test.tsx, src/features/cash/trade-cash.test.ts |
| TC-U-3251 | 2 | pass | src/features/cash/cash-trade.test.tsx |
| TC-U-3252 | 1 | pass | src/features/cash/cash-trade.test.tsx |
| TC-U-3253 | 1 | pass | src/features/cash/cash-trade.test.tsx |
| TC-U-3254 | 5 | pass | src/features/cash/cash-first-buy.test.tsx |
| TC-U-3255 | 4 | pass | src/features/cash/cash-delete-refused.test.tsx |
