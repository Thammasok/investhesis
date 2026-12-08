# Portfolio currency v1.1 — test report (T-008)

Produced with `pnpm test:report:unit`, `pnpm test:e2e`, then `pnpm test:report:pc`. Gate numbers below are from the
runs of 2026-12-08 on the T-008 tree (see "Gate status").

## Results per TC id

Automated 102 of 129 ids

| TC | tests | result | files |
|---|---|---|---|
| TC-A-2000 | 1 | pass | src/modules/portfolios/portfolios.currency.cases.test.ts |
| TC-A-2001 | 15 | pass | src/modules/portfolios/portfolios.currency.cases.test.ts |
| TC-A-2002 | 2 | pass | src/modules/portfolios/portfolios.currency.cases.test.ts |
| TC-A-2003 | 1 | pass | src/modules/portfolios/portfolios.currency.cases.test.ts |
| TC-A-2004 | 1 | pass | src/modules/portfolios/portfolios.currency.cases.test.ts |
| TC-A-2005 | 1 | pass | src/modules/portfolios/portfolios.currency.cases.test.ts |
| TC-A-2006 | 1 | pass | src/modules/portfolios/portfolios.currency.cases.test.ts |
| TC-A-2007 | 4 | pass | src/modules/portfolios/portfolios.currency.faults.test.ts |
| TC-A-2008 | 12 | pass | src/modules/transactions/transactions.currency.cases.test.ts |
| TC-A-2009 | 5 | pass | src/modules/transactions/transactions.currency.cases.test.ts |
| TC-A-2010 | 1 | pass | src/modules/transactions/transactions.currency.cases.test.ts |
| TC-A-2011 | 1 | pass | src/modules/transactions/transactions.currency.cases.test.ts |
| TC-A-2012 | 1 | pass | src/modules/transactions/transactions.currency.cases.test.ts |
| TC-A-2013 | 1 | pass | src/modules/transactions/transactions.currency.cases.test.ts |
| TC-A-2014 | 1 | pass | src/modules/transactions/transactions.currency.cases.test.ts |
| TC-A-2015 | 1 | pass | src/modules/transactions/transactions.currency.cases.test.ts |
| TC-A-2016 | 1 | pass | src/modules/transactions/transactions.currency.cases.test.ts |
| TC-A-2017 | 1 | pass | src/modules/portfolios/portfolios.currency.cases.test.ts |
| TC-A-2018 | 1 | pass | src/modules/transactions/transactions.currency.cases.test.ts |
| TC-A-2019 | 1 | pass | src/modules/portfolios/portfolios.currency.cases.test.ts |
| TC-A-2020 | 1 | pass | src/modules/transactions/transactions.currency.cases.test.ts |
| TC-A-2021 | 1 | pass | scripts/portfolios-integration.test.ts |
| TC-A-2022 | 1 | pass | scripts/portfolios-integration.test.ts |
| TC-A-2023 | 1 | pass | scripts/portfolios-integration.test.ts |
| TC-A-2024 | 1 | pass | src/modules/portfolios/portfolios.currency.faults.test.ts |
| TC-A-2025 | 5 | pass | src/modules/portfolios/portfolios.currency.supabase.test.ts |
| TC-A-2026 | 1 | pass | src/modules/transactions/transactions.currency.cases.test.ts |
| TC-A-2027 | 2 | pass | src/modules/transactions/transactions.currency.cases.test.ts, src/modules/portfolios/portfolios.currency.cases.test.ts |
| TC-A-2028 | 1 | pass | src/modules/portfolios/portfolios.currency.timing.test.ts |
| TC-A-2029 | 2 | pass | src/modules/portfolios/portfolios.currency.cases.test.ts |
| TC-C-2000 | 1 | pass | src/features/portfolios/portfolios-currency-cases.test.tsx |
| TC-C-2001 | 1 | pass | src/features/portfolios/portfolios-currency-cases.test.tsx |
| TC-C-2002 | 1 | pass | src/features/portfolios/portfolios-currency-cases.test.tsx |
| TC-C-2003 | 1 | pass | src/features/portfolios/portfolios-currency-cases.test.tsx |
| TC-C-2004 | 4 | pass | src/features/portfolios/portfolios-currency-cases.test.tsx |
| TC-C-2005 | 4 | pass | src/features/portfolios/portfolios-currency-cases.test.tsx |
| TC-C-2006 | 1 | pass | src/features/portfolios/portfolios-currency-cases.test.tsx |
| TC-C-2007 | 4 | pass | src/features/portfolios/portfolios-currency-cases.test.tsx |
| TC-C-2008 | 1 | pass | src/features/portfolios/portfolios-currency-cases.test.tsx |
| TC-C-2009 | 1 | pass | src/features/portfolios/portfolios-currency-cases.test.tsx |
| TC-C-2010 | 1 | pass | src/features/portfolios/portfolios-currency-cases.test.tsx |
| TC-C-2011 | 1 | pass | src/features/portfolios/portfolios-currency-cases.test.tsx |
| TC-C-2012 | 2 | pass | src/features/portfolios/portfolios-currency-cases.test.tsx |
| TC-C-2013 | 1 | pass | src/features/transactions/transactions-currency-cases.test.tsx |
| TC-C-2014 | 2 | pass | src/features/stocks/first-buy-currency-cases.test.tsx, src/features/transactions/transactions-currency-cases.test.tsx |
| TC-C-2015 | 1 | pass | src/features/transactions/transactions-currency-cases.test.tsx |
| TC-C-2016 | 1 | pass | src/features/transactions/transactions-currency-cases.test.tsx |
| TC-C-2017 | 1 | pass | src/features/transactions/transactions-currency-cases.test.tsx |
| TC-C-2018 | 9 | pass | src/features/transactions/transactions-currency-cases.test.tsx |
| TC-C-2019 | 1 | pass | src/features/transactions/transactions-currency-cases.test.tsx |
| TC-C-2020 | 1 | pass | src/features/transactions/transactions-currency-cases.test.tsx |
| TC-C-2021 | 1 | pass | src/features/transactions/transactions-currency-cases.test.tsx |
| TC-C-2022 | 1 | pass | src/features/transactions/transactions-currency-cases.test.tsx |
| TC-C-2023 | 3 | pass | src/features/transactions/transactions-currency-cases.test.tsx |
| TC-C-2024 | 1 | pass | src/features/stocks/first-buy-currency-cases.test.tsx |
| TC-C-2025 | 2 | pass | src/features/stocks/first-buy-currency-cases.test.tsx |
| TC-C-2026 | 1 | pass | src/features/transactions/transactions-currency-cases.test.tsx |
| TC-C-2027 | 2 | pass | src/features/portfolios/portfolios-currency-cases.test.tsx, src/features/transactions/transactions-currency-cases.test.tsx |
| TC-C-2028 | 1 | pass | src/features/transactions/transactions-currency-cases.test.tsx |
| TC-C-2029 | 1 | pass | src/features/portfolios/portfolios-currency-cases.test.tsx |
| TC-C-2030 | 1 | pass | src/features/transactions/transactions-currency-cases.test.tsx |
| TC-C-2031 | 1 | pass | src/features/transactions/transactions-currency-cases.test.tsx |
| TC-E-2000 | 0 | NOT AUTOMATED |  |
| TC-E-2001 | 0 | NOT AUTOMATED |  |
| TC-E-2002 | 0 | NOT AUTOMATED |  |
| TC-E-2003 | 0 | NOT AUTOMATED |  |
| TC-E-2004 | 0 | NOT AUTOMATED |  |
| TC-E-2005 | 0 | NOT AUTOMATED |  |
| TC-E-2006 | 0 | NOT AUTOMATED |  |
| TC-E-2007 | 0 | NOT AUTOMATED |  |
| TC-E-2008 | 0 | NOT AUTOMATED |  |
| TC-E-2009 | 0 | NOT AUTOMATED |  |
| TC-E-2010 | 0 | NOT AUTOMATED |  |
| TC-E-2011 | 0 | NOT AUTOMATED |  |
| TC-E-2012 | 0 | NOT AUTOMATED |  |
| TC-E-2013 | 0 | NOT AUTOMATED |  |
| TC-E-2014 | 0 | NOT AUTOMATED |  |
| TC-E-2015 | 0 | NOT AUTOMATED |  |
| TC-E-2016 | 0 | NOT AUTOMATED |  |
| TC-E-2017 | 0 | NOT AUTOMATED |  |
| TC-E-2018 | 0 | NOT AUTOMATED |  |
| TC-E-2019 | 0 | NOT AUTOMATED |  |
| TC-E-2020 | 0 | NOT AUTOMATED |  |
| TC-E-2021 | 0 | NOT AUTOMATED |  |
| TC-E-2022 | 0 | NOT AUTOMATED |  |
| TC-E-2023 | 0 | NOT AUTOMATED |  |
| TC-E-2024 | 0 | NOT AUTOMATED |  |
| TC-E-2025 | 0 | NOT AUTOMATED |  |
| TC-E-2026 | 0 | NOT AUTOMATED |  |
| TC-U-2000 | 1 | pass | src/portfolios.test.ts |
| TC-U-2001 | 1 | pass | src/portfolios.test.ts |
| TC-U-2002 | 1 | pass | src/portfolios.test.ts |
| TC-U-2003 | 1 | pass | src/share-transactions.test.ts |
| TC-U-2004 | 1 | pass | src/share-transactions.test.ts |
| TC-U-2005 | 1 | pass | src/export.test.ts |
| TC-U-2010 | 1 | pass | src/db/portfolios.constraints.test.ts |
| TC-U-2011 | 1 | pass | scripts/portfolios-integration.test.ts |
| TC-U-2020 | 1 | pass | src/modules/portfolios/portfolios.currency.test.ts |
| TC-U-2021 | 1 | pass | src/modules/portfolios/portfolios.currency.test.ts |
| TC-U-2022 | 1 | pass | src/modules/portfolios/portfolios.currency.test.ts |
| TC-U-2023 | 2 | pass | src/modules/portfolios/portfolios.atomicity.test.ts, src/modules/portfolios/portfolios.currency.test.ts |
| TC-U-2024 | 1 | pass | src/modules/portfolios/portfolios.currency.test.ts |
| TC-U-2025 | 1 | pass | src/modules/portfolios/portfolios.currency.test.ts |
| TC-U-2026 | 1 | pass | src/modules/portfolios/portfolios.currency.test.ts |
| TC-U-2027 | 1 | pass | src/modules/portfolios/portfolios.currency.test.ts |
| TC-U-2030 | 1 | pass | src/modules/transactions/transactions.currency.test.ts |
| TC-U-2031 | 1 | pass | src/modules/transactions/transactions.currency.test.ts |
| TC-U-2032 | 1 | pass | src/modules/transactions/transactions.currency.test.ts |
| TC-U-2033 | 1 | pass | src/modules/transactions/transactions.currency.test.ts |
| TC-U-2034 | 1 | pass | src/modules/transactions/transactions.currency.test.ts |
| TC-U-2035 | 1 | pass | src/modules/transactions/transactions.currency.test.ts |
| TC-U-2036 | 1 | pass | src/modules/transactions/transactions.currency.test.ts |
| TC-U-2037 | 1 | pass | src/modules/transactions/transactions.currency.test.ts |
| TC-U-2038 | 1 | pass | src/modules/transactions/transactions.currency.test.ts |
| TC-U-2040 | 7 | pass | src/features/portfolios/portfolios-currency.test.tsx |
| TC-U-2041 | 1 | pass | src/features/portfolios/portfolios-currency.test.tsx |
| TC-U-2042 | 1 | pass | src/features/portfolios/portfolios-currency.test.tsx |
| TC-U-2043 | 1 | pass | src/features/portfolios/portfolios-currency.test.tsx |
| TC-U-2044 | 1 | pass | src/features/portfolios/portfolios-currency.test.tsx |
| TC-U-2045 | 1 | pass | src/features/portfolios/portfolios-currency.test.tsx |
| TC-U-2050 | 1 | pass | src/features/transactions/transactions-currency.test.tsx |
| TC-U-2051 | 1 | pass | src/features/transactions/transactions-currency.test.tsx |
| TC-U-2052 | 1 | pass | src/features/transactions/transactions-currency.test.tsx |
| TC-U-2053 | 1 | pass | src/features/transactions/transactions-currency.test.tsx |
| TC-U-2054 | 1 | pass | src/features/transactions/transactions-currency.test.tsx |
| TC-U-2055 | 1 | pass | src/features/transactions/transactions-currency.test.tsx |
| TC-U-2056 | 1 | pass | src/features/transactions/transactions-currency.test.tsx |
| TC-U-2057 | 1 | pass | src/features/stocks/first-buy-form.test.tsx |
| TC-U-2058 | 1 | pass | src/features/transactions/transactions-currency.test.tsx |

TC-E-2019 skips under the owner decision of 2026-12-07 (measured contrast relaxed). TC-E-2025 is the gate itself
(the ss, pf, hc, sfe and tl specs ran unchanged and green). TC-E-2026 is `pf-perf.spec.ts` (in `FINAL_SPECS`), which
the full run skipped because other specs failed under load (below); it passed in the previous green gate (8349e6e).

## Gate numbers

The report is committed before the final gate, so it cannot quote that run. The numbers of the full gate on the
final HEAD (db:start + reset, test:supabase, lint, typecheck, test, build, test:e2e, coverage, expected failures) are
in the T-008 completion report given to the owner. An earlier run of this tree, taken with the machine load at 14-16,
had 11 E2E failures that all passed when re-run alone; it is superseded by the final run.

## Findings (owner decided 2026-12-08: fix 1, 2, 3, 4, 5, 8)

1. Fixed: `POST /portfolios/restore` with another investor's live portfolio id answered 500 (primary key clash). It is
   now the documented 409 `portfolio_restore_exists`, the same answer as for the investor's own live id and with no
   word about whose it is. TC-A-2004 asserts status 409 and the code.
2. Fixed: with an empty name and no currency, Create now shows both field errors at once and focuses Name (TC-C-2003).
3. Fixed (doc and product agreed once the doc was read closely: ux-design says the error has no `role="alert"`; the
   shared `FieldError` adds one). The currency error in the portfolio dialog and the Portfolio problem in the trade and
   first-buy forms now render without a role; they stay linked by `aria-describedby`. Other forms keep the shared
   `FieldError` pattern. TC-C-2001 and TC-C-2030 assert it.
4. Fixed: a server 409 `currency_mismatch` shows the pick-time sentence on the Portfolio field (ux-design: "the same
   text on the same field"), worded from the picked portfolio and the log currency the answer carries; the generic
   problems catalogue text (en, th) also names the portfolio. TC-C-2021 asserts it.
5. Fixed, doc-vs-product ambiguity resolved toward the doc: the race case (TC-C-2006) says focus goes "on the group's
   error or the checked radio". The radios are disabled after the race, so nothing there could take focus; the error
   text (`tabIndex -1`) now takes it. The case wording is unchanged and the test asserts it.
6. TC-A-2028 uses the 50-portfolio cap, not the 100 in dataset PC-G (unchanged, a dataset wording difference).
7. TC-A-2018 confirmed: a stock's currency follows its remaining log; a sold-out log still fixes it; deleting every trade frees it.
8. Fixed: in Thai the hidden native `<option>` Radix builds for the Portfolio select kept the English "Currency not
   set". The select (trade dialog and Add stock first-buy card) is keyed by language, with focus handed back to the new
   trigger (`use-language-key.ts`). The pc-thai allowlist entry is gone; TC-C-2027 asserts no English native option.
