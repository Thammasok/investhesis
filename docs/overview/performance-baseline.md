# Performance baseline: what the current design can carry

## Purpose

Every design starts from the limits of the system it changes (owner decision, 2026-12-14). This file
turns the timing figures scattered over the feature test reports into one table per design pattern, so
a new requirement or design can say "this uses the same pattern as X, which measured Y at size Z" and
know where the pattern stops, instead of finding out at the feature gate.

It is a summary, not the source: each row names the test and the report the figure came from.

## How to read the figures

- **Machine:** the owner's Mac, Chromium through Playwright, no CPU throttling, local Supabase in
  Docker. Figures are for comparing patterns, not for promising production times.
- **Alone vs under load:** a spec run alone (`pnpm test:e2e <spec> --no-deps`) is the clean figure.
  Under a full gate the same step was 1.3-1.7x slower (F-SR-4: 210 ms alone, 350 ms under load), and
  jsdom timing tests up to 3x slower when other files ran beside them (TC-U-937: 70-82 ms alone,
  200-243 ms in parallel). This is why the E2E perf specs run in the `final` project and the web
  timing files in `web-timing`, one at a time.
- **Headroom** = (budget - measured) / budget. Under 20 % is thin: the test fails on a busy machine,
  and the next feature that adds work to that page will need a decision (TC-E-923 had to go from
  200 to 300 ms on 2026-12-11; TC-E-718 from 1 s to 1.5 s on 2026-12-10).
- **Desktop noise (2026-12-14):** other apps on the owner's Mac (browsers, WindowServer) take the
  performance cores in bursts, and a slow spell can last minutes; in one the same commit measured
  1.3 s and 226 ms where it measured 0.67 s and 145 ms ten minutes later. Each `final` timing spec
  therefore waits for a quiet CPU (`e2e/lib/quiet.ts`, at most 30 % busy since 2026-12-15, 20 % before) and measures up to three
  rounds (`bestOf`), asserting on the first round within budget. Budgets are unchanged; a real
  slowdown misses all three rounds. Also needed for a clean gate: lid open (clamshell sleep froze a run)
  and, better, the charger in.
- **jsdom figures** guard against regressions only; they say nothing about the real browser.

## Patterns and their measured limits

### 1. Load once, filter / sort / group in the browser, no request on a query change

The core pattern of `/stocks`, `/lists/:id`, `/concentration`, `/chains`, `/portfolios/:id`: the
loader reads everything, the address holds the view, `revalidateOnSubmitOrPathChange` /
`revalidateUnlessQueryOnly` make a query change read nothing, the domain (`applyStockFilters`,
`groupConcentration`, `groupChains`) computes the view.

| What | Size | Measured | Budget | Headroom | Source |
|---|---|---|---|---|---|
| Stock table first render / re-sort | 200 stocks | 94 ms / median 28 ms | 200 ms | large | TC-E-126, stock-lists v1.0 |
| Concentration regroup (scope, lens, measure) | HC-A dataset | p95 40-48 ms | 200 ms | large | holdings-concentration v1.0 |
| Data table sort / page | **1,000 stocks** | p95 164 / 133 ms | 200 ms | **18 % (thin)** | TC-E-2125, data-tables v1.0 |
| CEO filter / Group by | 1,000 stocks | p95 65 / 146 ms | 200 ms | 27 % | TC-E-2487, ceo-style v1.0 |
| Chains regroup (scope, filter, search) | 200 stocks, 20 chains | median 54-83 ms, max 204 ms on a loaded run | 300 ms (was 200) | thin on max | TC-E-923, value-chains v1.0, test-speed v1.0 |
| Managed chains regroup | 200 stocks, 20 chains | p95 40-50 ms | 200 ms | large | TC-E-1332, value-chains v2.0 |
| Portfolio scope switch | 200 stocks | not recorded in the report | 200 ms (median of 10) | ? | TC-E-1926, portfolios v1.0 |
| Overview: shown after its last read | 50 portfolios, 500 held stocks | p95 157 ms (median 91 ms), 10 visits | 200 ms | thin on p95 | TC-E-3194, portfolio-overview v1.0, 2026-12-17 |
| Overview: sort / page / open row of the combined holdings (no request, pattern 1) | 500 rows | p95 59 / 43 / 13 ms, 20 presses after 3 warm-ups (the first sort pays 120 ms once) | 100 ms | thin on sort | TC-E-3194, portfolio-overview v1.0, 2026-12-17 |
| `overviewOf` over 50 portfolios and 500 stocks (pure model, BigInt) | OV-BIG | median 0.9 ms, p95 1.0 ms | 100 ms | large | TC-C-3172, portfolio-overview v1.0, 2026-12-17 |

**Where it stops:** the cost grows with the rows rendered, not with the computation (domain grouping
of 200 stocks is under 15 ms in jsdom, TC-U-937). At 1,000 rows the data table is already at 82 % of
its budget, and that is with pagination (50 rows on screen). A list rendered **without** paging or
windowing hits the wall far earlier: see pattern 4.

**Before reusing it beyond about 1,000 rows** or with heavier cells: plan server-side paging and
filtering, or windowing, and spike it first. Moving filtering to the API changes the address, export
("rows on screen"), every "no request" test and the instant feel of the UI.

### 2. Save, then re-read the whole page (route action + loader revalidation)

Every write goes through a route action; React Router then re-runs the page loaders and React
redraws the page.

| What | Size | Measured | Budget | Source |
|---|---|---|---|---|
| Chain create / edit | 200 chains, 2,000 memberships | median 213 / 232 ms | 500 ms + re-read | TC-E-1333, value-chains v2.0 |
| Chain move / delete | 200 chains, 2,000 memberships | **median 1,953 / 2,009 ms, move p95 2,284 ms (2026-12-14)** | 3 s (was 2.5 s, owner 2026-12-14; wording says 500 ms) | **F-VCM-2 open** |
| Thesis list shown after arrival | 200 entries of 2,000 chars | 1.03 s (2026-12-14) | 1.8 s (was 1.5 s, owner 2026-12-14; moved to `final`) | TC-E-718, thesis-log v1.0 |
| AI providers, first card after opening from the shell | 3 providers | p95 226 ms (2026-12-14) | 1 s | TC-E-2940, ai-providers v1.0 |
| Chain rename, browser to response | 200 stocks | median 6 ms | 500 ms | TC-E-923 |

A save that the server answered always re-reads, even when `navigator.onLine` is false (fixed
2026-12-14 in `3adf484`: the chains page skipped the re-read whenever the browser said it was
offline, so a dropped Wi-Fi left it on stale data although the local API had answered).

**Where it stops:** the network answers in under 25 ms; the time is React redrawing everything the
re-read touched (about 2,000 entries in F-VCM-2). The pattern is fine for a page of a few hundred
elements and breaks around a few thousand. Fixes on the table: memoise or virtualise the cards,
patch the loader data in place (optimistic update) instead of a full re-read.

### 3. Graph and chart canvases (React Flow, Recharts), lazy chunks

| What | Size | Measured | Budget | Source |
|---|---|---|---|---|
| Graph first press (cold chunk) / warm | 200 stocks, 20 chains | 386 / 65 ms | 300 ms | TC-E-1117, value-chains v1.1 |
| Graph pick, scope, filter, search | 200 stocks | median 5-83 ms | 300 ms | TC-E-1117 |
| Pan and zoom a 61-stock chain | 3 s | no long task over 50 ms | none over 50 ms | TC-E-1117 |
| Relation edges | 300 relations, 60 stocks | median about 80 ms | 300 ms | TC-E-1514, stock-relations v1.0 |

**Where it stops:** the cold chunk load is the expensive part (386 ms over a 300 ms bound is allowed
because it is the first press). Not measured above about 60 nodes on one canvas.

### 4. Long lists and trees rendered whole (no windowing)

| What | Size | Measured | Budget | Source |
|---|---|---|---|---|
| `/notes` list after reload | 2,000 notes | 630-730 ms | 1 s | TC-E-2874, stock-notes v1.0 |
| `/notes` pick / search redraw | 2,000 notes (limit 5,000; about 35,000 elements) | **p95 750 / 820 ms** | 300 / 500 ms | **F-NT-4 open** |
| Financials Expand all | 400 items x 120 periods | **about 2.2 s** | 200 ms | **F-FIN-14 open** |
| Financials open, statement, frequency, Expand all | performance set | p95 80-178 ms | 200 ms | TC-E-2673, financials v1.0 |

**Where it stops:** a few thousand mounted elements. Three open findings come from this one cause.
Any new list whose limit is in the thousands needs windowing or paging in its design, not as a fix.

### 5. Whole-app switches (language, theme)

| What | Size | Measured | Budget | Source |
|---|---|---|---|---|
| Language switch | 50 stocks, 30 switches | p95 77 ms, no long task over 79 ms | 200 ms | TC-E-1016, i18n v2.0 |
| Theme switch | 50 stocks, 30 switches | p95 29 ms | 100 ms | TC-E-1864, ui-theme v1.0 |

Large headroom; not measured on a 1,000-row page.

### 6. API latency (Fastify + Drizzle on local Supabase)

Typical single-row writes and reads are a few ms; every module measured so far is far under its
p95 bar of 300-500 ms:

| What | Measured | Budget | Source |
|---|---|---|---|
| Thesis POST / PATCH / DELETE / GET 200 entries | 2.4 / 1.2 / 0.9 / 5.9 ms | 500 ms | thesis-log v1.0 |
| Chain rename 200 stocks / merge 100+100 | p95 3.2 / 1.9 ms | 500 ms | TC-A-924, value-chains v1.0 |
| Managed chain operations | every p95 under 50 ms | 500 ms | TC-A-1350, value-chains v2.0 |
| Financials read from the browser / three-file preview | p95 20 ms / 10 ms | 300 ms / 1 s | TC-E-2673 |
| Relation delete / restore (sweep, batched checks) | about 120 / 75 ms; restore p95 210 ms alone, 350 ms under load | 300 ms | **F-SR-4** |
| Token verification | p95 within 5 ms | 5 ms | TC-A-016, user-auth v1.0 |
| Cash entry POST / trade save with 1,000 trades and 1,000 cash entries in the portfolio (balance rule re-run in memory under the portfolio lock) | p95 20 ms / 22 ms (median 17 / 19) | 500 ms | TC-E-3229, TC-U-3229, portfolio-cash v1.0, 2026-12-16 |
| Cash tab first page after the tab press, 1,000 trades + 1,000 entries (pattern 1: the log is read once, paged in the browser) | p95 102 ms; full reload to first row about 430 ms | 1 s | TC-E-3229, portfolio-cash v1.0, 2026-12-16 |

**Where it stops:** the API is not the bottleneck anywhere yet. The slow ones are multi-step
transactions under an advisory lock (relations restore, imports); batch the queries (as relations
did) rather than one query per entry.

### 7. Bundle budgets

| What | Value | Budget | Source |
|---|---|---|---|
| Entry chunk (gzip) | 134,936 B at financials v1.0, more since (Settings route, `ai` catalogue) | 136,500 B (raised 134,880 -> 135,000 -> 136,500, owner decisions 2026-12-12 and 2026-12-14) | TC-C-1142, TC-C-1341 |
| i18n catalogues (gzip) | 28.3 kB at i18n v2.0 | 60 kB (raised from 52) | TC-C-1041, financials T-006 |
| Data table library in route chunks | - | 15 KB gzip | TC-C-2147 |
| Ring chunk effect | - | entry +2 KB, `portfolio-detail` +5 KB | TC-C-2209 |
| Entry chunk with the overview (gzip) | 136,122 B; catalogues 71,466 B | 136,500 B / 73,728 B | TC-C-3170, portfolio-overview v1.0, 2026-12-17 |

**Where it stops:** both catalogues ship in the entry chunk, so every feature's text grows it; the
budget has been raised three times. A feature with a large catalogue should plan a lazy namespace.
Heavy libraries (React Flow, Recharts, TanStack Table) stay in their own lazy chunk behind an import
fence.

### 8. The test suite itself (gate time)

| What | Figure | Size | Date | Source |
|---|---|---|---|---|
| `pnpm test:e2e`, 4 workers | 28.0 to 28.1 min (target under 30 min, owner decision 2026-12-15) | 2,056 tests, 161 spec files | 2026-12-15 | three green gates at `51c28f7`, `24e3d45`, `d192bd1` |
| Whole gate (7 steps) | 33.5 min | the same | 2026-12-15 | the same runs |
| `pnpm test` (domain, API, web, e2e-lib) | about 2 min 46 s | 4,300 tests | 2026-12-15 | the same runs |
| `pnpm test:e2e` on a charged laptop, 4 workers | 34.8 min with `final` (over the 30 min target; the same run without `final` was 29.0 min on 2026-12-19) | 2,244 tests (2,104 passed, 140 skipped) | 2026-12-19 | AI Providers v1.1 gate at `97d3ac6`, `docs/features/ai-providers/v1.1/test-report.md` |
| Dev secret generator (`node scripts/ai-dev-secret.mjs`), start of `pnpm dev:api` | median 38.9 ms of 10 runs (bare `node` start about 21 ms); budget 100 ms | 3 small file reads, no write when the file exists | 2026-12-19 | TC-A-3010 and the T-001 measurement; dev tooling, no pattern changed |
| Cost of one E2E test | about 2.7 worker-seconds (median test 2.2 s) | | 2026-12-15 | `e2e/.output/report.json` of the run at `d192bd1` |
| Earlier: `pnpm test:e2e` | median 641 to 665 s (old target 700 s, retired) | 840 tests, 57 spec files, about 3.0 worker-seconds a test | 2026-12-03 | `docs/features/test-speed/v1.0/timings.md` |

The run grew with the suite (2.4 times the tests, 2.6 times the time), not per test. The four workers
are busy 96 % of the `parallel` phase (1,360 s); `final` adds 310 s. Where the worker time goes:
a11y walkers 2,304 s (1,133 tests), feature flows 1,727 s (483), responsive walkers 646 s (318),
privacy, keyboard and Thai 338 s (93). The walker tests (one per state and variant) are 1,251 tests
and half of the time; the largest features are i18n (598 s), data tables (451 s) and managed chains
(384 s).

**Limit:** at this cost a feature that adds 100 E2E tests adds about 70 s to the run, so the 30 min
target is reached after roughly 150 more tests. Then the choice is the owner's: fewer walker tests
(for example the Thai variants only on states where Thai text changes layout or contrast), or 6
workers (measured about 10 % faster on 2026-12-03, CPU-bound, more failures). A design that adds
screen states should count the walker tests it adds (states times variants).

**Not a slowdown, but it looks like one:** Low Power Mode made the same run take 47.8 min and five
`final` timing specs miss their budgets (2026-12-15); the test tools now warn about it.

## Open design limits (findings)

| Finding | Pattern | Limit | Fix direction |
|---|---|---|---|
| F-VCM-2 | 2 re-read after save | 200 chains: move or delete 1.9 s | memoise or virtualise cards, patch data in place |
| F-NT-4 | 4 rendered whole | 2,000 notes: redraw 750-820 ms | windowing |
| F-FIN-14 | 4 rendered whole | 400 x 120 tree: Expand all 2.2 s | windowing rows (and columns) |
| F-SR-4 | 6 API transaction | restore 350 ms under load | fewer round trips in restore |
| F-UT-1 | 7 bundle | shared hook writes an extra 2.4 KB preload | move the hook into the entry |
| TC-E-923, TC-E-718 budgets raised | 1, 2 | thin margins on a loaded machine | watch: the next feature on these pages needs a decision |

## Gaps

- TC-E-1926 (portfolio scope) passes but its figure is not written in the report: record it at the
  next run. (TC-E-2940 is recorded above.)
- No pattern is measured on a phone-class CPU (no CPU throttling anywhere).

## How to use this file

**Requirements (NFRs):** state a size with every speed bar ("200 stocks in 20 chains"), take the size
from the feature's own limits, and cite the pattern row it builds on. If the feature raises a limit
(more rows, more chains), say which row's size it goes past.

**System design:** for each screen or endpoint, name the pattern, check the headroom at the feature's
maximum size, and write it in the design's Key Decisions. When the size goes past what was measured,
or the headroom is under 20 %, or an open finding sits on that pattern: spike and measure before
choosing, or choose the next pattern (paging, windowing, in-place update, server-side filtering) in
the design. A design limit found at the feature gate costs a new plan version.

**Feature gate:** after the test report is written, update the rows the feature measured (new figure,
date, source), add new patterns or findings, and move fixed findings out of the open table.

Last updated: 2026-12-19 (from the test reports of stock-lists v1.0 through ai-providers v1.1).
