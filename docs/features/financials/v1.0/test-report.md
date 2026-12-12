# Financials v1.0 - test report (T-010)

Generated from real runs: `pnpm test:report:unit`, a Playwright run of the whole suite on 2026-12-11 and `pnpm test:report:fin`
(`scripts/financials-report.mjs`). Ids automated: 171 of 173 (TC-U 44/44, TC-A 50/50, TC-C 43/43, TC-E 34/36).

## Not automated

- TC-E-2685 (migration through the UI): not automatable in a browser, as TC-E-1339; TC-A-2698 proves the migration on populated data.
- TC-E-2683 (old walkers with four tabs): covered by `st-{tabs,keyboard,responsive,thai,a11y}` and `ST_STATES` (a `financials` state), which carry their own TC-E-27xx ids and so show no 2683 in the table.
- TC-E-2673 shows SKIPPED in the whole-suite run only because the `final` project does not start when another spec fails (the ten 360 px failures below). Run alone it passed: open 152 ms, statement 81 ms, frequency 80 ms, Expand all 178 ms (p95 of 20, limit 200), API read p95 20 ms, three-file preview 10 ms.

## Findings pinned with it.fails / test.fail

| id | where | finding |
|---|---|---|
| F-FIN-1 | TC-A-2671, TC-E-2682 | a JSON syntax error answer has no line and column |
| F-FIN-2 | TC-A-2673 (two) | file period dates are not range-checked (1899-12-31 and tomorrow preview clean; confirm of 1899 is a 500 from the DB CHECK) |
| F-FIN-3 | TC-A-2696 | the DB lets a value join a period and an item of two different stocks of one user |
| F-FIN-4 | TC-A-2689 | an import confirm racing a stock delete answers 500, not 404 |
| F-FIN-5 | TC-C-2653 | an absent figure has no screen-reader "not set" text |
| F-FIN-6 | TC-C-2667 | table caption is "annual income statement", not "Annual income statement, ADBE" |
| F-FIN-7 | TC-C-2667 | the label cell is a `td`, not `th scope="row"` |
| F-FIN-8 | TC-C-2687 | focus is lost after expanding a row (columns remount) |
| F-FIN-9 | TC-C-2675 | the period-limit message does not name the limit |
| F-FIN-10 | TC-C-2672 | Edit opens with focus on the date, not the first item with a value |
| F-FIN-11 | TC-E-2662 | after an import focus ends on `body`, not the Financials heading (jsdom passes) |
| F-FIN-12 | TC-E-2675 | `aria-level` on table rows: axe `aria-conditional-attr` on the three table states x four variants |
| F-FIN-13 | TC-E-2677 | at 768 px with the sidebar open the pinned tree column (288 px) is over half of the box (same cause as F-DT-2) |
| F-FIN-14 | TC-E-2684 | Expand all on 400 items x 120 periods takes about 2.2 s, not under 200 ms |
| F-FIN-15 | TC-E-2680 | the delete confirm title mixes English words ("annual income statement") into Thai |

## Open items for the owner (not fixed here)

1. TC-C-1142 and TC-C-1341: the entry chunk is 134,936 B gzip, 56 B over 134,880 B because of the financials catalogues. Owner decision 2026-12-12: the ceiling is now 135,000 B, and the 60 kB catalogue ceiling is confirmed.
2. The catalogue-size ceiling in `bundles.test.ts` and `build-cases.test.ts` was raised 52 to 60 kB in T-006 ("owner to confirm").
3. Design questions pinned as current behaviour: TTM is replaced as a whole (G-5); "today" is UTC now + 14 h (G-1); a second file in a stock import is ignored; a value equal to the provider's is "unchanged" in the preview but is rewritten as manual (G-4).
4. Regression from the fourth tab (found by the whole-suite run, not fixed): at 360 px the tab list reaches x=366 (past the 360 px viewport) and ten older specs fail their "nothing past the edge" check: `ce-responsive` TC-E-2482, `hc-responsive` TC-E-417 (4), `sr-responsive` TC-E-1516 and 1517, `ss-responsive` TC-E-1652 (320 and 360 px), `tl-responsive` TC-E-714 section-long-entries.

## Deviations from the case wording, pinned as current behaviour

A root JSON array is a 200 with a file error (not 422); `ADBE.BK` is accepted for a US stock (`.BK` is dropped for every market); templates default to income without `statement`; the item limit code is `financial_item_limit`; the multipart field limit is 20; OpenAPI shows no multipart body; menu names include frequency and statement; a CSV needs `label` or `key` as its first header; imported file values are stored as `manual`; the stock CSV has 27 columns (domain `EXPORT_COLUMNS`); repository upsert overwrites, the manual-wins guard is the domain `mergeValues`.

## Import UI changed to follow the stock import (owner request, 2026-12-12)

The import dialog now looks and flows like the stock import: the `File - Review - Done` step indicator (the `imports` catalogue's own strings), a dashed drop zone that takes dropped or picked files (up to 3), files as bordered rows, and a **Done** step with the counts and **Import another** instead of closing at once with a toast. The re-read, the `fin=` switch and the focus on the card heading now happen when the dialog closes (the section remounts on a re-read, which would close an open dialog). TC-U-2643, TC-C-2683, TC-E-2662, 2664..2666 and the privacy import step were updated for the Done step; TC-U-2644 covers the indicator, the drop and Import another. One catalogue key was added (`import.files.drop`). The period dialog's end date is now the shared Date Picker with month and year dropdowns (owner request): tomorrow and pre-1900 dates can no longer be typed, so TC-C-2670 checks an empty date and the year list ending at the current year, and the form rule stays covered by TC-U-2635. The Add period dialog also shows the statement as choice cards, the currency as a dropdown below the period (TC-C-2669 reads it as a combobox) and the fiscal label at full width. Add period is now two steps (owner request): step 1 the period set-up with **Next**, step 2 an info Alert (statement · frequency, period · currency) above the line items, with **Back** and **Add period**; Edit stays one page. A taken or empty date is refused on Next; a server `taken` answer returns to step 1. The add-flow cases (TC-U-2636, TC-C-2670..2675, 2690, TC-E-2661..2665 and the keyboard and privacy add steps) press Next, and TC-C-2676a covers the steps. One catalogue key was added (`dialog.next`). F-FIN-11 (focus after the import, `test.fail` in the browser) is unchanged.

## Results per id

| TC | tests | result | files |
|---|---|---|---|
| TC-A-2650 | 4 | pass | src/modules/financials/financials.cases.test.ts |
| TC-A-2651 | 1 | pass | src/modules/financials/financials.cases.test.ts |
| TC-A-2652 | 1 | pass | src/modules/financials/financials.cases.test.ts |
| TC-A-2653 | 1 | pass | src/modules/financials/financials.cases.test.ts |
| TC-A-2654 | 10 | pass | src/modules/financials/financials.cases.test.ts |
| TC-A-2655 | 1 | pass | src/modules/financials/financials.cases.test.ts |
| TC-A-2656 | 1 | pass | src/modules/financials/financials.cases.test.ts |
| TC-A-2657 | 1 | pass | src/modules/financials/financials.cases.test.ts |
| TC-A-2658 | 1 | pass | src/modules/financials/financials.cases.test.ts |
| TC-A-2659 | 1 | pass | src/modules/financials/financials.cases.test.ts |
| TC-A-2660 | 1 | pass | src/modules/financials/financials.cases.test.ts |
| TC-A-2661 | 1 | pass | src/modules/financials/financials.cases.test.ts |
| TC-A-2662 | 1 | pass | src/modules/financials/financials.cases.test.ts |
| TC-A-2663 | 3 | pass | src/modules/financials/financials.cases.test.ts |
| TC-A-2664 | 1 | pass | src/modules/financials/financials.cases.test.ts |
| TC-A-2665 | 18 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2666 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2667 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2668 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2669 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2670 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2671 | 2 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2672 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2673 | 3 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2674 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2675 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2676 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2677 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2678 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2679 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2680 | 9 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2681 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2682 | 2 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2683 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2684 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2685 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2686 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2687 | 1 | pass | src/modules/financials/financials.import.cases.test.ts |
| TC-A-2688 | 11 | pass | src/modules/financials/financials.atomicity.test.ts |
| TC-A-2689 | 5 | pass | src/modules/financials/financials.atomicity.test.ts |
| TC-A-2690 | 5 | pass | src/modules/financials/financials.contract.test.ts |
| TC-A-2691 | 2 | pass | src/modules/financials/financials.privacy.cases.test.ts |
| TC-A-2692 | 1 | pass | src/modules/financials/financials.supabase.test.ts |
| TC-A-2693 | 9 | pass | src/modules/financials/financials.supabase.test.ts |
| TC-A-2694 | 2 | pass | src/modules/exports/exports.financials.cases.test.ts |
| TC-A-2695 | 1 | pass | src/modules/financials/financials.cases.test.ts |
| TC-A-2696 | 7 | pass | src/db/financials.constraints.test.ts |
| TC-A-2697 | 3 | pass | scripts/financials-integration.test.ts |
| TC-A-2698 | 2 | pass | scripts/financials-integration.test.ts |
| TC-A-2699 | 2 | pass | src/modules/financials/financials.import.timing.test.ts, src/modules/financials/financials.timing.test.ts |
| TC-C-2650 | 5 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2651 | 1 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2652 | 3 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2653 | 5 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2654 | 2 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2655 | 6 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2656 | 2 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2657 | 2 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2658 | 1 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2659 | 6 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2660 | 1 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2661 | 2 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2662 | 1 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2663 | 10 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2664 | 2 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2665 | 1 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2666 | 1 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2667 | 3 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2668 | 15 | pass | src/features/financials/financials-cases-dialogs.test.tsx |
| TC-C-2669 | 2 | pass | src/features/financials/financials-cases-dialogs.test.tsx |
| TC-C-2670 | 3 | pass | src/features/financials/financials-cases-dialogs.test.tsx |
| TC-C-2671 | 1 | pass | src/features/financials/financials-cases-dialogs.test.tsx |
| TC-C-2672 | 2 | pass | src/features/financials/financials-cases-dialogs.test.tsx |
| TC-C-2673 | 2 | pass | src/features/financials/financials-cases-dialogs.test.tsx |
| TC-C-2674 | 1 | pass | src/features/financials/financials-cases-dialogs.test.tsx |
| TC-C-2675 | 3 | pass | src/features/financials/financials-cases-dialogs.test.tsx |
| TC-C-2676 | 7 | pass | src/features/financials/financials-cases-dialogs.test.tsx |
| TC-C-2677 | 2 | pass | src/features/financials/financials-cases-dialogs.test.tsx |
| TC-C-2678 | 2 | pass | src/features/financials/financials-cases-dialogs.test.tsx |
| TC-C-2679 | 1 | pass | src/features/financials/financials-cases-dialogs.test.tsx |
| TC-C-2680 | 7 | pass | src/features/financials/financials-cases-import.test.tsx |
| TC-C-2681 | 1 | pass | src/features/financials/financials-cases-import.test.tsx |
| TC-C-2682 | 2 | pass | src/features/financials/financials-cases-import.test.tsx |
| TC-C-2683 | 2 | pass | src/features/financials/financials-cases-import.test.tsx |
| TC-C-2684 | 3 | pass | src/features/financials/financials-cases-i18n.test.tsx |
| TC-C-2685 | 3 | pass | src/features/financials/financials-cases-i18n.test.tsx |
| TC-C-2686 | 5 | pass | src/features/financials/financials-cases-static.test.tsx |
| TC-C-2687 | 1 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2688 | 1 | pass | src/features/financials/financials-cases-view.test.tsx |
| TC-C-2689 | 2 | pass | src/features/financials/financials-cases-static.test.tsx |
| TC-C-2690 | 1 | pass | src/features/financials/financials-cases-dialogs.test.tsx |
| TC-C-2691 | 1 | pass | src/features/financials/financials-timing.test.tsx |
| TC-C-2692 | 1 | pass | src/features/financials/financials-cases-static.test.tsx |
| TC-E-2650 | 1 | pass | e2e/fin-table.spec.ts |
| TC-E-2651 | 1 | pass | e2e/fin-table.spec.ts |
| TC-E-2652 | 1 | pass | e2e/fin-table.spec.ts |
| TC-E-2653 | 1 | pass | e2e/fin-table.spec.ts |
| TC-E-2654 | 1 | pass | e2e/fin-table.spec.ts |
| TC-E-2655 | 1 | pass | e2e/fin-table.spec.ts |
| TC-E-2656 | 1 | pass | e2e/fin-table.spec.ts |
| TC-E-2657 | 1 | pass | e2e/fin-periods.spec.ts |
| TC-E-2658 | 1 | pass | e2e/fin-periods.spec.ts |
| TC-E-2659 | 1 | pass | e2e/fin-periods.spec.ts |
| TC-E-2660 | 1 | pass | e2e/fin-periods.spec.ts |
| TC-E-2661 | 1 | pass | e2e/fin-periods.spec.ts |
| TC-E-2662 | 2 | pass + expected failure | e2e/fin-import.spec.ts |
| TC-E-2663 | 1 | pass | e2e/fin-import.spec.ts |
| TC-E-2664 | 1 | pass | e2e/fin-import.spec.ts |
| TC-E-2665 | 1 | pass | e2e/fin-import.spec.ts |
| TC-E-2666 | 1 | pass | e2e/fin-import.spec.ts |
| TC-E-2667 | 1 | pass | e2e/fin-import.spec.ts |
| TC-E-2668 | 1 | pass | e2e/fin-privacy.spec.ts |
| TC-E-2669 | 1 | pass | e2e/fin-privacy.spec.ts |
| TC-E-2670 | 1 | pass | e2e/fin-privacy.spec.ts |
| TC-E-2671 | 1 | pass | e2e/fin-privacy.spec.ts |
| TC-E-2672 | 1 | pass | e2e/fin-privacy.spec.ts |
| TC-E-2673 | 2 | SKIPPED | e2e/fin-perf.spec.ts |
| TC-E-2674 | 1 | pass | e2e/fin-periods.spec.ts |
| TC-E-2675 | 36 | pass + expected failure | e2e/fin-a11y.spec.ts |
| TC-E-2676 | 2 | pass | e2e/fin-responsive.spec.ts |
| TC-E-2677 | 3 | pass + expected failure | e2e/fin-responsive.spec.ts |
| TC-E-2678 | 1 | pass | e2e/fin-keyboard.spec.ts |
| TC-E-2679 | 1 | pass | e2e/fin-keyboard.spec.ts |
| TC-E-2680 | 4 | pass + expected failure | e2e/fin-thai.spec.ts |
| TC-E-2681 | 1 | pass | e2e/fin-keyboard.spec.ts |
| TC-E-2682 | 3 | pass + expected failure | e2e/fin-import.spec.ts |
| TC-E-2683 | 0 | NOT AUTOMATED |  |
| TC-E-2684 | 2 | pass + expected failure | e2e/fin-responsive.spec.ts |
| TC-E-2685 | 0 | NOT AUTOMATED |  |
| TC-U-2600 | 2 | pass | src/financials.test.ts |
| TC-U-2601 | 1 | pass | src/financials.test.ts |
| TC-U-2602 | 4 | pass | src/financials.test.ts |
| TC-U-2603 | 1 | pass | src/financials.test.ts |
| TC-U-2604 | 1 | pass | src/financials.test.ts |
| TC-U-2605 | 1 | pass | src/financials.test.ts |
| TC-U-2606 | 2 | pass | src/financials.test.ts |
| TC-U-2607 | 2 | pass | src/financials.test.ts |
| TC-U-2608 | 1 | pass | src/financials.test.ts |
| TC-U-2609 | 1 | pass | src/financials.test.ts |
| TC-U-2610 | 1 | pass | src/financials-file.test.ts |
| TC-U-2611 | 1 | pass | src/financials-file.test.ts |
| TC-U-2612 | 1 | pass | src/financials-file.test.ts |
| TC-U-2613 | 1 | pass | src/financials-file.test.ts |
| TC-U-2614 | 1 | pass | src/financials-file.test.ts |
| TC-U-2615 | 1 | pass | src/financials-file.test.ts |
| TC-U-2616 | 1 | pass | src/modules/financials/financials.routes.test.ts |
| TC-U-2617 | 1 | pass | src/modules/financials/financials.routes.test.ts |
| TC-U-2618 | 1 | pass | src/modules/financials/financials.routes.test.ts |
| TC-U-2619 | 1 | pass | src/modules/financials/financials.routes.test.ts |
| TC-U-2620 | 1 | pass | src/modules/financials/financials.routes.test.ts |
| TC-U-2621 | 1 | pass | src/modules/financials/financials.routes.test.ts |
| TC-U-2622 | 2 | pass | src/modules/financials/financials.privacy.test.ts, src/modules/financials/financials.routes.test.ts |
| TC-U-2623 | 2 | pass | src/modules/financials/financials.import.timing.test.ts, src/modules/financials/financials.import.test.ts |
| TC-U-2624 | 1 | pass | src/modules/financials/financials.import.test.ts |
| TC-U-2625 | 1 | pass | src/modules/financials/financials.import.test.ts |
| TC-U-2626 | 1 | pass | src/modules/financials/financials.import.test.ts |
| TC-U-2627 | 1 | pass | src/modules/financials/financials.import.test.ts |
| TC-U-2628 | 1 | pass | src/modules/financials/financials.import.test.ts |
| TC-U-2629 | 1 | pass | src/modules/exports/exports.financials.test.ts |
| TC-U-2630 | 1 | pass | src/modules/exports/exports.financials.test.ts |
| TC-U-2631 | 1 | pass | src/features/financials/financials-model.test.ts |
| TC-U-2632 | 1 | pass | src/features/financials/financials-model.test.ts |
| TC-U-2633 | 1 | pass | src/features/financials/financials-tab.test.tsx |
| TC-U-2634 | 2 | pass | src/features/financials/financials-model.test.ts, src/features/financials/financials-tab.test.tsx |
| TC-U-2635 | 1 | pass | src/features/financials/financials-tab.test.tsx |
| TC-U-2636 | 3 | pass | src/features/financials/financials-form-model.test.ts, src/features/financials/financials-periods.test.tsx |
| TC-U-2637 | 2 | pass | src/features/financials/financials-form-model.test.ts, src/features/financials/financials-periods.test.tsx |
| TC-U-2638 | 1 | pass | src/features/financials/financials-periods.test.tsx |
| TC-U-2639 | 2 | pass | src/features/financials/financials-periods.test.tsx |
| TC-U-2640 | 1 | pass | src/features/financials/financials-import.test.tsx |
| TC-U-2641 | 1 | pass | src/features/financials/financials-import.test.tsx |
| TC-U-2642 | 1 | pass | src/features/financials/financials-import.test.tsx |
| TC-U-2643 | 1 | pass | src/features/financials/financials-import.test.tsx |
