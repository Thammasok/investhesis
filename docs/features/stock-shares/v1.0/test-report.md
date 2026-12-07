# Test report: Stock Shares v1.0

Gate run on `HEAD` after commit "test(scripts): add the stock shares test report and quick-map entries" (2026-12-07).

| Step | Result |
|---|---|
| `db:start` + `db:reset` | pass |
| `test:supabase` | 114/114 |
| `lint`, `typecheck`, `build` | pass |
| `pnpm test` | domain 289, api 765 + 4 timing, web 1374 (+2 expected fail), scripts/e2e-lib 185: all pass |
| `pnpm test:e2e` | 1024 passed, 51 failed, 6 skipped, 8 did not run (21.6 min) |

## E2E failures

None of the 51 failures is a stock-shares case: `ss-*` (all 100+ tests including the 17 states x 4 variants), `hc-*`, `sfe-export`, `sr-entries` and `vc-chains` pass.
The failures come from the owner's commit `18f0a7f` (thesis entry actions are now an "Actions for" menu, Edit stock opens as a dialog, Add chain dialog), which left these specs stale:
`tl-entries`, `tl-resilience`, `tl-keyboard`, `tl-a11y` (TC-E-712/713), `vcm-forms`, `vcm-keyboard`, `vcm-quality`, `vcm-a11y` (TC-E-1324), `sl-resilience` (TC-E-134), `sl-a11y` (TC-E-124/125), `vc-a11y`, `vc-responsive`, plus contrast and font findings in `i18n-a11y`, `i18n-privacy`, `i18n-switch`, `sr-a11y` (TC-E-1519).
The owner chose to handle these separately; they are not changed here.

## Retired Holdings ids

See the "Retired Holdings ids" table in `test-cases.md`. The retired E2E specs were removed from `hc-holdings`, `hc-keyboard`, `hc-responsive`, `hc-a11y` and `lib/states.ts` (`HC_STATES`); `hc-concentration` TC-E-412, `hc-holdings` TC-E-420/422 and `hc-privacy` TC-E-413/414 were moved to the trade flow.

## Product fixes found by the new specs

- Position card amounts and the mobile trade rows wrapped nothing, so a very large holding overflowed at 360 px (`wrap-anywhere`).
- The stock page grid grew past the viewport at 768 px once a trade table existed (`grid-cols-1`, `min-w-0`).

Backup is version 6 and the CSV has 26 columns.
