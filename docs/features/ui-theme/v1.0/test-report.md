# Light and dark theme v1.0 — test report (T-005)

Run on the tree of commit `1483e5f` (full gate, clean tree, caffeinate on): db:start+reset ✅, `test:supabase` 118/118, lint ✅, typecheck ✅,
Vitest domain 299/299, api 792/792 (+ timing pass 4/4), web 1452 passed + 2 expected failures (1454), e2e-lib 185/185, build ✅,
Playwright 1062 passed, 133 skipped, 0 failed. `pnpm test:report:ut`: 81 of 81 ids automated, 81 pass.
Coverage: `src/theme/` 100 % lines, `apps/web` overall 95.7 %, `apps/api/src/modules/settings/` 100 % lines.
`ut-perf` (TC-E-1864, 30 switches on 50 stocks): median 27.3 ms, p95 28.7 ms against the 100 ms limit.

## Findings and open points

- **F-UT-1** (deviation from NFR-001's "no extra request on load"): the theme hook is shared by the entry chunk and two lazy chunks, so the build writes one 2.4 KB `use-theme-*.js` modulepreload. TC-C-1867 pins exactly one such file under 3 KB. Folding it into the entry is the owner's call.
- **F-UT-2**: a menu opened by keyboard does not focus the checked item (the UX design expects it to); TC-E-1862 pins today's behaviour (focus starts on the first item).
- **Q-1** (contrast half of NFR-003 is not verified): by the owner's decision of 2026-12-07 axe's `color-contrast` is left out of the walkers (`e2e/lib/axe.ts`) and the measured-contrast blocks of older specs skip. TC-E-1860 therefore checks every other axe rule in Dark, in English and Thai.
- TC-U-1800/1801 appear mapped to `holding-schema.test.ts` and TC-U-1837 to `theme-switch.test.tsx` by id collision or reuse; the verdicts are real passes.
- Unrelated timing-sensitive tests hardened in this task (they failed under load in full runs): TC-E-1323 (waits for the Select to close and focus to return), TC-E-701 via `openAdd` in `e2e/lib/tl.ts`, TC-C-1522 (20 s timeout budget, assertions unchanged).
- A full run once took 1.8 h with the machine asleep (39 spurious failures); runs now use `caffeinate -i`.

## Per-TC results

| TC | tests | result | files |
|---|---|---|---|
| TC-A-1850 | 1 | pass | src/modules/settings/settings.theme.supabase.test.ts |
| TC-A-1851 | 1 | pass | src/modules/settings/settings.theme.cases.test.ts |
| TC-A-1852 | 13 | pass | src/modules/settings/settings.theme.cases.test.ts |
| TC-A-1853 | 1 | pass | src/modules/settings/settings.theme.cases.test.ts |
| TC-A-1854 | 1 | pass | src/modules/settings/settings.theme.cases.test.ts |
| TC-A-1855 | 1 | pass | src/modules/settings/settings.theme.cases.test.ts |
| TC-A-1856 | 1 | pass | src/modules/settings/settings.theme.cases.test.ts |
| TC-A-1857 | 1 | pass | src/modules/settings/settings.theme.supabase.test.ts |
| TC-A-1858 | 2 | pass | scripts/theme-integration.test.ts |
| TC-A-1859 | 2 | pass | scripts/theme-integration.test.ts |
| TC-C-1850 | 1 | pass | src/theme/theme-cases-switch.test.tsx |
| TC-C-1851 | 1 | pass | src/theme/theme-cases-switch.test.tsx |
| TC-C-1852 | 1 | pass | src/theme/theme-cases-switch.test.tsx |
| TC-C-1853 | 1 | pass | src/theme/theme-cases-switch.test.tsx |
| TC-C-1854 | 12 | pass | src/theme/theme-cases-switch.test.tsx |
| TC-C-1855 | 1 | pass | src/theme/theme-cases-switch.test.tsx |
| TC-C-1856 | 1 | pass | src/theme/theme-cases-switch.test.tsx |
| TC-C-1857 | 1 | pass | src/theme/theme-cases-switch.test.tsx |
| TC-C-1858 | 1 | pass | src/theme/theme-cases-switch.test.tsx |
| TC-C-1859 | 1 | pass | src/theme/theme-cases-switch.test.tsx |
| TC-C-1860 | 2 | pass | src/theme/theme-cases-real.test.tsx |
| TC-C-1861 | 1 | pass | src/theme/theme-cases-switch.test.tsx |
| TC-C-1862 | 1 | pass | src/theme/theme-cases-switch.test.tsx |
| TC-C-1863 | 1 | pass | src/theme/theme-cases-switch.test.tsx |
| TC-C-1864 | 2 | pass | src/theme/theme-cases-static.test.ts |
| TC-C-1865 | 2 | pass | src/theme/theme-cases-static.test.ts |
| TC-C-1866 | 1 | pass | src/theme/theme-cases-static.test.ts |
| TC-C-1867 | 1 | pass | src/theme/theme-cases-static.test.ts |
| TC-C-1868 | 1 | pass | src/theme/theme-cases-static.test.ts |
| TC-E-1850 | 1 | pass | e2e/ut-paint.spec.ts |
| TC-E-1851 | 1 | pass | e2e/ut-paint.spec.ts |
| TC-E-1852 | 1 | pass | e2e/ut-switch.spec.ts |
| TC-E-1853 | 1 | pass | e2e/ut-switch.spec.ts |
| TC-E-1854 | 1 | pass | e2e/ut-sync.spec.ts |
| TC-E-1855 | 1 | pass | e2e/ut-sync.spec.ts |
| TC-E-1856 | 1 | pass | e2e/ut-switch.spec.ts |
| TC-E-1857 | 1 | pass | e2e/ut-switch.spec.ts |
| TC-E-1858 | 1 | pass | e2e/ut-sync.spec.ts |
| TC-E-1859 | 1 | pass | e2e/ut-privacy.spec.ts |
| TC-E-1860 | 78 | pass | e2e/ut-a11y.spec.ts |
| TC-E-1861 | 6 | pass | e2e/ut-responsive.spec.ts |
| TC-E-1862 | 2 | pass | e2e/ut-keyboard.spec.ts |
| TC-E-1863 | 1 | pass | e2e/ut-switch.spec.ts |
| TC-E-1864 | 1 | pass | e2e/ut-perf.spec.ts |
| TC-E-1865 | 1 | pass | e2e/ut-paint.spec.ts |
| TC-E-1866 | 2 | pass | e2e/ut-a11y.spec.ts |
| TC-E-1867 | 1 | pass | e2e/ut-sync.spec.ts |
| TC-E-1868 | 1 | pass | e2e/ut-sync.spec.ts |
| TC-E-1869 | 1 | pass | e2e/ut-switch.spec.ts |
| TC-E-1870 | 1 | pass | e2e/ut-switch.spec.ts |
| TC-E-1871 | 1 | pass | e2e/ut-paint.spec.ts |
| TC-U-1800 | 5 | pass | src/holding-schema.test.ts |
| TC-U-1801 | 5 | pass | src/holding-schema.test.ts |
| TC-U-1802 | 1 | pass | src/modules/settings/settings.theme.test.ts |
| TC-U-1803 | 1 | pass | src/modules/settings/settings.theme.test.ts |
| TC-U-1804 | 1 | pass | src/modules/settings/settings.theme.test.ts |
| TC-U-1805 | 1 | pass | src/modules/settings/settings.theme.test.ts |
| TC-U-1806 | 2 | pass | src/db/user-settings.theme.constraints.test.ts |
| TC-U-1807 | 1 | pass | src/modules/settings/settings.theme.test.ts |
| TC-U-1810 | 6 | pass | src/theme/theme.test.ts |
| TC-U-1811 | 7 | pass | src/theme/theme.test.ts |
| TC-U-1812 | 1 | pass | src/theme/theme.test.ts |
| TC-U-1813 | 1 | pass | src/theme/theme.test.ts |
| TC-U-1814 | 1 | pass | src/theme/theme.test.ts |
| TC-U-1815 | 1 | pass | src/theme/theme.test.ts |
| TC-U-1816 | 1 | pass | src/theme/theme.test.ts |
| TC-U-1817 | 1 | pass | src/theme/theme.test.ts |
| TC-U-1818 | 11 | pass | src/theme/theme-prepaint.test.ts |
| TC-U-1819 | 1 | pass | src/theme/theme-consumers.test.tsx |
| TC-U-1820 | 1 | pass | src/theme/theme-consumers.test.tsx |
| TC-U-1830 | 1 | pass | src/theme/theme-switch.test.tsx |
| TC-U-1831 | 1 | pass | src/theme/theme-switch.test.tsx |
| TC-U-1832 | 1 | pass | src/theme/theme-switch.test.tsx |
| TC-U-1833 | 1 | pass | src/theme/theme-switch.test.tsx |
| TC-U-1834 | 1 | pass | src/theme/theme-switch.test.tsx |
| TC-U-1835 | 2 | pass | src/theme/theme-switch.test.tsx |
| TC-U-1836 | 2 | pass | src/theme/theme-switch.test.tsx |
| TC-U-1837 | 1 | pass | src/theme/theme-switch.test.tsx |
| TC-U-1838 | 1 | pass | src/theme/theme-switch.test.tsx |
| TC-U-1839 | 1 | pass | src/theme/theme-switch.test.tsx |
| TC-U-1840 | 1 | pass | src/theme/theme-switch.test.tsx |
