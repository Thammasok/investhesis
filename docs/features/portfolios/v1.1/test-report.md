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

## Gate numbers (this tree)

- db:start + reset ok; `pnpm test:supabase` 12 files, 132 tests passed; lint 0 errors; typecheck ok; build ok.
- Vitest: domain 322, api 968 (+ timing 9), web 1605 passed + 2 expected fail, e2e-lib 185. All passed.
- Coverage: domain 96.21 % lines (min 95), api all 98.63 % (portfolios 96.87, transactions 99.49, exports 100; min 85),
  web all 96.1 % (portfolios 95.38, transactions 92.12; min 70).
- E2E full run: 1168 passed, 11 failed, 135 skipped, 10 did not run, 33.8 min. All 11 failures are in
  `sl-a11y`, `sl-responsive` and `sr-a11y` (60 s timeouts and a seed fixture timeout) while the machine load average
  was 14-16 from other applications (browsers, a VM). Re-run alone, those three specs passed (123 passed, 34 skipped).
  No `pc-*` test failed.

## Findings (not pinned; owner decision needed)

1. `POST /portfolios/restore` with another investor's live portfolio id answers 500, not 409 (TC-A-2004 asserts only "not 201").
2. TC-C-2003: creating with an empty name and no currency shows only the Name error.
3. The currency field error renders with `role="alert"` (the spec said it would not).
4. The server's mismatch text (`currency_mismatch` problem) is the short "This stock's trades are in a different currency."
5. TC-C-2006: focus after Save in the Edit dialog differs from the test case wording.
6. TC-A-2028 uses the 50-portfolio cap, not the 100 in dataset PC-G.
7. TC-A-2018 confirmed: a stock's currency follows its remaining log; a sold-out log still fixes it; deleting every trade frees it.
8. In Thai, the hidden native `<option>` Radix builds for the trade dialog's Portfolio select keeps the English "Currency not set" (pc-thai allowlists it).
