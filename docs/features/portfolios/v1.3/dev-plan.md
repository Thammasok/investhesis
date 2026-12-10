---
version: 1.3
status: active
date: 2026-12-10
requires: ../v1.2/dev-plan.md
---

# Development Plan: Portfolio Detail Tabs (Stocks and Weights)

Owner request, 2026-12-10: split `/portfolios/:id` into two tabs, **Stocks** (the holdings table) and **Weights** (the ring
card). Decided with the owner: the search box and the Filters button are **hidden** on the Weights tab (the ring ignores
them); the plan lives in its own folder. This is a small UI slice with no requirements or design document of its own: the
rules are below. It builds on [v1.2](../v1.2/dev-plan.md) (the ring, and the removal of the Trades card).

Every task follows `.claude/rules/test-gate.md` (develop, full gate, commit, `review`). Test ids use the `TC-?-23xx` range;
E2E specs are named `pt-*`.

## Rules

- **R-1** A portfolio that holds a stock shows two tabs, **Stocks** and **Weights**, between the page header and the content.
  A portfolio with nothing held shows no tabs, only the empty card (as today).
- **R-2** Stocks is the default tab and shows the search box, the Filters button, the result line, the notes and the holdings
  table, exactly as today. Weights shows the ring card only: no search, no filters, no table.
- **R-3** The active tab is in the address as `tab=weights` (Stocks is the default and is not written), written with
  `replace`. Any other value is a bad value: Stocks shows, with the usual one-line address note, and the address is not
  rewritten. Unknown parameters are ignored.
- **R-4** Search, filters, sort and page stay in the address across a tab switch (the Stocks tab shows them again) and a switch
  sends no request.
- **R-5** Accessibility: shadcn `Tabs` (Radix): `tablist` named by a catalogue text, arrow keys and Home/End move between
  tabs, the panel is labelled by its tab, focus stays on the tab after a switch, axe-clean in light, dark, Thai light and Thai
  dark, and no page overflow at 360 px.
- **R-6** Every text comes from the `portfolios` catalogue (en and th); numbers and data are unchanged.
- **R-7** The ring chunk stays lazy: it is not fetched until the Weights tab is first shown (the `portfolio-detail` and entry
  chunk bounds of v1.2 TC-C-2209 still hold).

## Summary

- **Total tasks**: 3
- **Critical path**: T-001 → T-002 → T-003

## Tasks

### T-001 — Web: the tabs on the portfolio page

```yaml
- title: Stocks and Weights tabs on /portfolios/:id
- description: >
  In apps/web, views/portfolio-detail.tsx and features/portfolios/: add the shadcn Tabs component if it is missing
  (`pnpm dlx shadcn@latest add tabs`, then the `@/lib/utils` import fix). Add a pure `readPortfolioTab(params)` and
  `tabSearch(params, tab)` beside the address helpers (default `stocks`, bad value -> note `portfolios:notes.badTab`, not
  written back). The page renders the tabs when rows.length > 0; the Weights panel (PortfolioPanel) is the Weights tab's
  content and mounts only when that tab is shown (R-7); the toolbar, notes, no-rate alert and holdings table are the Stocks
  tab's content. `tab` joins KEEP so search and filters carry it, and a tab write keeps every other parameter. Catalogue
  keys (en, th): tabs label, Stocks, Weights, badTab note. Update TC-U-2250/2251/2252 and TC-C-1903..1907 where the layout
  moved. Covers R-1..R-7.
- agent: react-vite-developer
- depends_on: []
- status: backlog
- tests:
  - TC-U-2300 readPortfolioTab: default, weights, bad values, case, repeated param, unknown params ignored
  - TC-U-2301 two tabs with a held stock, none when nothing is held; Stocks selected by default
  - TC-U-2302 choosing Weights writes tab=weights with replace and keeps q, sort and page; choosing Stocks removes it; no request
  - TC-U-2303 the toolbar and table are not in the page on Weights, and are back with their text, filters and sort on Stocks
  - TC-U-2304 a bad tab shows Stocks and one note, the address is not rewritten
  - TC-U-2305 the ring chunk is not requested until Weights is shown
  - TC-U-2306 en and th catalogues hold the same new keys; no English text in Thai
```

### T-002 — Automate tests: portfolio detail tabs

```yaml
- title: E2E, a11y, responsive and keyboard for the tabs
- description: >
  E2E specs `pt-{tabs,a11y,responsive,keyboard,thai}.spec.ts` with `e2e/lib/pt.ts` (reuse `seedPwA`); `PT_STATES` x four
  variants (Stocks, Weights, Weights with Other open, sold-out/empty with no tabs, bad tab). Move the pw-* specs that open
  `/portfolios/:id` and look at the ring to `?tab=weights`, and the dt-* and pf-* specs that look at the holdings keep the
  default tab. Add `pt-*` to e2e/quick-map.json for features/portfolios/, a `test:report:pt` script
  (scripts/portfolio-tabs-report.mjs) and the CLAUDE.md bullet.
- agent: software-tester-automation
- depends_on: [T-001]
- status: backlog
- tests:
  - TC-E-2300 tabs by mouse and address: default, deep link, reload and back keep the tab, no request on a switch
  - TC-E-2301 hidden search and filters on Weights, restored on Stocks with their values
  - TC-E-2302 keyboard only: arrows, Home, End, focus stays on the tab, Tab reaches the panel
  - TC-E-2303 axe on every PT state in four variants
  - TC-E-2304 360, 768 and 1280 px: no sideways scroll, tabs reachable
  - TC-E-2305 Thai path: tab labels in Thai, no English text
  - TC-E-2306 the ring chunk is fetched only when Weights is first shown
```

### T-003 — Gate report and docs

```yaml
- title: Test report for v1.3
- description: >
  Run the full gate on a clean tree, write docs/features/portfolios/v1.3/test-report.md from the real numbers (the
  per-case table from `pnpm test:report:pt`), update the v1.2 CLAUDE.md bullet for the tabbed layout and the docs/todo.md
  row, and post the feature gate report.
- agent: software-tester-execution
- depends_on: [T-002]
- status: backlog
```
