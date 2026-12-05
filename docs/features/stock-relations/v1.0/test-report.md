---
version: 1.0
status: review
date: 2026-12-05
feature: stock-relations
task: T-010
---

# Test report: Stock Relations v1.0

Results of the Investhesis gate with the pass/fail row per test case id
(`pnpm test:report:unit`, `pnpm test:e2e`, then `pnpm test:report:sr`). Cases are in
[test-cases.md](test-cases.md); the plan is [dev-plan.md](dev-plan.md).

## Gate (HEAD 77dd3b7, clean tree apart from the git-ignored build artefact `packages/domain/tsconfig.tsbuildinfo`)

| Step | Result |
|---|---|
| `pnpm db:start && pnpm db:reset` | pass |
| `pnpm test:supabase` | 104 of 104 |
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | pass |
| `pnpm test` | domain 262, api 676 (+2 in the quiet timing pass), web 1,368 (+2 expected failures from earlier slices), e2e-lib 185: all pass |
| `pnpm test:e2e` | 1,022 passed, 6 skipped (`audit-states`, which runs only with `E2E_AUDIT=1`), 14.3 min |

All 190 case ids of the slice (129 new `TC-A/C/E-15xx` plus the 61 `TC-U-1500..1560`) are automated and pass; no finding is pinned with `test.fail`.

## Findings the automation made, all fixed

- **F-SR-1** axe `list` (serious): the segment heading inside the customers list was `<li role="presentation">`. Now a plain `<li><h4>`.
- **F-SR-2** Thai UI: React Flow's default edge label ("Edge from <node id> to <node id>") is English text. Edges now carry no label (they are `aria-hidden`; the list below the canvas has the facts).
- **F-SR-3** focus: after a paste or link the section heading did not hold focus (a closing dialog still owned it). The panel asks again once the re-read is in, and the heading retries.
- **F-SR-4** latency (NFR-301): restore measured p95 210 ms alone and 350 ms under gate load against 300 ms. The orphan sweep is one set query and restore checks are four batched queries: delete about 120 ms, restore about 75 ms.
- Flaky `TC-C-1513` (two presses on a pending save) fixed in the test.
- Measured: TC-E-1514 draws 300 relations among 60 stocks in a median of about 80 ms, no request.

## Results per case

Automated 190 of 190 ids

| TC | tests | result | files |
|---|---|---|---|
| TC-A-1500 | 10 | pass | src/modules/relations/relations.supabase.test.ts |
| TC-A-1501 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1502 | 1 | pass | scripts/relations-integration.test.ts |
| TC-A-1503 | 1 | pass | scripts/relations-integration.test.ts |
| TC-A-1504 | 1 | pass | scripts/relations-integration.test.ts |
| TC-A-1505 | 4 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1506 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1507 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1508 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1509 | 4 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1510 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1511 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1512 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1513 | 5 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1514 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1515 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1516 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1517 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1518 | 3 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1519 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1520 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1521 | 1 | pass | src/modules/relations/relations.atomicity.test.ts |
| TC-A-1522 | 6 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1523 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1524 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1525 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1526 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1527 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1528 | 2 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1529 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1530 | 3 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1531 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1532 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1533 | 9 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1534 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1535 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1536 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1537 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1538 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1539 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1540 | 1 | pass | src/modules/relations/relations.atomicity.test.ts |
| TC-A-1541 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1542 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1543 | 1 | pass | src/modules/relations/relations.paste.test.ts |
| TC-A-1544 | 4 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1545 | 1 | pass | src/modules/relations/relations.privacy.test.ts |
| TC-A-1546 | 1 | pass | src/modules/relations/relations.timing.test.ts |
| TC-A-1547 | 1 | pass | src/modules/relations/paste.timing.test.ts |
| TC-A-1548 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-A-1549 | 1 | pass | src/modules/relations/relations.cases.test.ts |
| TC-C-1500 | 1 | pass | src/features/relations/relations-cases-section.test.tsx |
| TC-C-1501 | 1 | pass | src/features/relations/relations-cases-section.test.tsx |
| TC-C-1502 | 1 | pass | src/features/relations/relations-cases-section.test.tsx |
| TC-C-1503 | 1 | pass | src/features/relations/relations-cases-section.test.tsx |
| TC-C-1504 | 1 | pass | src/features/relations/relations-cases-section.test.tsx |
| TC-C-1505 | 1 | pass | src/features/relations/relations-cases-section.test.tsx |
| TC-C-1506 | 2 | pass | src/features/relations/relations-cases-section.test.tsx |
| TC-C-1507 | 1 | pass | src/features/relations/relations-cases-section.test.tsx |
| TC-C-1508 | 1 | pass | src/features/relations/relations-cases-dialogs.test.tsx |
| TC-C-1509 | 1 | pass | src/features/relations/relations-cases-dialogs.test.tsx |
| TC-C-1510 | 1 | pass | src/features/relations/relations-cases-dialogs.test.tsx |
| TC-C-1511 | 1 | pass | src/features/relations/relations-cases-dialogs.test.tsx |
| TC-C-1512 | 1 | pass | src/features/relations/relations-cases-dialogs.test.tsx |
| TC-C-1513 | 1 | pass | src/features/relations/relations-cases-dialogs.test.tsx |
| TC-C-1514 | 1 | pass | src/features/relations/relations-cases-dialogs.test.tsx |
| TC-C-1515 | 1 | pass | src/features/relations/relations-cases-dialogs.test.tsx |
| TC-C-1516 | 1 | pass | src/features/relations/relations-cases-dialogs.test.tsx |
| TC-C-1517 | 1 | pass | src/features/relations/relations-cases-dialogs.test.tsx |
| TC-C-1518 | 1 | pass | src/features/relations/relations-cases-dialogs.test.tsx |
| TC-C-1519 | 1 | pass | src/features/relations/relations-cases-dialogs.test.tsx |
| TC-C-1520 | 1 | pass | src/features/relations/relations-cases-dialogs.test.tsx |
| TC-C-1521 | 1 | pass | src/features/relations/relations-cases-section.test.tsx |
| TC-C-1522 | 1 | pass | src/features/relations/relations-cases-dialogs.test.tsx |
| TC-C-1523 | 1 | pass | src/features/relations/relations-cases-section.test.tsx |
| TC-C-1524 | 1 | pass | src/features/relations/relations-cases-paste.test.tsx |
| TC-C-1525 | 2 | pass | src/features/relations/relations-cases-paste.test.tsx |
| TC-C-1526 | 1 | pass | src/features/relations/relations-cases-paste.test.tsx |
| TC-C-1527 | 1 | pass | src/features/relations/relations-cases-paste.test.tsx |
| TC-C-1528 | 1 | pass | src/features/relations/relations-cases-paste.test.tsx |
| TC-C-1529 | 1 | pass | src/features/relations/relations-cases-paste.test.tsx |
| TC-C-1530 | 1 | pass | src/features/relations/relations-cases-paste.test.tsx |
| TC-C-1531 | 1 | pass | src/features/relations/relations-cases-paste.test.tsx |
| TC-C-1532 | 1 | pass | src/features/relations/relations-cases-paste.test.tsx |
| TC-C-1533 | 1 | pass | src/features/relations/relations-cases-thai.test.tsx |
| TC-C-1534 | 1 | pass | src/features/relations/relations-cases-static.test.ts |
| TC-C-1535 | 1 | pass | src/features/relations/relations-cases-section.test.tsx |
| TC-C-1536 | 1 | pass | src/features/relations/relations-cases-static.test.ts |
| TC-C-1537 | 1 | pass | src/features/chains/chains-relations-cases-b.test.tsx |
| TC-C-1538 | 1 | pass | src/features/chains/chains-relations-cases-b.test.tsx |
| TC-C-1539 | 1 | pass | src/features/chains/chains-relations-cases-b.test.tsx |
| TC-C-1540 | 2 | pass | src/features/chains/chains-relations-cases-b.test.tsx |
| TC-C-1541 | 1 | pass | src/features/chains/chains-relations-cases-b.test.tsx |
| TC-C-1542 | 1 | pass | src/features/chains/chains-relations-cases-b.test.tsx |
| TC-C-1543 | 1 | pass | src/features/chains/chains-relations-cases-b.test.tsx |
| TC-C-1544 | 1 | pass | src/features/chains/chains-graph-cases-static.test.tsx |
| TC-C-1545 | 1 | pass | src/features/chains/chains-relations-cases-timing.test.tsx |
| TC-E-1500 | 1 | pass | e2e/sr-entries.spec.ts |
| TC-E-1501 | 1 | pass | e2e/sr-entries.spec.ts |
| TC-E-1502 | 1 | pass | e2e/sr-entries.spec.ts |
| TC-E-1503 | 1 | pass | e2e/sr-entries.spec.ts |
| TC-E-1504 | 1 | pass | e2e/sr-entries.spec.ts |
| TC-E-1505 | 1 | pass | e2e/sr-entries.spec.ts |
| TC-E-1506 | 1 | pass | e2e/sr-entries.spec.ts |
| TC-E-1507 | 1 | pass | e2e/sr-entries.spec.ts |
| TC-E-1508 | 1 | pass | e2e/sr-paste.spec.ts |
| TC-E-1509 | 1 | pass | e2e/sr-paste.spec.ts |
| TC-E-1510 | 1 | pass | e2e/sr-paste.spec.ts |
| TC-E-1511 | 1 | pass | e2e/sr-paste.spec.ts |
| TC-E-1512 | 1 | pass | e2e/sr-chains.spec.ts |
| TC-E-1513 | 1 | pass | e2e/sr-chains.spec.ts |
| TC-E-1514 | 1 | pass | e2e/sr-perf.spec.ts |
| TC-E-1515 | 1 | pass | e2e/sr-chains.spec.ts |
| TC-E-1516 | 1 | pass | e2e/sr-responsive.spec.ts |
| TC-E-1517 | 1 | pass | e2e/sr-responsive.spec.ts |
| TC-E-1518 | 1 | pass | e2e/sr-responsive.spec.ts |
| TC-E-1519 | 52 | pass | e2e/sr-a11y.spec.ts |
| TC-E-1520 | 2 | pass | e2e/sr-a11y.spec.ts |
| TC-E-1521 | 2 | pass | e2e/sr-keyboard.spec.ts |
| TC-E-1522 | 2 | pass | e2e/sr-keyboard.spec.ts |
| TC-E-1523 | 1 | pass | e2e/sr-privacy.spec.ts |
| TC-E-1524 | 1 | pass | e2e/sr-privacy.spec.ts |
| TC-E-1525 | 1 | pass | e2e/sr-privacy.spec.ts |
| TC-E-1526 | 1 | pass | e2e/sr-a11y.spec.ts |
| TC-E-1527 | 1 | pass | e2e/sr-entries.spec.ts |
| TC-E-1528 | 1 | pass | e2e/sr-entries.spec.ts |
| TC-E-1529 | 1 | pass | e2e/sr-privacy.spec.ts |
| TC-E-1530 | 1 | pass | e2e/sr-entries.spec.ts |
| TC-E-1531 | 1 | pass | e2e/sr-entries.spec.ts |
| TC-E-1532 | 1 | pass | e2e/sr-privacy.spec.ts |
| TC-U-1500 | 1 | pass | src/relations.test.ts |
| TC-U-1501 | 1 | pass | src/relations.test.ts |
| TC-U-1502 | 1 | pass | src/relations.test.ts |
| TC-U-1503 | 1 | pass | src/relations.test.ts |
| TC-U-1504 | 1 | pass | src/relations.test.ts |
| TC-U-1505 | 1 | pass | src/relations.test.ts |
| TC-U-1506 | 1 | pass | src/relations.test.ts |
| TC-U-1507 | 1 | pass | src/relations.test.ts |
| TC-U-1508 | 1 | pass | src/relations.test.ts |
| TC-U-1509 | 1 | pass | src/relations.test.ts |
| TC-U-1510 | 1 | pass | src/relations.test.ts |
| TC-U-1511 | 1 | pass | src/relations-paste.test.ts |
| TC-U-1512 | 1 | pass | src/relations-paste.test.ts |
| TC-U-1513 | 1 | pass | src/relations-paste.test.ts |
| TC-U-1514 | 1 | pass | src/relations-paste.test.ts |
| TC-U-1515 | 1 | pass | src/relations-paste.test.ts |
| TC-U-1516 | 1 | pass | src/relations-paste.test.ts |
| TC-U-1517 | 1 | pass | src/relations-paste.test.ts |
| TC-U-1518 | 1 | pass | src/relations-paste.test.ts |
| TC-U-1519 | 1 | pass | src/db/relations.constraints.test.ts |
| TC-U-1520 | 1 | pass | src/db/relations.constraints.test.ts |
| TC-U-1521 | 1 | pass | src/db/relations.constraints.test.ts |
| TC-U-1522 | 1 | pass | src/db/relations.constraints.test.ts |
| TC-U-1523 | 1 | pass | src/db/relations.constraints.test.ts |
| TC-U-1524 | 1 | pass | src/db/relations.constraints.test.ts |
| TC-U-1525 | 1 | pass | src/modules/relations/relations.routes.test.ts |
| TC-U-1526 | 1 | pass | src/modules/relations/relations.routes.test.ts |
| TC-U-1527 | 1 | pass | src/modules/relations/relations.routes.test.ts |
| TC-U-1528 | 1 | pass | src/modules/relations/relations.routes.test.ts |
| TC-U-1529 | 1 | pass | src/modules/relations/relations.routes.test.ts |
| TC-U-1530 | 1 | pass | src/modules/relations/relations.routes.test.ts |
| TC-U-1531 | 1 | pass | src/modules/relations/relations.routes.test.ts |
| TC-U-1532 | 1 | pass | src/modules/relations/relations.routes.test.ts |
| TC-U-1533 | 1 | pass | src/modules/relations/relations.routes.test.ts |
| TC-U-1534 | 1 | pass | src/modules/relations/relations.routes.test.ts |
| TC-U-1535 | 1 | pass | src/modules/relations/relations.routes.test.ts |
| TC-U-1536 | 1 | pass | src/modules/relations/relations.paste.test.ts |
| TC-U-1537 | 1 | pass | src/modules/relations/relations.paste.test.ts |
| TC-U-1538 | 1 | pass | src/modules/relations/relations.paste.test.ts |
| TC-U-1539 | 1 | pass | src/modules/relations/relations.paste.test.ts |
| TC-U-1540 | 1 | pass | src/modules/relations/watch-points.routes.test.ts |
| TC-U-1541 | 4 | pass | src/modules/relations/relations.cases.test.ts |
| TC-U-1542 | 1 | pass | src/features/relations/relations-cases.test.tsx |
| TC-U-1543 | 1 | pass | src/features/relations/relations-cases.test.tsx |
| TC-U-1544 | 1 | pass | src/features/relations/relations-cases.test.tsx |
| TC-U-1545 | 1 | pass | src/features/relations/relations-cases.test.tsx |
| TC-U-1546 | 1 | pass | src/features/relations/relations-cases.test.tsx |
| TC-U-1547 | 1 | pass | src/features/relations/relations-cases.test.tsx |
| TC-U-1548 | 1 | pass | src/features/relations/relations-cases.test.tsx |
| TC-U-1549 | 1 | pass | src/features/relations/relations-cases.test.tsx |
| TC-U-1550 | 1 | pass | src/features/relations/paste-watch-cases.test.tsx |
| TC-U-1551 | 1 | pass | src/features/relations/paste-watch-cases.test.tsx |
| TC-U-1552 | 1 | pass | src/features/relations/paste-watch-cases.test.tsx |
| TC-U-1553 | 1 | pass | src/features/relations/paste-watch-cases.test.tsx |
| TC-U-1554 | 1 | pass | src/features/relations/paste-watch-cases.test.tsx |
| TC-U-1555 | 1 | pass | src/features/chains/graph/chain-graph-model.test.ts |
| TC-U-1556 | 2 | pass | src/features/chains/chains-relations-cases.test.tsx |
| TC-U-1557 | 1 | pass | src/features/chains/chains-relations-cases.test.tsx |
| TC-U-1558 | 1 | pass | src/features/chains/chains-relations-cases.test.tsx |
| TC-U-1559 | 1 | pass | src/features/chains/chains-relations-cases.test.tsx |
| TC-U-1560 | 1 | pass | src/features/chains/chains-relations-cases.test.tsx |
