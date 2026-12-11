---
version: 1.4
status: active
date: 2026-12-10
requires: ../v1.3/dev-plan.md
---

# Development Plan: Portfolio Weights Layout (ring left, stock list right)

Owner request, 2026-12-10: on the **Weights** tab of `/portfolios/:id`, put the ring chart on the left and the stock list
(the legend) on the right. This is a small UI slice with no requirements or design document of its own: the rules are below.
It builds on [v1.2](../v1.2/dev-plan.md) (the ring card) and [v1.3](../v1.3/dev-plan.md) (the tabs).

Today the card (`features/portfolios/components/portfolio-ring-card.tsx`) puts the ring beside the list only from 640 px to
1023 px; from 1024 px (`lg`) it stacks them again (`lg:flex-col`), a leftover from v1.2 when the card shared a grid row with
the Trades card (removed on 2026-12-10). The left-out note is a third flex item, so between 640 and 1023 px it becomes a
narrow third column.

Every task follows `.claude/rules/test-gate.md` (develop, full gate, commit, `review`). Test ids use the `TC-?-25xx` range;
E2E specs are named `pwl-*`.

## Rules

- **R-1** Once the card content is at least 36rem (576 px) wide, the ring is on the left and the stock list on the right,
  in one row, top-aligned; a narrower card puts the ring on top and the list below it. The breakpoint is the card's own
  width (a container query), not the screen's: owner decision 2026-12-11, after T-002 measured a 192 px list (names cut
  short, every weight wrapping) at 768 px with the sidebar open under the first rule ("from 640 px up"). A weight never
  wraps onto a second line.
- **R-2** The ring keeps its size (224 px, 256 px from `lg`) and never shrinks; the list takes the rest of the row
  (`flex-1 min-w-0`), its names still truncate and the weights stay right-aligned.
- **R-3** Reading and tab order do not change: the figure comes first in the DOM, then the list, so the visual order
  left-to-right matches the order a keyboard or screen reader meets.
- **R-4** The left-out note ("N stocks are left out ...") spans the full card width below the row, never a third column.
- **R-5** The loading skeleton and the failed-chunk alert (Try again) take the ring's place on the left; the list on the right
  still shows and works (as today).
- **R-6** No other change: list content, order, Other disclosure, active slice/entry highlight and centre readout, texts (no
  catalogue key added or changed), colours, data and requests stay as they are. The ring chunk stays lazy (v1.2 TC-C-2209
  bounds hold).
- **R-7** No sideways page scroll at 360, 768 (sidebar open, 464 px content box) and 1280 px; axe-clean in light, dark, Thai
  light and Thai dark.

## Summary

- **Total tasks**: 3
- **Critical path**: T-001 → T-002 → T-003

## Tasks

### T-001 — Web: ring left, list right

```yaml
- title: Ring on the left, stock list on the right on the Weights tab
- description: >
  In apps/web/src/features/portfolios/components/portfolio-ring-card.tsx: wrap the figure and the list in one row
  (`flex flex-col items-center gap-4 sm:flex-row sm:items-start`, no `lg:flex-col`), give the list `flex-1 min-w-0`, and put
  the left-out note after that row so it spans the card (R-4). Drop the v1.2 leftover `lg:col-span-2` on the Card if no grid
  is around it any more. The empty and nothing-held cards are unchanged. Update existing tests that pinned the old structure.
  Covers R-1..R-6.
- agent: react-vite-developer
- depends_on: []
- status: done
- size: S
- gate: full gate green on 4f53e73 + T-001 (2026-12-11 09:01-09:26); unrelated test fixes 1b9f2e2, 1c73438, 3ee0584, 6f310d3, d1abc69, 4f53e73
```

#### Acceptance criteria

- [x] Side by side once the card content is 36rem wide, stacked below (classes pinned by TC-U-2501; measured in a browser by T-002: TC-E-2500, TC-E-2501)
- [x] The figure precedes the list in the DOM; the note is outside the ring/list row
- [x] No catalogue, data or request change; the existing portfolios and ring tests pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2500
    scenario: the ring and the list share one row container, figure first
    given: a portfolio of PW-A holding 10 stocks, Weights tab shown
    when: the ring card renders
    then: the figure and the legend list are children of the same row element, the figure before the list
    test_data:
      input: /portfolios/<Dime>?tab=weights
      expected: row.children = [figure, ol]
  - id: TC-U-2501
    scenario: the row is a column until the card content is 36rem wide and a row from there, with no screen breakpoint
    given: the ring card rendered
    when: the row element's class list is read
    then: its parent (the card content) is an @container; it has flex-col and @xl:flex-row and no sm/md/lg flex-row or
      flex-col; the list has flex-1 and min-w-0
    test_data:
      input: row.parentElement.className, row.className, list.className
      expected: parent contains '@container'; row contains '@xl:flex-row'; list contains 'flex-1 min-w-0'
  - id: TC-U-2502
    scenario: the left-out note sits below the row, not inside it
    given: a portfolio with a USD holding and no saved rate (one stock left out)
    when: the ring card renders
    then: the note is a sibling after the row, not a child of it
    test_data:
      input: PW-A Dime with no usdThbRate
      expected: note.parentElement !== row; row.nextElementSibling contains the note
  - id: TC-U-2503
    scenario: a failed ring chunk keeps the list on the right
    given: loadRing rejects
    when: the Weights tab is shown
    then: the alert with Try again is inside the figure (left slot) and every legend link is still in the list
    test_data:
      input: mocked ./ring/load-ring rejecting once
      expected: figure contains alert; list has one link per shown slice
```

**Notes** — Pure layout change; no new component. Keep `figure` sizes (`size-56 lg:size-64 shrink-0`).

### T-002 — Automate tests: weights layout

```yaml
- title: E2E layout, a11y and responsive checks for the weights row
- description: >
  E2E spec `pwl-layout.spec.ts` (reuse `seedPwA`, `openPw`, `ringCard` from e2e/lib/pw.ts). Measure the figure and the list
  boxes at several widths; extend `pw-responsive` TC-E-2209 only where its asserts move. Add `pwl-*` to e2e/quick-map.json
  for features/portfolios/ and the tests to the v1.4 test report script (`pnpm test:report:pwl`,
  scripts/portfolio-weights-layout-report.mjs).
- agent: software-tester-automation
- depends_on: [T-001]
- status: review
- size: S
- gate: full gate green on 059f9c3 + T-002 (2026-12-11 10:18-10:43, e2e 1553 passed)
```

#### Acceptance criteria

- [x] All TC-E-25xx below automated and passing in the `parallel` project
- [x] Report script prints a pass/fail row per TC id

#### Test cases

```yaml
e2e:
  - id: TC-E-2500
    scenario: ring left, list right when the card has room
    given: PW-A, Dime, ?tab=weights
    when: viewport 768 px with the sidebar closed, and 1024, 1280 and 1440 px with it open
    then: figure.right <= list.left and figure.top ≈ list.top (±4 px); the list is wider than 200 px
  - id: TC-E-2501
    scenario: stacked when the card is narrow
    given: the same page
    when: viewport 360 px, and 768 px with the sidebar open
    then: figure.bottom <= list.top; no sideways page scroll; no weight wraps onto a second line
  - id: TC-E-2502
    scenario: the note spans the card below the row
    given: Dime with a USD holding and no rate
    when: viewport 1280 px
    then: note.top >= max(figure.bottom, list.bottom) and note.width ≥ 90 % of the card content width
  - id: TC-E-2503
    scenario: keyboard order unchanged
    given: 1280 px, focus on the Weights tab
    when: Tab is pressed through the panel
    then: focus reaches the legend links in list order (the chart has no tab stop)
  - id: TC-E-2504
    scenario: axe on the Weights tab in four variants
    given: light, dark, Thai light, Thai dark at 1280 px, Other open and closed
    when: axe runs on the page
    then: no violations (color-contrast per the ui-theme owner decision in e2e/lib/axe.ts)
```

### T-003 — Gate report and docs

```yaml
- title: Test report for v1.4
- description: >
  Run the full gate on a clean tree, write docs/features/portfolios/v1.4/test-report.md from the real numbers (the per-case
  table from `pnpm test:report:pwl`), update the CLAUDE.md portfolios v1.2/v1.3 bullet for the new layout and the
  docs/todo.md row, and post the feature gate report.
- agent: software-tester-execution
- depends_on: [T-002]
- status: backlog
- size: S
```

## Status Legend

| Status | Changed By | Meaning |
|--------|-----------|---------|
| `backlog` | Orchestrator | Ready, waiting to be picked up |
| `doing` | Orchestrator / Agent | Agent actively working |
| `blocked` | Agent | Stuck, needs human intervention |
| `test` | Agent | Dev done, needs testing |
| `review` | Agent / Tester | Human must review before advancing |
| `done` | Human | Approved and complete |
