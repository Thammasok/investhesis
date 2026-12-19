# Todo

The Orchestrator's index of planned slices. Edit the tables in place; never regenerate this file.

## Slices under development

| Slice | Version | Plan | Status | Gate reached | Updated |
|---|---|---|---|---|---|
| Exchange Rates — daily USD→THB rate from Frankfurter (ECB), daily-or-own rate source in Concentration settings, THB/USD display currency in the account menu | v1.0 | [dev-plan.md](features/exchange-rates/v1.0/dev-plan.md) | todo | Dev plan approved | 2026-12-18 |
| AI Providers dev secret — `pnpm dev:api` makes a git-ignored `AI_KEY_SECRET` once, so Settings › AI works with no .env edit; production unchanged | v1.1 | [dev-plan.md](features/ai-providers/v1.1/dev-plan.md) | done | T-001..T-004 approved 2026-12-19; full gate green on 97d3ac6 | 2026-12-19 |
| Portfolio Overview — total of all portfolios (cost + cash), split by portfolio and by currency/market, combined holdings on /portfolios | v1.0 | [dev-plan.md](features/portfolio-overview/v1.0/dev-plan.md) | done | T-001..T-005 approved 2026-12-17; full gate green on 693bf97 (e2e 2,103 passed, 0 failed) | 2026-12-17 |
| Portfolio Cash — THB and USD cash per portfolio: deposits, withdrawals, conversions at the investor's rate, dividends; buys limited by cash; Cash tab | v1.0 | [dev-plan.md](features/portfolio-cash/v1.0/dev-plan.md) | done | all 8 tasks approved; full gate green at 198c392 (e2e 2021 passed); retrospective actions CASH-R1..R5 pending | 2026-12-16 |
| AI Providers — bring your own key for Claude, OpenAI and Gemini: encrypted keys, connection check, active provider, Settings › AI page | v1.0 | [dev-plan.md](features/ai-providers/v1.0/dev-plan.md) | done | T-001..T-007 approved 2026-12-14; full gate green on 0cc10b2; tagged v0.24.0 | 2026-12-14 |
| Stock Notes — rich-text notes per stock (Tiptap) on the Overview tab and a Notes page with list and detail | v1.0 | [dev-plan.md](features/stock-notes/v1.0/dev-plan.md) | done | T-001..T-008 approved 2026-12-13; owner ran the full gate; budgets raised by the owner (catalogue 72 kB, entry 136,000 B) | 2026-12-13 |
| Stock Detail Tabs — Overview, Transactions and CEO history tabs on the stock page | v1.0 | [dev-plan.md](features/stock-detail-tabs/v1.0/dev-plan.md) | done | T-001..T-004 approved 2026-12-11; full gate green on d43317d | 2026-12-11 |
| Financials — income statement, balance sheet and cash flow per stock (full Yahoo tree, annual, quarterly and TTM), JSON/CSV import (Yahoo fetch in v1.1) | v1.0 | [dev-plan.md](features/financials/v1.0/dev-plan.md) | done | All ten tasks approved by the owner on 2026-12-12 (gate green at 9c4baeb); the entry-chunk ceiling is 135,000 B and the catalogue ceiling 60 kB (owner decisions); release tag and `status: done` front matter wait for the owner's yes | 2026-12-12 |
| CEO Style — yearly CEO history per stock, style lens, filter and Group by | v1.0 | [dev-plan.md](features/ceo-style/v1.0/dev-plan.md) | done | T-001..T-007 approved 2026-12-11; full gate green on d632caf | 2026-12-11 |
| Portfolio Weights Layout — ring on the left, stock list on the right on the Weights tab | v1.4 | [dev-plan.md](features/portfolios/v1.4/dev-plan.md) | done | T-001..T-003 approved 2026-12-11; full gate green on 94ee7a9 | 2026-12-11 |
| Portfolio Detail Tabs — Stocks and Weights tabs on the portfolio page | v1.3 | [dev-plan.md](features/portfolios/v1.3/dev-plan.md) | done | T-001..T-003 done | 2026-12-10 |
| Portfolio Weights Ring and Trade List — Recharts weights ring and every trade of the portfolio on its detail page | v1.2 | [dev-plan.md](features/portfolios/v1.2/dev-plan.md) | done | T-001..T-008 done | 2026-12-10 |
| Data Tables — shared @tanstack/react-table table, sideways scroll, pinned columns; columns menu, pages and more sorts on stocks, holdings and transactions | v1.0 | [dev-plan.md](features/data-tables/v1.0/dev-plan.md) | done | Released as v0.18.0 | 2026-12-09 |
| Portfolio Currency — currency set per portfolio, removed from Add trade | v1.1 | [dev-plan.md](features/portfolios/v1.1/dev-plan.md) | done | T-001..T-008 approved 2026-12-08 | 2026-12-08 |
| Portfolios — named containers of trades, scope, filter and per-portfolio positions | v1.0 | [dev-plan.md](features/portfolios/v1.0/dev-plan.md) | done | Dev plan approved | 2026-12-07 |
| Light and Dark Theme — Light, Dark and System switch | v1.0 | [dev-plan.md](features/ui-theme/v1.0/dev-plan.md) | done | T-001..T-005 approved 2026-12-07 | 2026-12-07 |
| Favorite Stocks — star flag, filter, scope and sidebar entry | v1.0 | [dev-plan.md](features/favorite-stocks/v1.0/dev-plan.md) | done | Dev plan approved | 2026-12-06 |
| Stock Shares — buy and sell transactions per stock | v1.0 | [dev-plan.md](features/stock-shares/v1.0/dev-plan.md) | done | T-001..T-009 approved 2026-12-07 | 2026-12-05 |
| Stock Relations — suppliers, customers and competitors | v1.0 | [dev-plan.md](features/stock-relations/v1.0/dev-plan.md) | done | Dev plan approved | 2026-12-06 |
| Value Chains — Managed chains and membership editing | v2.0 | [dev-plan.md](features/value-chains/v2.0/dev-plan.md) | done | Dev plan approved | 2026-11-30 |
| Faster Test Suite (gate under 10 min) | v1.0 | [dev-plan.md](features/test-speed/v1.0/dev-plan.md) | done | Released as v0.10.0 | 2026-12-04 |
| Thai and English UI (react-i18next) | v2.0 | [dev-plan.md](features/i18n/v2.0/dev-plan.md) | done | Released as v0.8.0 | 2026-11-28 |
| Value Chains — Graph view (React Flow) | v1.1 | [dev-plan.md](features/value-chains/v1.1/dev-plan.md) | done | Dev plan approved | 2026-11-27 |
| Value Chains | v1.0 | [dev-plan.md](features/value-chains/v1.0/dev-plan.md) | done | Released as v0.7.0 | 2026-11-26 |
| Thesis Log | v1.0 | [dev-plan.md](features/thesis-log/v1.0/dev-plan.md) | done | Released as v0.6.0 | 2026-11-25 |
| Search, Filter and Export | v1.0 | [dev-plan.md](features/search-filter-export/v1.0/dev-plan.md) | done | Released as v0.5.0 | 2026-11-24 |
| Holdings and Concentration | v1.0 | [dev-plan.md](features/holdings-concentration/v1.0/dev-plan.md) | done | Released as v0.4.0 | 2026-11-24 |
| User Auth (admin-created accounts, no sign-up) | v1.2 | [dev-plan.md](features/user-auth/v1.2/dev-plan.md) | done | Released as v0.3.0 | 2026-11-23 |
| User Auth (open sign-up) | v1.1 | [dev-plan.md](features/user-auth/v1.1/dev-plan.md) | superseded | Replaced by v1.2 before any task started | 2026-11-23 |
| Stock Lists | v1.0 | [dev-plan.md](features/stock-lists/v1.0/dev-plan.md) | done | Released as v0.2.0 | 2026-11-22 |
| User Auth | v1.0 | [dev-plan.md](features/user-auth/v1.0/dev-plan.md) | done | Released as v0.1.0 | 2026-11-21 |

## Carried work

| Item | From | Notes |
|---|---|---|
| Rewrite `.claude/rules/test-gate.md` command table for Investhesis | Stock Lists v1.0 | Proposed in T-001's review note |
| Fix destructive contrast: delete confirm buttons are not solid in light mode (F-2), dark mode 4.26:1 (F-3), highlighted destructive menu item 4.28:1 (F-4); remove the matching `test.fail` cases when fixed | Stock Lists v1.0 | Pinned in `sl-a11y.spec.ts`; see test-report.md |
| Decide how to stop `TC-C-114` (NFR-003 timing, `stocks-page.test.tsx`) failing under CPU load | Stock Lists v1.0 | Failed once at 209 ms vs 200 ms; passed in 12 re-runs |
| Check F-1 (import wizard focus under StrictMode) against a production build | Stock Lists v1.0 | Probably dev-only |
| Decide on spreadsheet formula escaping in the error CSV and templates | Stock Lists v1.0 | Not escaped, per NFR-009; pinned by TC-A-149 |
| Rewrite or delete the Pacta rule files in `.claude/rules/` | Stock Lists v1.0 | Still open from CLAUDE.md |
| Thesis Log findings: destructive confirm contrast on the entry delete (same as F-2, F-3) and its faint focus ring (F-6); dialog held open until the entries re-read; focus lost after a failed save; query-only change re-sends the entries request; double Undo error toast; advice note hidden while loading. Decide which to fix and which to pin with `test.fail` | Thesis Log v1.0 | Listed in `docs/features/thesis-log/v1.0/test-report.md`; nothing was pinned |
| TC-C-734 (axe in jsdom) needs `vitest-axe`; decide to add it or accept TC-E-712 as the cover | Thesis Log v1.0 | The one case id without a test |
| Thai and English UI findings F-I18N-1..5, pinned with `test.fail` in `docs/features/i18n/v2.0/test-report.md`: `--font-sans` names `Geist` but the family is `Geist Variable` (F-1); i18next types accept a plural key without `count` (F-2); a fresh auth page focuses its h1 so the first Tab skips the language toggle (F-3); the `ไทย` toggle label loads the Thai font on every auth page (F-4); avatar initials in the open account menu fail contrast in both languages (F-5) | Thai and English UI v2.0 | Remove each `test.fail` when its finding is fixed |
| Run E2E against a production build instead of the Vite dev server (test-speed follow-up; would need switchInPlace, dev-server.log scans and global-setup reworked) | Faster Test Suite v1.0 | Owner decision 2026-12-03 relaxed NFR-001/002 instead; the browsers are CPU-bound on the dev server |
| Fix F-VC-4: Back then Forward while /chains re-reads after a rename leaves the old chain name on screen (TC-E-926 pin) | Value Chains v1.0 | Owner decision 2026-12-03: fix right after test-speed v1.0 |
| Fix F-VC-5: the chain menu's close animation returns focus to its button and the rename dialog re-selects the name box, so typed text is lost (TC-E-1110 pin) | Value Chains v1.1 | Owner decision 2026-12-03: fix right after test-speed v1.0; likely one-line fix noted in the report |
| Fix HF-8: changing Group by while /concentration re-reads after saving the rate keeps the old settings until a reload (TC-E-407 pin) | Holdings and Concentration v1.0 | Owner decision 2026-12-03: fix right after test-speed v1.0 |
| Decide F-DT-2: FR-003 pins Name from 640 px but FR-005 caps the pinned area at half the box; at 768-1023 px the open sidebar leaves a 464 px box, so Star + Ticker + Name (296 px) is 64 % of it. Pin Name only from 1024 px, or accept the wider area; remove the `test.fail` of `TC-E-2104 [F-DT-2]` when decided | Data Tables v1.0 | Pinned in `e2e/dt-scroll.spec.ts`; see `docs/features/data-tables/v1.0/test-report.md` |
