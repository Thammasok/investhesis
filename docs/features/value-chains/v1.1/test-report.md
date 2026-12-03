---
version: 1.1
status: review
date: 2026-11-29
task: T-007
---

# Test report: Value Chains, Graph view

Results of the automated cases of [test-cases.md](test-cases.md): the 43 `TC-U-1100..1142` cases of the task contracts and the 83 new `TC-A-1100..1103` (and 1104 from T-008), `TC-C-1100..1146` and `TC-E-1100..1130` cases. The table is the output of `pnpm test:report:vcg` after `pnpm test:report:unit` and `pnpm test:e2e`. **Automation found nine defects (F-1..F-9). T-009 fixed F-3, F-4, F-6, F-7 and F-8 and put their withheld checks back; F-1, F-2, F-5 and F-9 stay open. Per the findings policy the failing part of each open case is withheld from the suite, not pinned with `test.fail`, and listed below for the owner.** A result of "pass (withheld part: F-n)" means every check kept in the suite passes and the named part does not.

## Gate (2026-11-29, local Supabase)

| Step | Result |
|---|---|
| `pnpm db:start && pnpm db:reset` | ok |
| `pnpm test:supabase` | 78 passed |
| `pnpm lint`, `pnpm typecheck` (includes `e2e/`) | clean |
| `pnpm test` | domain 221, api 541, web 1157 (+2 expected failures of earlier reports), all passed on the final test commit |
| `pnpm build` | ok |
| `pnpm test:e2e` (full run before TC-E-1120 was added) | 399 passed (365 before this task + 34 new), 39.6 min |
| `vcg-*` specs, run six times | 34 of 34 three times, then 35 of 35 twice (with TC-E-1120), no failure |
| Coverage (`pnpm --filter @investhesis/web test:coverage`) | `src/features` 97.81 % lines (gate 70 %); `features/chains/graph/` 100 % lines, 99.32 % statements (gate 90 %); see the warning below |

**Coverage warning (resolved in T-009, F-8).** `pnpm test:coverage` failed in two of three full runs on `TC-U-1140` (finding F-8, not a case of this task); the numbers above come from a run that excluded that one test. Without coverage `pnpm test` passed on the final commit.

## Gate of T-009 (2026-11-30, local Supabase, after the fixes)

| Step | Result |
|---|---|
| `pnpm db:start && pnpm db:reset`, `pnpm test:supabase` | ok, 78 passed |
| `pnpm lint`, `pnpm typecheck` | clean |
| `pnpm test` | api 541, web 1160 (+2 expected failures of earlier reports), domain unchanged |
| `pnpm --filter @investhesis/web test:coverage` | passed (thresholds met), no TC-U-1140 failure |
| `pnpm build` | ok |
| `vcg-*` and `i18n-a11y` specs, three times | 51 of 51 each time |
| `pnpm test:e2e` (full) | 400 passed (expected failures with finding ids in the title excluded), 40.0 min |

Two test-only changes were needed on the way: `applyScheme` waits only for animations that end (an endless pulse or spinner hung the thesis log states of TC-E-1009), and TC-E-1116 leaves the Supabase session token (`sb-*-auth-token`) out of its storage scan, because a random JWT contained "850" in one of eight runs.

## Cases per level

| Level | Cases | Automated | Tests (this task) | Where |
|---|---|---|---|---|
| TC-U | 43 | 43 (T-001..T-005, T-008) | not changed | `features/chains/graph/*.test.ts(x)`, `chains-graph-*.test.tsx`, `chains-address.test.ts`, `test/react-flow-shims.test.tsx` |
| TC-A | 5 | 5 (1104 from T-008) | 4 | `apps/api/src/modules/chains/chains.graph.test.ts`, `lib/logger.test.ts` |
| TC-C | 47 | 47 | 69 | `features/chains/chains-graph-cases-{address,figures,canvas,page,nochunk,width,load,static}.test.tsx` |
| TC-E | 31 | 31 | 35 | `e2e/vcg-{draw,interact,rename,data,a11y,network,responsive,perf}.spec.ts` |

## Findings

Fixed by T-009 (fix commits `9130330` for F-3, F-4, F-6, F-8 and `95804d3` for F-7; the tests that failed first are in the same commits): F-3, F-4, F-6, F-7, F-8. Open (owner decides): F-1, F-2, F-5, F-9. The rows of the fixed findings keep their original evidence.

| Id | Severity | Case | Evidence and cause | Withheld check |
|---|---|---|---|---|
| F-6 | High | TC-E-1110, TC-C-1131 | **Fixed (T-009).** Root cause: a navigation, even a query-only one, cancels the fetcher revalidation still running; `saved()` wrote the address as soon as the merge or case-only key was already in the stale `chains`. The page now writes `chain` only when no fetcher is busy. Tests: TC-U-1141 and TC-C-1131 with a slow re-read (120 ms), TC-E-1110 steps 6 and 7. Merging a chain into an existing one from the Graph header leaves the page showing the pre-merge data (list keeps both chains, "AI & Semis" shows 6 stocks) although the POST succeeded and the re-read `GET /stocks` returned the merged rows (checked on the response bodies; Lanes is fine). A case-only rename ("AI & Semis" to "ai & semis") likewise keeps the old spelling in the heading and the address gains `chain=`. Cause: `saved()` sets `pendingChain`; its effect writes the address at once when the key already exists in the stale `chains`, and the `navigate({ search }, { replace })` cancels the in-flight fetcher revalidation (a query-only change does not re-read). The jsdom case TC-U-1141 passes because its stub answers instantly. | merge step and case-only step of TC-E-1110 (text kept in the T-007 notes) |
| F-7 | High (WCAG 2.4.7) | TC-E-1107, TC-E-1112 | **Fixed (T-009).** Added `focus-visible:outline-solid`; measured 19.29:1 light and 17.87:1 dark. Tests: TC-E-1107, TC-E-1112, TC-C-1142 static. Stock node links (and Set position) draw no keyboard focus indicator. `stock-node.tsx` `FOCUS` is `outline-none focus-visible:outline-2 ...`; in Tailwind 4 `outline-none` sets `outline-style: none` and `outline-2` only the width, so Chromium reports `fv: true, outline: 2px none`. Static and axe checks cannot see it. Fix: add `focus-visible:outline-solid`. Controls, attribution and the list link are fine (19:1, 19:1, 7.3:1). | `outline.style !== 'none'` in 1107; the stock link in the focus-ring loop of 1112 |
| F-3 | Medium | TC-C-1131(b), TC-E-1110 | **Fixed (T-009).** The write uses `chainGraphSearch(..., firstKey)`; an old `chain` is dropped. Tests: TC-U-1140, TC-C-1131, TC-E-1110. A rename that leaves the chain first writes `chain=<key>` (`writeAddress({ chain })` has no `firstKey`), against owner decision 2 (first chain is the default, nothing is written). A case-only rename of the first chain changes the address; spec says unchanged. | address check of 1131(b) on the first chain |
| F-4 | Low | TC-C-1133 | **Fixed (T-009).** `saved()` now sets the pending key when the graph is asked for, not only when a chain is drawn. Test: TC-C-1133 (reproduced with the instant stub). Rename with a filter on the old name when nothing remains in view: `chain` keeps the OLD key in the address, because `saved()` tests `graphChain`, which is already null when `onSaved` runs after the re-read. | whole case |
| F-1 | Low | TC-C-1101 rows 7..9 | `view=lanes`, `view=graph&view=lanes`, `view=graph&view=tree` give the note "Unknown view" and Lanes; the case proposed silent acceptance and first value wins (test-cases section 9 item 2). | three rows |
| F-2 | Low | TC-C-1102 rows 4..7 | `chain=AI%20%26%20SEMIS`, a padded key, the title and an empty `chain=` give the not-in-view note; the case proposed folding with `chainKey` and no note for empty (items 3 and 4). | four rows |
| F-5 | Info | TC-C-1142 | Entry chunk 134,880 B gzip before the slice, 132,929 after (the assertion kept). The wider "entry plus Lanes load set" grew 341,519 to 346,199 B (+3,063 B Vite preload helper for the dynamic import, +1,517 B chains chunk): the strict reading of the case fails, the text of item 8 allows the chains chunk to grow. | the load-set comparison |
| F-8 | Medium | `TC-U-1140` (a T-005 test) | **Fixed (T-009).** Same cause as F-6; `pendingChain` is cleared only when the address says the same. TC-U-1140 and 1141 passed 25 of 25 runs under `--coverage`, TC-U-1140 also watches every DOM change for the note. Fails in two of three full web runs under `--coverage` (line 124, "no flash of the not-in-view note"), never alone (0 of 15 with coverage, 0 of 12 under CPU load). Same cause as F-6: the address is written before the re-read has the renamed chain. | none (existing test, left alone) |
| F-9 | Low | TC-E-1120 | Opening `?view=graph&chain=chain%2017` scrolls the window by 256 px: the `ChainList` mount effect `scrollIntoView({ block: 'nearest' })` scrolls every scrollable ancestor. The case says the page does not scroll. | `window.scrollY === 0` |

Not findings: the case "list link focus ring" measured 7.3:1 and 7.8:1 (light, dark), so the expected risk of section 9 item 9 did not occur; "Graph shown pressed on a phone" is announced by the status note and axe passes at 360 px; the 60-stock stage sits at scale 0.2 with 57 % of the stage in the box, as the owner decided.

## Deviations of the automation from the wording of the cases

- Stage heading text is "Integrated (spans every stage)" (catalogue and v1.0 ux-design), not "Integrated", so TC-C-1113, 1116 and 1125 use it. In TC-C-1125 the Integrated order is I2, I1, I3 (held by value, then unvalued, then by ticker), as TC-C-1119 requires.
- The attribution link's href is `https://reactflow.dev/attribution`; TC-E-1116 accepts the host.
- TC-E-1111 and 1112 switch themes through the `.dark` class (`applyTheme`), because the app has no theme control yet.
- axe reports "incomplete" for the text of the stage groups (their stock nodes overlap the box). The walker leaves those nodes out of the "unresolved" list; TC-E-1112 measures them (5.05:1 light, 7.76:1 dark) in the same suite. Real violations are not filtered.
- TC-C-1145 has no stored v1.0 snapshot: it checks the Lanes body structure and that the canvas is never loaded. TC-C-1107's NFD name uses NFKD, since NFD leaves the Thai sara am unchanged.
- TC-E-1107 runs at 1280 x 800 and does not assert that the page never scrolls: the canvas box extends below the fold, so the browser scrolls the page to reveal a focused node.
- TC-E-1129 checks 200 % zoom as a 768 px viewport and 400 % as 320 px.
- The Thai view of the Graph is not part of these cases; no English-leak allowlist was changed (the build scan already allows `reactflow.dev`).

## TC-E-1010 flake (e2e/i18n-a11y.spec.ts:214, dark mode)

Root cause found; fixed in T-009 (commit `033d610`, test-only: `applyScheme` now ends with `await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)))` and two animation frames, as `applyTheme` already did; the assertions of TC-E-1010 are unchanged). The toggle items (`ToggleGroupItem`) have `transition-all` (150 ms). `applyScheme` (`e2e/lib/hc.ts`) decides that the page has "settled" after ten frames with the same `body` background and text colour, but `body` has no transition, so it flips at once and the probe waits only ten animation frames (about 167 ms at 60 Hz, 83 ms at 120 Hz, fewer when frames are coalesced). The toggle is then read while its own colours are still fading. Evidence: after adding `.dark` the pressed item's computed background moves from `oklab(0.967 ...)` through `oklab(0.386 ...)` to `oklch(0.2739 ...)` over 150 ms, and `measureContrast` run in a loop at 2 ms steps read 8.70, 1.63, 2.65, 6.11, 9.62, ... before the settled 14.27. The failing run read 13.84 for English (the last stretch of the fade) against the settled 14.27 for Thai: the Thai path has `pressToggle` first, which gives it more frames. Read after the transition, both languages measure 14.27 (pressed) and 19.06 (unpressed) in all samples taken from 12 ms to 550 ms after `applyScheme`, three runs. It did not fail in the full run of this gate. The fix, as proposed: at the end of `applyScheme` wait for `await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)))` and then two frames (the `applyTheme` helper of `e2e/lib/vcg.ts` already does this and is used by every contrast probe of this slice).

## Measurements logged by the suite

- TC-E-1100: Graph drawn and fitted in about 0.85 s (first load of the chunk included).
- TC-E-1117 (200 stocks in 20 chains, real browser): first press cold 386 ms, warm 65 ms; pick another chain median 39 ms, scope 83 ms, filter 65 ms, search 5 ms, all under the 300 ms bound; no long task over 50 ms while panning and zooming a 61-stock chain for three seconds.
- TC-C-1146 (jsdom, soft bound): pick another chain, median under 300 ms.
- TC-C-1142: entry chunk 132,929 B gzip against a baseline of 134,880 B.

## Results per case

| TC | tests | result | files |
|---|---|---|---|
| TC-A-1100 | 1 | pass | src/modules/chains/chains.graph.test.ts |
| TC-A-1101 | 1 | pass | src/modules/chains/chains.graph.test.ts |
| TC-A-1102 | 1 | pass | src/modules/chains/chains.graph.test.ts |
| TC-A-1103 | 1 | pass | src/modules/chains/chains.graph.test.ts |
| TC-A-1104 | 1 | pass | src/lib/logger.test.ts |
| TC-C-1100 | 19 | pass | src/features/chains/chains-graph-cases-address.test.tsx |
| TC-C-1101 | 7 | pass (withheld part: F-1) | src/features/chains/chains-graph-cases-address.test.tsx |
| TC-C-1102 | 6 | pass (withheld part: F-2) | src/features/chains/chains-graph-cases-address.test.tsx |
| TC-C-1103 | 1 | pass | src/features/chains/chains-graph-cases-address.test.tsx |
| TC-C-1104 | 1 | pass | src/features/chains/chains-graph-cases-address.test.tsx |
| TC-C-1105 | 1 | pass | src/features/chains/chains-graph-cases-address.test.tsx |
| TC-C-1106 | 1 | pass | src/features/chains/chains-graph-cases-address.test.tsx |
| TC-C-1107 | 1 | pass | src/features/chains/chains-graph-cases-address.test.tsx |
| TC-C-1108 | 2 | pass | src/features/chains/chains-graph-cases-figures.test.tsx |
| TC-C-1109 | 1 | pass | src/features/chains/chains-graph-cases-figures.test.tsx |
| TC-C-1110 | 1 | pass | src/features/chains/chains-graph-cases-figures.test.tsx |
| TC-C-1111 | 1 | pass | src/features/chains/chains-graph-cases-figures.test.tsx |
| TC-C-1112 | 1 | pass | src/features/chains/chains-graph-cases-figures.test.tsx |
| TC-C-1113 | 1 | pass | src/features/chains/chains-graph-cases-figures.test.tsx |
| TC-C-1114 | 1 | pass | src/features/chains/chains-graph-cases-figures.test.tsx |
| TC-C-1115 | 1 | pass | src/features/chains/chains-graph-cases-figures.test.tsx |
| TC-C-1116 | 1 | pass | src/features/chains/chains-graph-cases-figures.test.tsx |
| TC-C-1117 | 1 | pass | src/features/chains/chains-graph-cases-figures.test.tsx |
| TC-C-1118 | 1 | pass | src/features/chains/chains-graph-cases-figures.test.tsx |
| TC-C-1119 | 1 | pass | src/features/chains/chains-graph-cases-figures.test.tsx |
| TC-C-1120 | 1 | pass | src/features/chains/chains-graph-cases-figures.test.tsx |
| TC-C-1121 | 1 | pass | src/features/chains/chains-graph-cases-canvas.test.tsx |
| TC-C-1122 | 1 | pass | src/features/chains/chains-graph-cases-canvas.test.tsx |
| TC-C-1123 | 1 | pass | src/features/chains/chains-graph-cases-canvas.test.tsx |
| TC-C-1124 | 2 | pass | src/features/chains/chains-graph-cases-canvas.test.tsx |
| TC-C-1125 | 1 | pass | src/features/chains/chains-graph-cases-canvas.test.tsx |
| TC-C-1126 | 2 | pass | src/features/chains/chains-graph-cases-canvas.test.tsx |
| TC-C-1127 | 1 | pass | src/features/chains/chains-graph-cases-canvas.test.tsx |
| TC-C-1128 | 2 | pass | src/features/chains/chains-graph-cases-canvas.test.tsx |
| TC-C-1129 | 3 | pass | src/features/chains/chains-graph-cases-page.test.tsx |
| TC-C-1130 | 1 | pass | src/features/chains/chains-graph-cases-page.test.tsx |
| TC-C-1131 | 3 | pass | src/features/chains/chains-graph-cases-page.test.tsx |
| TC-C-1132 | 1 | pass | src/features/chains/chains-graph-cases-page.test.tsx |
| TC-C-1133 | 1 | pass | src/features/chains/chains-graph-cases-page.test.tsx |
| TC-C-1134 | 4 | pass | src/features/chains/chains-graph-cases-page.test.tsx |
| TC-C-1135 | 2 | pass | src/features/chains/chains-graph-cases-nochunk.test.tsx |
| TC-C-1136 | 1 | pass | src/features/chains/chains-graph-cases-width.test.tsx |
| TC-C-1137 | 1 | pass | src/features/chains/chains-graph-cases-page.test.tsx |
| TC-C-1138 | 1 | pass | src/features/chains/chains-graph-cases-load.test.tsx |
| TC-C-1139 | 1 | pass | src/features/chains/chains-graph-cases-static.test.tsx |
| TC-C-1140 | 1 | pass | src/features/chains/chains-graph-cases-static.test.tsx |
| TC-C-1141 | 1 | pass | src/features/chains/chains-graph-cases-static.test.tsx |
| TC-C-1142 | 2 | pass (withheld part: F-5) | src/features/chains/chains-graph-cases-static.test.tsx |
| TC-C-1143 | 1 | pass | src/features/chains/chains-graph-cases-page.test.tsx |
| TC-C-1144 | 1 | pass | src/features/chains/chains-graph-cases-page.test.tsx |
| TC-C-1145 | 2 | pass | src/features/chains/chains-graph-cases-nochunk.test.tsx, src/features/chains/chains-graph-cases-page.test.tsx |
| TC-C-1146 | 1 | pass | src/features/chains/chains-graph-cases-page.test.tsx |
| TC-E-1100 | 1 | pass | e2e/vcg-draw.spec.ts |
| TC-E-1101 | 1 | pass | e2e/vcg-draw.spec.ts |
| TC-E-1102 | 1 | pass | e2e/vcg-draw.spec.ts |
| TC-E-1103 | 1 | pass | e2e/vcg-draw.spec.ts |
| TC-E-1104 | 1 | pass | e2e/vcg-draw.spec.ts |
| TC-E-1105 | 1 | pass | e2e/vcg-draw.spec.ts |
| TC-E-1106 | 1 | pass | e2e/vcg-draw.spec.ts |
| TC-E-1107 | 1 | pass | e2e/vcg-interact.spec.ts |
| TC-E-1108 | 1 | pass | e2e/vcg-interact.spec.ts |
| TC-E-1109 | 1 | pass | e2e/vcg-interact.spec.ts |
| TC-E-1110 | 2 | pass + expected failure (F-VC-5, see the value-chains v1.0 report) | e2e/vcg-rename.spec.ts |
| TC-E-1111 | 2 | pass | e2e/vcg-a11y.spec.ts |
| TC-E-1112 | 2 | pass | e2e/vcg-a11y.spec.ts |
| TC-E-1113 | 1 | pass | e2e/vcg-a11y.spec.ts |
| TC-E-1114 | 2 | pass | e2e/vcg-interact.spec.ts |
| TC-E-1115 | 1 | pass | e2e/vcg-network.spec.ts |
| TC-E-1116 | 1 | pass | e2e/vcg-network.spec.ts |
| TC-E-1117 | 1 | pass | e2e/vcg-perf.spec.ts |
| TC-E-1118 | 2 | pass | e2e/vcg-responsive.spec.ts |
| TC-E-1119 | 1 | pass | e2e/vcg-responsive.spec.ts |
| TC-E-1120 | 1 | pass (withheld part: F-9) | e2e/vcg-responsive.spec.ts |
| TC-E-1121 | 1 | pass | e2e/vcg-interact.spec.ts |
| TC-E-1122 | 1 | pass | e2e/vcg-network.spec.ts |
| TC-E-1123 | 1 | pass | e2e/vcg-data.spec.ts |
| TC-E-1124 | 1 | pass | e2e/vcg-data.spec.ts |
| TC-E-1125 | 1 | pass | e2e/vcg-responsive.spec.ts |
| TC-E-1126 | 1 | pass | e2e/vcg-data.spec.ts |
| TC-E-1127 | 1 | pass | e2e/vcg-network.spec.ts |
| TC-E-1128 | 1 | pass | e2e/vcg-rename.spec.ts |
| TC-E-1129 | 1 | pass | e2e/vcg-responsive.spec.ts |
| TC-E-1130 | 1 | pass | e2e/vcg-network.spec.ts |
| TC-U-1100 | 1 | pass | test/react-flow-shims.test.tsx |
| TC-U-1101 | 1 | pass | test/react-flow-shims.test.tsx |
| TC-U-1102 | 2 | pass | src/features/chains/graph/graph-static.test.ts |
| TC-U-1103 | 1 | pass | src/features/chains/graph/graph-static.test.ts |
| TC-U-1104 | 1 | pass | src/features/chains/chains-address.test.ts |
| TC-U-1105 | 1 | pass | src/features/chains/chains-address.test.ts |
| TC-U-1106 | 1 | pass | src/features/chains/chains-address.test.ts |
| TC-U-1107 | 1 | pass | src/features/chains/chains-address.test.ts |
| TC-U-1108 | 1 | pass | src/features/chains/chains-address.test.ts |
| TC-U-1109 | 1 | pass | src/features/chains/chains-address.test.ts |
| TC-U-1110 | 1 | pass | src/features/chains/chains-address.test.ts |
| TC-U-1111 | 1 | pass | src/features/chains/chains-address.test.ts |
| TC-U-1112 | 1 | pass | src/features/chains/graph/chain-graph-model.test.ts |
| TC-U-1113 | 1 | pass | src/features/chains/graph/chain-graph-model.test.ts |
| TC-U-1114 | 1 | pass | src/features/chains/graph/chain-graph-model.test.ts |
| TC-U-1115 | 1 | pass | src/features/chains/graph/chain-graph-model.test.ts |
| TC-U-1116 | 1 | pass | src/features/chains/graph/chain-graph-model.test.ts |
| TC-U-1117 | 1 | pass | src/features/chains/graph/chain-graph-model.test.ts |
| TC-U-1118 | 1 | pass | src/features/chains/graph/chain-graph-model.test.ts |
| TC-U-1119 | 1 | pass | src/features/chains/graph/chain-graph-model.test.ts |
| TC-U-1120 | 1 | pass | src/features/chains/graph/chain-graph-model.test.ts |
| TC-U-1121 | 1 | pass | src/features/chains/graph/chain-graph-model.test.ts |
| TC-U-1122 | 1 | pass | src/features/chains/graph/chain-graph.test.tsx |
| TC-U-1123 | 1 | pass | src/features/chains/graph/chain-graph.test.tsx |
| TC-U-1124 | 1 | pass | src/features/chains/graph/chain-graph.test.tsx |
| TC-U-1125 | 1 | pass | src/features/chains/graph/chain-graph.test.tsx |
| TC-U-1126 | 1 | pass | src/features/chains/graph/chain-graph.test.tsx |
| TC-U-1127 | 1 | pass | src/features/chains/graph/chain-graph.test.tsx |
| TC-U-1128 | 1 | pass | src/features/chains/graph/chain-graph.test.tsx |
| TC-U-1129 | 2 | pass | src/features/chains/graph/chain-graph.test.tsx |
| TC-U-1130 | 1 | pass | src/features/chains/graph/chain-graph.test.tsx |
| TC-U-1131 | 1 | pass | src/features/chains/chains-graph-page.test.tsx |
| TC-U-1132 | 1 | pass | src/features/chains/chains-graph-page.test.tsx |
| TC-U-1133 | 1 | pass | src/features/chains/chains-graph-page.test.tsx |
| TC-U-1134 | 1 | pass | src/features/chains/chains-graph-page.test.tsx |
| TC-U-1135 | 1 | pass | src/features/chains/chains-graph-page.test.tsx |
| TC-U-1136 | 1 | pass | src/features/chains/chains-graph-page.test.tsx |
| TC-U-1137 | 1 | pass | src/features/chains/chains-graph-phone.test.tsx |
| TC-U-1138 | 1 | pass | src/features/chains/chains-graph-load.test.tsx |
| TC-U-1139 | 1 | pass | src/features/chains/chains-graph-load-lanes.test.tsx |
| TC-U-1140 | 1 | pass | src/features/chains/chains-graph-page.test.tsx |
| TC-U-1141 | 1 | pass | src/features/chains/chains-graph-page.test.tsx |
| TC-U-1142 | 1 | pass | src/features/chains/chains-graph-page.test.tsx |
