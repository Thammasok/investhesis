---
version: 2.0
status: review
date: 2026-11-28
task: T-008
---

# Test report: Thai and English UI

Results of the automated cases of [test-cases.md](test-cases.md): the 87 designed `TC-A/C/E-10xx` cases and the 51 `TC-U-10xx` cases of the task contracts (138 ids, all automated). The table at the end is the output of `pnpm test:report:i18n` after `pnpm test:report:unit` and the full `pnpm test:e2e`.

## Gate (2026-11-28, local Supabase, commit after the last test change)

| Step | Result |
|---|---|
| `pnpm db:start && pnpm db:reset` | ok |
| `pnpm test:supabase` | 78 passed (6 files, includes `scripts/i18n-integration.test.ts`) |
| `pnpm lint`, `pnpm typecheck` (includes `e2e/`) | clean |
| `pnpm test` | domain 221, api 536, web 1,043 passed and 2 expected failures |
| `pnpm build` | ok |
| `pnpm test:e2e` | 365 passed in one run (34.7 min, run under `caffeinate`); 16 of them are expected failures (5 pinned by this slice, below, and 11 of earlier slices) |
| Coverage | web `src/i18n` 93.89 % lines (target 90), `src/features` 97.69 % (70), `src/features/auth` 94.92 % (90); api `src/modules/settings` 100 % lines (85) |
| `pnpm test:report:i18n` | 138 of 138 ids automated: 132 pass, 6 pass with an expected failure, 0 fail |

An earlier full e2e run was discarded: the machine slept in the middle (3.4 h, 16 timeouts across old and new specs). The gate number above is the re-run, with the machine kept awake.

Switch timing (TC-E-1016, 30 switches, 50 stocks): median 25.4 ms, p95 77.1 ms, max 79.5 ms against the 200 ms budget; no long task over 79 ms. Build sizes (TC-C-1041): catalogues 28.3 kB gzipped (limit 40), Thai font file 26.3 kB (limit 60), entry plus i18n chunks 231.2 kB gzipped.

## Cases proved by an earlier test

| Case | Proved by |
|---|---|
| TC-A-1000 | `TC-U-1002` in `apps/api/src/modules/settings/settings.routes.test.ts` (same call, same body, no row written); the report shows its result under TC-A-1000 |
| TC-C-1011 | already titled `TC-C-1011` in `src/i18n/language-switch.test.tsx` (T-003) |
| TC-C-1040 | already titled `TC-C-1040` in `src/i18n/literal-scan.test.ts` (T-006); `static-cases.test.ts` adds the ceiling and two more shapes |
| Partly | TC-C-1000 (menu structure also in `TC-U-1020`), TC-C-1032 (CSV export bytes are `TC-U-1051`), TC-C-1035 (`stock_exists` link is `TC-U-1043`, code coverage `TC-U-1035`), TC-C-1038 (`TC-U-1015`) |

## Pinned findings (expected failures, `[F-I18N-n]`)

| Id | Where | What | Pinned by |
|---|---|---|---|
| F-I18N-1 | web, `src/index.css` | `--font-sans` starts with `Geist`, but the installed family is `Geist Variable` (fontsource), so Geist never applies and Latin text uses the next family in the stack. Predates the slice (shadcn theme); the Thai family after it works. | `TC-C-1043 [F-I18N-1]` (static), `TC-E-1019 [F-I18N-1]` (browser) |
| F-I18N-2 | web types | i18next's types accept `t('stocks:count', {})` (a plural key without `count`), so the designed type error does not exist. Unknown keys and namespaces are errors. | `TC-C-1039 [F-I18N-2]` |
| F-I18N-3 | auth pages | A fresh auth page focuses its h1 (`AuthHeading`), so the first Tab goes to the email field and the toggle (above the h1) is reached with Shift+Tab, not first as TC-E-1014 expects. | `TC-E-1014 [F-I18N-3]` |
| F-I18N-4 | fonts | The toggle spells its Thai option in Thai (`ไทย`) on every auth page, so an English-only session that passes through them still requests the Thai font file. The proposed expectation holds once no `ไทย` is on screen (signed-in pages with the menu closed), which a passing case proves. | `TC-E-1015 [F-I18N-4]` |
| F-I18N-5 | account menu | **Closed 2026-12-03, retired by the owner as a false finding.** The reported low contrast of the avatar initials in the open account menu's summary (4.01:1 light, 1.56:1 dark English) was axe reading colours while the menu's open animation (fade and zoom) was still running; with every animation of the menu finished there is no violation (test-speed T-001, 8 of 8). TC-E-1009 now waits for the menu's animations to finish before axe runs, and the pin is removed (test-speed T-005). | none (was `TC-E-1009 [F-I18N-5]`) |

## Defects found and fixed (separate commits)

- `fix(web): name the toast region in the language on screen`: sonner labels its region `Notifications alt+T`, English on a Thai screen (found by TC-E-1005). The label is now `common:ui.notifications` through `customAriaLabel`.
- `fix(web): put a space after the visible word in Thai button names`: Thai has no word spaces, so axe's `label-content-name-mismatch` could not find the visible text in `แก้ไขบันทึก...`, `ลบบันทึก...` and `ตั้งตำแหน่งของ BCP` (found by TC-E-1009 on the thesis and value chain states). The names now read `แก้ไข ...`, `ลบ ...`, `ตั้งตำแหน่ง ...`.

## Deviations from the designed text

- TC-E-1004: the failed-save toast is worded in the language after the switch, so the first switch from English shows the Thai copy (T-003 behaviour, automated as it is). The proposed reload case holds: Thai stays through the browser's stored value and the account stays unchanged.
- TC-E-1014: see F-I18N-3. The passing case reaches the toggle with Shift+Tab and checks arrows, Space, never empty, typed text kept.
- TC-E-1012: the app's sidebar is off-canvas, with no icon-only mode, so there are no collapsed-sidebar tooltips; the nav labels are checked in the expanded sidebar instead. Table headers and sheet headings are checked as designed.
- TC-E-1017: a modal sheet or dialog makes the account menu inert, so the switch with a sheet or dialog open goes through the app's own i18next instance (`switchInPlace`, no save); the concentration page uses the real menu and proves one `PATCH` only.
- TC-E-1020: the title of a stock page is its ticker, so it does not change on a switch (it stays, as the case also requires); pages with a word title change in place.
- TC-E-1007: a second context cannot be English for an account that saved Thai (the account wins at sign-in), so the two contexts use the same user with no saved language and a stored `th` and `en`.
- TC-E-1006: `/concentration` has no export, so the filtered exports are the stocks page and a list page; the import used is `mixed.csv`, not the prototype file; the backup JSON is compared after removing ids and times (two users have different ids).
- TC-E-1015 and TC-C-1042: in the dev server the catalogues are modules, so the "no catalogue request" interval is in-app navigation and switches (a full page load fetches modules again); the production build is scanned in `build-cases.test.ts`. The Thai font is one URL; each full load asks again and the browser cache decides.
- TC-E-1005/TC-C-1028: the leak scan allows product, code and file-format words, `Excel`, `Peter Lynch`, `Moat`, `Enter`, index names, emails and the file's own column names with the canonical values in a "must be one of" message (these stay as stored by design).
- TC-C-1019: the card reads `ถือ` plus the amount-not-entered note; `ถือ ไม่ทราบจำนวน` is the Held filter option. TC-C-1025: the lane names are `ครบวงจร (ครอบคลุมทุกขั้น)` and `ไม่มีตำแหน่ง`, longer than the designed short forms.
- TC-C-1029: an enumerated lens does not list a stored value outside the catalogue as a filter option (it shows as stored in the table and the stock page).
- TC-C-1041: no size from before the slice was recorded, so the check is the absolute catalogue size and the figures above are logged. TC-C-1043: the Thai subset comes from the repo's own `src/thai-font.css`, not the package's `thai.css`. TC-C-1040: the allowlist holds one entry.
- Thai variants of the a11y and responsive checks build each existing state in English and re-word it in Thai in place (`switchInPlace`), over `STATES`, `HC_STATES`, `TL_STATES` and `VC_STATES`, so dialogs and errors are covered without a second set of selectors. The keyboard variant is TC-E-1013 and TC-E-1014 on the menu and the toggle.
- Playwright specs of this slice set `actionTimeout` to 15 s so a wrong locator fails in seconds.

## Existing tests and files edited

- `apps/web/src/i18n/screens-i18n.test.tsx` (`TC-U-1056`): the expected button name is now `แก้ไข บันทึกซื้อวันที่ 20 พ.ย. 2026` (the Thai spacing fix).
- `apps/web/vite.config.ts`: coverage includes `src/i18n/**` with a 90 % lines threshold.
- `package.json`: the `test:report:i18n` script. `CLAUDE.md` and `design.md` as the task asked.

## Results per case

| TC | tests | result | files |
|---|---|---|---|
| TC-A-1000 | 1 | pass | src/modules/settings/settings.routes.test.ts (reused: TC-U-1002) |
| TC-A-1001 | 1 | pass | src/modules/settings/settings.language.test.ts |
| TC-A-1002 | 1 | pass | src/modules/settings/settings.language.test.ts |
| TC-A-1003 | 1 | pass | src/modules/settings/settings.language.test.ts |
| TC-A-1004 | 1 | pass | src/modules/settings/settings.language.test.ts |
| TC-A-1005 | 1 | pass | src/modules/settings/settings.language.test.ts |
| TC-A-1006 | 1 | pass | src/modules/settings/settings.language.supabase.test.ts |
| TC-A-1007 | 1 | pass | src/modules/settings/settings.language.test.ts |
| TC-A-1008 | 1 | pass | src/modules/settings/settings.language.test.ts |
| TC-A-1009 | 3 | pass | src/db/user-settings.language.constraints.test.ts |
| TC-A-1010 | 3 | pass | scripts/i18n-integration.test.ts |
| TC-A-1011 | 1 | pass | src/modules/settings/settings.language.test.ts |
| TC-A-1012 | 1 | pass | src/modules/settings/settings.language.test.ts |
| TC-A-1013 | 1 | pass | src/modules/settings/settings.language.test.ts |
| TC-A-1014 | 1 | pass | src/modules/settings/settings.language.supabase.test.ts |
| TC-A-1015 | 1 | pass | scripts/i18n-integration.test.ts |
| TC-C-1000 | 1 | pass | src/i18n/switch-cases.test.tsx |
| TC-C-1001 | 2 | pass | src/i18n/switch-cases.test.tsx |
| TC-C-1002 | 1 | pass | src/i18n/switch-cases.test.tsx |
| TC-C-1003 | 1 | pass | src/i18n/switch-cases.test.tsx |
| TC-C-1004 | 1 | pass | src/i18n/switch-cases.test.tsx |
| TC-C-1005 | 1 | pass | src/i18n/switch-cases.test.tsx |
| TC-C-1006 | 2 | pass | src/i18n/switch-cases.test.tsx |
| TC-C-1007 | 9 | pass | src/i18n/switch-cases.test.tsx |
| TC-C-1008 | 1 | pass | src/i18n/switch-cases.test.tsx |
| TC-C-1009 | 1 | pass | src/i18n/switch-cases.test.tsx |
| TC-C-1010 | 1 | pass | src/i18n/switch-cases.test.tsx |
| TC-C-1011 | 1 | pass | src/i18n/language-switch.test.tsx |
| TC-C-1012 | 1 | pass | src/i18n/switch-cases.test.tsx |
| TC-C-1013 | 6 | pass | src/i18n/switch-cases.test.tsx |
| TC-C-1014 | 1 | pass | src/i18n/switch-cases.test.tsx |
| TC-C-1015 | 3 | pass | src/i18n/thai-screens-cases.test.tsx |
| TC-C-1016 | 7 | pass | src/i18n/switch-cases.test.tsx |
| TC-C-1017 | 2 | pass | src/i18n/thai-screens-cases.test.tsx |
| TC-C-1018 | 5 | pass | src/i18n/thai-screens-cases.test.tsx |
| TC-C-1019 | 2 | pass | src/i18n/thai-screens-cases.test.tsx |
| TC-C-1020 | 2 | pass | src/i18n/thai-screens-cases.test.tsx |
| TC-C-1021 | 2 | pass | src/i18n/thai-screens-cases.test.tsx |
| TC-C-1022 | 2 | pass | src/i18n/thai-screens-cases.test.tsx |
| TC-C-1023 | 1 | pass | src/i18n/thai-screens-cases.test.tsx |
| TC-C-1024 | 2 | pass | src/i18n/thai-screens-cases.test.tsx |
| TC-C-1025 | 1 | pass | src/i18n/thai-screens-cases.test.tsx |
| TC-C-1026 | 3 | pass | src/i18n/thai-screens-cases.test.tsx |
| TC-C-1027 | 1 | pass | src/i18n/thai-screens-cases.test.tsx |
| TC-C-1028 | 14 | pass | src/i18n/thai-screens-cases.test.tsx |
| TC-C-1029 | 2 | pass | src/i18n/neutrality-cases.test.tsx |
| TC-C-1030 | 1 | pass | src/i18n/neutrality-cases.test.tsx |
| TC-C-1031 | 2 | pass | src/i18n/neutrality-cases.test.tsx |
| TC-C-1032 | 2 | pass | src/i18n/neutrality-cases.test.tsx |
| TC-C-1033 | 7 | pass | src/i18n/neutrality-cases.test.tsx |
| TC-C-1034 | 11 | pass | src/i18n/messages-cases.test.tsx |
| TC-C-1035 | 11 | pass | src/i18n/messages-cases.test.tsx |
| TC-C-1036 | 4 | pass | src/i18n/neutrality-cases.test.tsx |
| TC-C-1037 | 1 | pass | src/i18n/neutrality-cases.test.tsx |
| TC-C-1038 | 3 | pass | src/i18n/static-cases.test.ts |
| TC-C-1039 | 2 | pass + expected failure | src/i18n/static-cases.test.ts |
| TC-C-1040 | 5 | pass | src/i18n/literal-scan.test.ts, src/i18n/static-cases.test.ts |
| TC-C-1041 | 1 | pass | src/i18n/build-cases.test.ts |
| TC-C-1042 | 3 | pass | src/i18n/build-cases.test.ts |
| TC-C-1043 | 3 | pass + expected failure | src/i18n/static-cases.test.ts |
| TC-C-1044 | 3 | pass | src/i18n/static-cases.test.ts |
| TC-C-1045 | 3 | pass | src/i18n/neutrality-cases.test.tsx |
| TC-E-1000 | 1 | pass | e2e/i18n-switch.spec.ts |
| TC-E-1001 | 1 | pass | e2e/i18n-switch.spec.ts |
| TC-E-1002 | 1 | pass | e2e/i18n-switch.spec.ts |
| TC-E-1003 | 5 | pass | e2e/i18n-switch.spec.ts |
| TC-E-1004 | 2 | pass | e2e/i18n-switch.spec.ts |
| TC-E-1005 | 1 | pass | e2e/i18n-data.spec.ts |
| TC-E-1006 | 1 | pass | e2e/i18n-data.spec.ts |
| TC-E-1007 | 1 | pass | e2e/i18n-data.spec.ts |
| TC-E-1008 | 1 | pass | e2e/i18n-data.spec.ts |
| TC-E-1009 | 13 | pass (was pass + expected failure until F-I18N-5 was retired on 2026-12-03) | e2e/i18n-a11y.spec.ts |
| TC-E-1010 | 3 | pass | e2e/i18n-a11y.spec.ts |
| TC-E-1011 | 4 | pass | e2e/i18n-responsive.spec.ts |
| TC-E-1012 | 1 | pass | e2e/i18n-responsive.spec.ts |
| TC-E-1013 | 1 | pass | e2e/i18n-switch.spec.ts |
| TC-E-1014 | 2 | pass + expected failure | e2e/i18n-switch.spec.ts |
| TC-E-1015 | 3 | pass + expected failure | e2e/i18n-privacy.spec.ts |
| TC-E-1016 | 1 | pass | e2e/i18n-perf.spec.ts |
| TC-E-1017 | 1 | pass | e2e/i18n-switch.spec.ts |
| TC-E-1018 | 8 | pass | e2e/i18n-data.spec.ts |
| TC-E-1019 | 2 | pass + expected failure | e2e/i18n-privacy.spec.ts |
| TC-E-1020 | 1 | pass | e2e/i18n-switch.spec.ts |
| TC-E-1021 | 1 | pass | e2e/i18n-switch.spec.ts |
| TC-E-1022 | 1 | pass | e2e/i18n-switch.spec.ts |
| TC-E-1023 | 1 | pass | e2e/i18n-switch.spec.ts |
| TC-E-1024 | 1 | pass | e2e/i18n-data.spec.ts |
| TC-U-1000 | 1 | pass | src/holding-schema.test.ts |
| TC-U-1001 | 4 | pass | src/holding-schema.test.ts |
| TC-U-1002 | 1 | pass | src/modules/settings/settings.routes.test.ts |
| TC-U-1003 | 1 | pass | src/modules/settings/settings.routes.test.ts |
| TC-U-1004 | 1 | pass | src/modules/settings/settings.routes.test.ts |
| TC-U-1005 | 1 | pass | src/modules/settings/settings.routes.test.ts |
| TC-U-1006 | 1 | pass | src/modules/settings/settings.routes.test.ts |
| TC-U-1010 | 1 | pass | src/i18n/language.test.ts |
| TC-U-1011 | 1 | pass | src/i18n/language.test.ts |
| TC-U-1012 | 1 | pass | src/i18n/language.test.ts |
| TC-U-1013 | 1 | pass | src/i18n/language.test.ts |
| TC-U-1014 | 1 | pass | src/i18n/language.test.ts |
| TC-U-1015 | 1 | pass | src/i18n/bundles.test.ts |
| TC-U-1016 | 1 | pass | src/i18n/bundles.test.ts |
| TC-U-1017 | 1 | pass | src/i18n/bundles.test.ts |
| TC-U-1020 | 1 | pass | src/i18n/language-switch.test.tsx |
| TC-U-1021 | 1 | pass | src/i18n/language-switch.test.tsx |
| TC-U-1022 | 2 | pass | src/i18n/language-switch.test.tsx |
| TC-U-1023 | 1 | pass | src/i18n/language-switch.test.tsx |
| TC-U-1024 | 1 | pass | src/i18n/language-switch.test.tsx |
| TC-U-1025 | 1 | pass | src/i18n/language-switch.test.tsx |
| TC-U-1026 | 1 | pass | src/i18n/language-switch.test.tsx |
| TC-U-1027 | 1 | pass | src/i18n/language-switch.test.tsx |
| TC-U-1028 | 1 | pass | src/i18n/language-switch.test.tsx |
| TC-U-1030 | 1 | pass | src/i18n/lenses.test.ts |
| TC-U-1031 | 2 | pass | src/i18n/lenses.test.ts |
| TC-U-1032 | 1 | pass | src/i18n/messages.test.ts |
| TC-U-1033 | 1 | pass | src/i18n/messages.test.ts |
| TC-U-1034 | 3 | pass | src/i18n/messages.test.ts |
| TC-U-1035 | 3 | pass | src/i18n/problems.test.ts |
| TC-U-1036 | 2 | pass | src/lib/format-date.test.ts |
| TC-U-1037 | 1 | pass | src/lib/format-date.test.ts |
| TC-U-1038 | 2 | pass | src/routers/crumb-language.test.tsx |
| TC-U-1040 | 2 | pass | src/features/stocks/stocks-i18n.test.tsx |
| TC-U-1041 | 1 | pass | src/features/stocks/stocks-i18n.test.tsx |
| TC-U-1042 | 2 | pass | src/features/stocks/stocks-i18n.test.tsx |
| TC-U-1043 | 2 | pass | src/features/stocks/stocks-i18n.test.tsx |
| TC-U-1044 | 3 | pass | src/features/auth/auth-i18n.test.tsx |
| TC-U-1045 | 1 | pass | src/features/stocks/stocks-i18n.test.tsx |
| TC-U-1046 | 1 | pass | src/features/stocks/stocks-i18n.test.tsx |
| TC-U-1047 | 2 | pass | src/features/stocks/stocks-i18n.test.tsx |
| TC-U-1050 | 1 | pass | src/i18n/screens-i18n.test.tsx |
| TC-U-1051 | 2 | pass | src/i18n/neutrality-cases.test.tsx, src/i18n/screens-i18n.test.tsx |
| TC-U-1052 | 1 | pass | src/i18n/screens-i18n.test.tsx |
| TC-U-1053 | 1 | pass | src/i18n/screens-i18n.test.tsx |
| TC-U-1054 | 1 | pass | src/i18n/screens-i18n.test.tsx |
| TC-U-1055 | 1 | pass | src/i18n/screens-i18n.test.tsx |
| TC-U-1056 | 1 | pass | src/i18n/screens-i18n.test.tsx |
| TC-U-1057 | 2 | pass | src/i18n/literal-scan.test.ts |
| TC-U-1058 | 1 | pass | src/i18n/screens-i18n.test.tsx |
| TC-U-1059 | 1 | pass | src/i18n/screens-i18n.test.tsx |
