---
version: 1.0
status: draft
date: 2026-12-07
requires: requirements.md, design.md, ux-design.md, dev-plan.md
task: T-004
---

# Test Cases: Light and Dark Theme

Test design for [requirements.md](requirements.md), [design.md](design.md) and
[ux-design.md](ux-design.md). It keeps the `TC-U-1800..1840` task contracts of
[dev-plan.md](dev-plan.md) (T-001, T-002, T-003: same ids, none renumbered or redefined; section 3
indexes them) and adds three series: `TC-A-18xx` (API, database, privacy), `TC-C-18xx` (web
component and static) and `TC-E-18xx` (end to end). `software-tester-automation` (T-005) turns every
case into a test whose title starts with its id.

**ID scheme.** The 1800 range, one numbering per series, starting at 1850 so no id is confused with
a task contract: `TC-A-1850..1859`, `TC-C-1850..1868`, `TC-E-1850..1871`. No id is reused across
series.

## 0. Inputs, assumptions and conventions

| Source | Used for |
|---|---|
| requirements.md | FR-001..FR-009, NFR-001..NFR-005, UC-001..UC-004, OQ-1 and OQ-2 (both settled in design.md and ux-design.md) |
| design.md | the `/settings` contract, `theme.ts`, the pre-paint script, `createAccountPreferencesSync`, `AccountSaverContext`, ADR-001..009 |
| ux-design.md | the account-menu row, the auth-page icon menu, the toast copy, the catalogue entries |
| dev-plan.md T-001..T-003 | the 31 `TC-U-18xx` cases (extended, not duplicated) |
| Earlier slices' test cases | house format and fixtures (`StubApi`, `makeStock`, `renderApp`, `apiAs`, `trackPointer`, `stateTests`, `STATES`, `HC_STATES`, `TL_STATES`, `VC_STATES`, `switchInPlace`, `englishLeaks`) |

Levels: **Unit** (task contracts), **API** (`app.inject` on the real local database, or script
level against the stack), **Component** (Testing Library, `StubApi`, jsdom), **Static** (source or
build scan), **E2E** (Playwright, real web + API + local Supabase, admin-created users). Priority:
P1 smoke, P2 regression, P3 edge. Technique: EP, BVA, DT (decision table), ST (state transition),
EG (error guessing), UC (use case), 2U (two users or two devices), CC (concurrency).

**Case anatomy.** Level, Priority, Technique, Covers, **Pre**conditions, **Input**, **Expected**
output, **Mock needed**. Where the documents are silent the expected value is marked
**(proposed)** and listed in section 9.

**Behaviour the cases rely on** (from design.md):

- Unit and component tests start in light with nothing stored (`test/setup.ts`, T-002). E2E starts
  with a clean browser context: nothing stored, OS light, unless the case says otherwise.
- The choice is `light | dark | system`. `system` resolves to dark only when
  `prefers-color-scheme: dark` matches. The result is `.dark` and `style.colorScheme` on `<html>`.
- Device copy: `localStorage['investhesis.theme']`. Unsaved mark: `investhesis.theme.unsaved`
  `{ userId, theme }`. Account copy: `app.user_settings.theme` (`light`, `dark`, `system`, `NULL`).
- Before any account value is known the order is: stored valid value, else `system`. After sign-in
  the account value, when not `null`, wins and is stored, unless this device holds an unsaved mark
  for this user.
- The account value is read once per signed-in user id per tab, by the same `GET /settings` that
  restores the language. One switch sends one `PATCH /settings { theme }`, none for the current
  choice and none on the auth pages.
- A switch adds `theme-switching` to `<html>` until the next animation frame.

**Known limit (read before T-005).** By the owner's decision of 2026-12-07 the colour-contrast part
of the a11y walkers is relaxed because the palette of commit `18f0a7f` fails AA (`e2e/lib/axe.ts`
leaves `color-contrast` out of axe results and the measured-contrast blocks skip). Cases that say
"axe" below therefore check every rule except `color-contrast` until the tokens are retuned; the
contrast half of NFR-003 cannot be verified in this slice and the report must say so (section 9,
Q-1).

**Test data sets.**

| Set | Content |
|---|---|
| UT-A | User U with no settings row; the account menu, the stock table with 5 stocks (`makeStock`) |
| UT-B | Users U and V, both `theme` null; U also saved with `language th` and `concentrationThreshold 55` |
| UT-C | 50 stocks for U (timing, `/stocks`) |
| UT-D | The a11y states of `STATES`, `HC_STATES`, `TL_STATES`, `VC_STATES` (and `VCM`, `VCG`, `SR`, `SS` where the walkers exist) |
| UT-E | Browser contexts: `light-os` (`colorScheme: 'light'`), `dark-os` (`colorScheme: 'dark'`), `blocked-storage` (init script that makes `localStorage` throw) |

## 1. SUT definition

**System under test.** The theme feature of the web app and the settings API.

- **Web:** `src/theme/` (`theme.ts` store, `use-theme.ts`, `save-theme.ts`), the inline script in
  `apps/web/index.html`, `components/theme-switch.tsx` (`ThemeMenuItems`, `ThemeSwitch`),
  `nav-user.tsx`, `auth-layout.tsx`, `components/ui/sonner.tsx`, `chain-graph.tsx`
  (`colorMode`), `src/lib/sync-account-preferences.ts` (`createAccountPreferencesSync`,
  `AccountSaverContext`), the `theme.*` catalogue entries (en, th), `index.css` (`theme-switching`
  guard, `color-scheme`).
- **API:** `GET|PATCH /settings` with `theme`, `app.user_settings.theme` (migration
  `20261208000000_user_theme.sql`), domain `SettingsPatch`.
- **Not under test:** the token values (existing, measured by earlier slices), Supabase Auth,
  React Flow internals, sonner internals beyond the `theme` prop it receives.

**Interfaces.** `PATCH /settings { theme }` (the only new request); `localStorage` keys
`investhesis.theme` and `investhesis.theme.unsaved`; `matchMedia('(prefers-color-scheme: dark)')`;
the `storage` event; `<html class="dark" style="color-scheme">`.

## 2. Business flows

1. **Switch (signed in).** Open account menu, pick a choice, page recolours in one frame, menu stays
   open, one `PATCH`, device copy written. On failure the toast offers Retry.
2. **Follow the system.** Choice `system`, OS flips, every open tab recolours, no request.
3. **Another device.** Sign in on device B; the account value is applied once and stored; later
   loads paint in it from the first frame.
4. **Before sign-in.** Auth pages paint in the stored choice or the system's; the visitor can switch
   there; nothing is sent.
5. **Cold load.** The inline script applies the scheme before the first paint; `initTheme()` repeats
   it and starts the listeners.

### 2.1 State transitions of the choice (FR-001, FR-002, FR-007)

| # | From | Event | To | Applied scheme | Store write | Request |
|---|---|---|---|---|---|---|
| S1 | system (OS light) | pick Dark | dark | dark | `dark` | PATCH dark |
| S2 | system (OS light) | pick Light | light | light (unchanged) | `light` | PATCH light |
| S3 | dark | pick System, OS light | system | light | `system` | PATCH system |
| S4 | dark | pick System, OS dark | system | dark (unchanged) | `system` | PATCH system |
| S5 | light | pick Light | light | unchanged | none | none |
| S6 | system | OS goes dark | system | dark | none | none |
| S7 | dark | OS goes light | dark | dark (unchanged) | none | none |
| S8 | light | other tab stores `dark` | dark | dark | none (already stored) | none |
| S9 | light | other tab stores `sepia` | light | unchanged | none | none |
| S10 | dark, save failed | Retry succeeds | dark | unchanged | mark cleared | PATCH dark |

### 2.2 Start-up decision table (FR-005, NFR-005)

Inputs: **stored** (`valid`, `invalid`, `absent`, `throws`), **account** after sign-in (`null`,
`value`, `fails`), **unsaved mark** (`none`, `this user`, `another user`). Output: the choice on
screen after sign-in, and what is written.

| Rule | stored | account | mark | Choice on screen | Writes |
|---|---|---|---|---|---|
| R1 | valid | null | none | stored | none |
| R2 | valid | value | none | account | store = account |
| R3 | valid | value | this user | stored (the unsaved one) | none; mark kept |
| R4 | valid | value | another user | account | store = account |
| R5 | invalid | null | none | system | none |
| R6 | invalid | value | none | account | store = account |
| R7 | absent | null | none | system | none |
| R8 | absent | value | none | account | store = account |
| R9 | throws | null | none | system | none |
| R10 | throws | value | none | account (this page only) | store attempt swallowed |
| R11 | valid | fails | none | stored | none |
| R12 | absent | fails | none | system | none |

## 3. Task-contract cases (indexed, not repeated)

| Task | Ids | Subject |
|---|---|---|
| T-001 | TC-U-1800..1807 | domain `SettingsPatch` values, set / keep / clear, all-or-nothing, GET writes nothing, CHECK through SQL, one user vs another |
| T-002 | TC-U-1810..1820 | `resolveTheme`, `initTheme` values, throwing storage, class and `color-scheme`, transition guard, System vs OS, other tab, notifications, pre-paint script parity, Toaster, graph |
| T-003 | TC-U-1830..1840 | menu row, current choice no-op, failed save and Retry, 401, sign-in applies once, null or failed read, unsaved wins, rename parity, auth button keyboard, Thai wording, menu order |

The cases below add boundaries, error paths, the decision tables, privacy, isolation and the
end-to-end flows.

## 4. API and database cases (TC-A-18xx)

### TC-A-1850
- **Level** API. **Priority** P1. **Technique** EP. **Covers** FR-006, NFR-004.
- **Pre** Supabase mode, real tokens (as `settings.language.supabase.test.ts`).
- **Input** `GET /settings` and `PATCH /settings { "theme": "dark" }` with no `Authorization`, with a malformed token, an expired token and a token for another audience.
- **Expected** Each is 401 `unauthenticated` with `WWW-Authenticate: Bearer`; no row is created or changed; a valid token for U then reads `theme: null`.
- **Mock needed** none (signed test tokens).

### TC-A-1851
- **Level** API. **Priority** P1. **Technique** 2U. **Covers** FR-006, NFR-004.
- **Pre** UT-B.
- **Input** U `PATCH { theme: "dark" }`; V `GET`; V `PATCH { theme: "light" }`; U `GET`; U `PATCH { userId: V, theme: "system" }`; `GET /settings?userId=V` as U.
- **Expected** V reads `null` after U's save; U still reads `dark` after V's save; the body with `userId` is 400 on path `userId` and changes nothing; the query is ignored; each user has one row.
- **Mock needed** none.

### TC-A-1852
- **Level** API. **Priority** P1. **Technique** BVA, EG. **Covers** NFR-004.
- **Pre** U with `theme "dark"` saved.
- **Input** One PATCH per value: `"Dark"`, `"LIGHT"`, `" dark"`, `"system "`, `"auto"`, `"sepia"`, `""`, `0`, `1`, `true`, `false`, `["dark"]`, `{}`.
- **Expected** Each is 400 `validation_failed` with one entry on path `theme`; string values give `must be one of: light, dark, system`; the stored value is `dark` after every call; no response body echoes the value back.
- **Mock needed** none.

### TC-A-1853
- **Level** API. **Priority** P1. **Technique** DT. **Covers** FR-006.
- **Pre** U with `{ theme: "dark", language: "th", threshold 55, rate "35.12" }`.
- **Input** `PATCH { theme: null }`; then `{ language: null }`; then `{ concentrationThreshold: 60 }`; then `{}`.
- **Expected** After each call the other three fields are exactly as before; `theme null` is SQL `NULL` (not the text "null") and `language null` leaves `theme` alone; `{}` returns the stored values and changes `updated_at` of no row.
- **Mock needed** none.

### TC-A-1854
- **Level** API. **Priority** P1. **Technique** CC. **Covers** FR-006, NFR-005.
- **Pre** User U; five new users.
- **Input** 20 concurrent `PATCH` alternating `dark` / `light` for U; one first-time `PATCH { theme: "system" }` for each new user, at the same time.
- **Expected** All 25 answer 200; U's final value is `dark` or `light` and the row is unique; each new user has exactly one row with `system`.
- **Mock needed** none.

### TC-A-1855
- **Level** API. **Priority** P1. **Technique** EP. **Covers** FR-009.
- **Pre** U with data (stocks, lists, a thesis, a trade, settings) and `theme "dark"`.
- **Input** `GET /exports/backup.json` and `/exports/backup.csv`; then clear the theme and fetch again.
- **Expected** The JSON validates as the current `Backup` schema, `settings` has no `theme` key (nor `language`); both files are byte-identical for `dark` and `null`.
- **Mock needed** none.

### TC-A-1856
- **Level** API. **Priority** P2. **Technique** EP. **Covers** FR-006.
- **Pre** The running app.
- **Input** `GET /openapi.json`.
- **Expected** `PATCH /settings` body `theme` allows `light`, `dark`, `system` and `null`, and is not required; the `GET` 200 schema lists `theme`; both operations keep `bearerAuth`; the path list is unchanged.
- **Mock needed** none.

### TC-A-1857
- **Level** API. **Priority** P1. **Technique** EG. **Covers** NFR-004.
- **Pre** A captured log stream; UT-B.
- **Input** U `PATCH { theme: "dark" }`; U `PATCH { theme: "<sentinel>" }` (400); V `GET`.
- **Expected** No log line contains the request body, a `theme` field with a value, or the sentinel; the 400 body and its `requestId` are logged without the value; no outbound HTTP call is made (the route imports no client).
- **Mock needed** log capture.

### TC-A-1858
- **Level** Script (stack). **Priority** P1. **Technique** EG. **Covers** NFR-004.
- **Pre** Local Supabase running (`pnpm test:supabase`, `scripts/theme-integration.test.ts`).
- **Input** With the publishable (anon) key and with a signed-in user's JWT: `GET /rest/v1/user_settings?select=theme` (with `Accept-Profile: app`), `PATCH`, `POST`; query `information_schema.role_table_grants` for `app.user_settings` and its `theme` column.
- **Expected** Every Data API call is refused (schema not exposed or 401/403/404); no grant exists for `anon` or `authenticated`; RLS is on with no policy.
- **Mock needed** none.

### TC-A-1859
- **Level** Script (stack). **Priority** P1. **Technique** UC. **Covers** NFR-004, FR-005.
- **Pre** A database migrated to `20261207000000`, populated with settings rows (threshold, rate, language `th`, some defaults), then `20261208000000` applied.
- **Input** Apply the migration; read every row; `update ... set theme = 'blue'`; re-run the migration file.
- **Expected** Every old value is unchanged and `theme` is `NULL` for all (no backfill, no default); the column is `text`, nullable, with the CHECK; `'blue'` fails with `23514`; the second run fails cleanly on "column already exists" (no data change).
- **Mock needed** none.

## 5. Web component and static cases (TC-C-18xx)

### 5.1 Switch, state and sync

### TC-C-1850
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-001, FR-008, NFR-003.
- **Pre** Signed-in `renderApp('/stocks', emptyApi())`, theme `system`.
- **Input** Open the account menu.
- **Expected** A row after the Language row holds the label `Theme` and the muted name `System` (`aria-hidden`); a group named by the label holds three `menuitemradio` in the order `Light`, `Dark`, `System`, each with its icon; `System` is checked; Account and Sign out are still below; the group has no separator between Language and Theme.
- **Mock needed** `StubApi`.

### TC-C-1851
- **Level** Component. **Priority** P1. **Technique** ST. **Covers** FR-001, FR-003.
- **Pre** As TC-C-1850 with 5 stocks, a typed search text and a marker node obtained before the switch.
- **Input** Pick `Dark`, then `Light`, then `System`.
- **Expected** After each pick `html` and `color-scheme` follow the table in section 2.1; the menu stays open and the picked item is checked; `router.state.location` and `window.location` are unchanged; the marker node is the same object (no remount); the typed search text is unchanged; the table rows are unchanged.
- **Mock needed** `StubApi` recording calls.

### TC-C-1852
- **Level** Component. **Priority** P1. **Technique** DT. **Covers** FR-002.
- **Pre** A controllable `matchMedia`.
- **Input** For each of `light`, `dark`, `system` and OS light then OS dark, reach the state through the real switch and read `html`.
- **Expected** The six combinations give light, light, dark, dark, light, dark (`class dark` and `colorScheme` agree); flipping the OS afterwards changes the result only for `system`.
- **Mock needed** controllable `matchMedia`.

### TC-C-1853
- **Level** Component. **Priority** P1. **Technique** ST. **Covers** FR-002, FR-007, NFR-001.
- **Pre** Signed-in app, `system`, OS light; a request log on `StubApi`.
- **Input** Flip the OS to dark and back with the menu closed; dispatch a `storage` event with `dark`, then `sepia`, then for `investhesis.language`.
- **Expected** `html` follows S6, S8, S9; the log records no request at all; the Toaster and an open graph (if on `/chains?view=graph`) take the new scheme.
- **Mock needed** controllable `matchMedia`, `StubApi`.

### TC-C-1854
- **Level** Component. **Priority** P1. **Technique** DT. **Covers** FR-005, NFR-005.
- **Pre** The route loader run with `createAccountPreferencesSync` and `StubApi`.
- **Input** One run per rule R1..R12 of section 2.2 (stored value or throwing storage, account answer, unsaved mark).
- **Expected** The choice on screen and the writes match the table row for row; `GET /settings` is sent once per run; a `PATCH` is never sent by the sync; the language part of the same response is applied as in `TC-U-1837`.
- **Mock needed** `StubApi`, throwing storage.

### TC-C-1855
- **Level** Component. **Priority** P1. **Technique** UC, 2U. **Covers** FR-005, FR-006.
- **Pre** U's account holds `dark`, V's account `null`, device `light`.
- **Input** Load the app route for U, sign out, load it for V, then U again.
- **Expected** U: `dark` applied and stored; V: the device copy (`dark`, from U) stays and nothing is written; U again: no second read in the same tab for the same user id after a guest page forgot the id (a read after `reset()`), `dark`.
- **Mock needed** `StubApi`.

### TC-C-1856
- **Level** Component. **Priority** P1. **Technique** ST, EG. **Covers** FR-006, FR-008.
- **Pre** Signed-in app, `StubApi` scripted `500` then `200`, language English; repeat with Thai.
- **Input** Pick `Dark`; read the toast; press Retry; pick `Light` with a scripted `401`.
- **Expected** After the 500 the theme is dark, `toast.error` is called once with the catalogue text (`Couldn't save your theme…` / Thai) and a `Retry` action, the mark `{ userId, theme: dark }` is stored; Retry sends a second identical PATCH, clears the mark, raises no toast; on 401 the theme is light, no toast and no mark.
- **Mock needed** `StubApi`, `vi.mock('sonner')`.

### TC-C-1857
- **Level** Component. **Priority** P1. **Technique** CC, EG. **Covers** FR-006.
- **Pre** Signed-in app, a held (slow) `PATCH` answer.
- **Input** Pick `Dark`, then at once `Light`, then `Light` again; release the answers in order, then in reverse.
- **Expected** Two PATCH calls (`dark`, `light`), the repeat sends nothing; the final screen, device copy and last request are `light` in both release orders; no unsaved mark is left by the stale answer.
- **Mock needed** `StubApi` with held responses.

### TC-C-1858
- **Level** Component. **Priority** P1. **Technique** UC. **Covers** FR-001, FR-005, NFR-003.
- **Pre** `/auth/sign-in` signed out, theme `system`.
- **Input** Tab to the theme button; Enter; ArrowDown to `Dark`; Space; then repeat with the pointer.
- **Expected** The button is named `Theme: System` and shows the monitor icon; the menu opens with focus on the checked item; picking closes it, `html` is dark, focus returns to the button now named `Theme: Dark` with the moon icon; no request is sent; `investhesis.theme` is `dark`; Tab order is brand, theme button, language toggle.
- **Mock needed** `FakeAuthClient.signedOut()`.

### TC-C-1859
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-008.
- **Pre** `renderInThai`.
- **Input** Open the account menu; open the auth-page menu; fail a save and read the toast.
- **Expected** `ธีม`, `สว่าง`, `มืด`, `ตามระบบ`, `ธีม: ตามระบบ` and the Thai toast text appear; `englishLeaks` finds no English word of 3+ letters in the new strings; a language switch with the menu open re-words the labels in place and keeps the checked choice.
- **Mock needed** `StubApi`.

### TC-C-1860
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-003.
- **Pre** The real (unmocked) `Toaster` and a real `ChainGraph`.
- **Input** Switch to Dark and raise a toast; switch to Light.
- **Expected** The sonner root carries `data-sonner-theme="dark"` then `light`; the React Flow wrapper has class `dark` then `light`; neither ever receives `system`.
- **Mock needed** none.

### TC-C-1861
- **Level** Component. **Priority** P2. **Technique** EG. **Covers** NFR-005.
- **Pre** `Storage.prototype.getItem` and `setItem` throw; `matchMedia` missing in one run.
- **Input** `initTheme()`; render the app; pick `Dark`.
- **Expected** The app renders (no error boundary), choice is `system` (light without `matchMedia`); picking `Dark` recolours this page and raises no error; nothing is thrown by the unsaved-mark helpers.
- **Mock needed** throwing storage.

### TC-C-1862
- **Level** Component. **Priority** P2. **Technique** ST. **Covers** NFR-002.
- **Pre** A stubbed `requestAnimationFrame`.
- **Input** Pick `Dark`; inspect `html`; run the frame; pick `Light` twice quickly (second before the frame).
- **Expected** `theme-switching` is present right after each switch and removed once the frames have run (a second switch before the frame leaves it present until its own frame; it never stays after the last frame).
- **Mock needed** stubbed `requestAnimationFrame`.

### TC-C-1863
- **Level** Component. **Priority** P2. **Technique** EP. **Covers** FR-009.
- **Pre** Signed-in app with 5 stocks; a request log.
- **Input** In light and then dark: read the address, run the CSV export and the clipboard copy, open an import template download.
- **Expected** Address, the saved file text, the clipboard text and the request list (other than the one `PATCH /settings` of the switch) are identical in both schemes; no request carries a `theme` parameter or header.
- **Mock needed** `StubApi`, `saveFile` and clipboard mocks.

### 5.2 Static and build

### TC-C-1864
- **Level** Static. **Priority** P1. **Technique** EP. **Covers** FR-004, NFR-001, NFR-005.
- **Pre** `apps/web/index.html`.
- **Input** Parse the document.
- **Expected** One inline classic `<script>` (no `type`, no `src`, no `async`/`defer`) sits in `<head>` before the module script; it is under 400 bytes minified size budget (design), uses `investhesis.theme` inside `try`, contains no `import`, `fetch`, `XMLHttpRequest` or URL; the repository holds no other `index.html`-level script that reads the key.
- **Mock needed** none.

### TC-C-1865
- **Level** Static. **Priority** P1. **Technique** EP. **Covers** FR-008.
- **Pre** The catalogues.
- **Input** Run the bundle parity and literal-scan tests; read `theme.*` in `common`.
- **Expected** `en` and `th` hold the same six keys (`label`, `light`, `dark`, `system`, `button`, `saveFailed`), none empty; `button` has `{{name}}`; no literal English text is added in `theme-switch.tsx`, `save-theme.ts` or `auth-layout.tsx`; the allowlist length is unchanged.
- **Mock needed** none.

### TC-C-1866
- **Level** Static. **Priority** P1. **Technique** EP. **Covers** FR-003, NFR-001.
- **Pre** The tree and the lockfile.
- **Input** Scan sources and `package.json` files.
- **Expected** Nothing imports `next-themes`; it is absent from every `package.json` and from `pnpm-lock.yaml`; `src/theme/theme.ts` imports neither React nor `i18n`; `@xyflow/*` import fence unchanged; `:root` and `.dark` define the same set of `--` custom property names (no new colour token).
- **Mock needed** none.

### TC-C-1867
- **Level** Static (build). **Priority** P1. **Technique** BVA. **Covers** NFR-001.
- **Pre** `vite build` with `NODE_ENV=production` into a temp folder (pattern of `TC-C-1142`).
- **Input** Measure the gzip size of the entry chunk and list the requests the built `index.html` makes.
- **Expected** The entry chunk is at most the pre-slice size plus 2,048 bytes (pre-slice baseline is recorded in the test; it measured 134,810 B at HEAD `34c88ce`, after the slice 134,440 B); the built page references no extra file for the theme (script is inline, CSS in the existing bundle).
- **Mock needed** none.

### TC-C-1868
- **Level** Static. **Priority** P3. **Technique** EP. **Covers** NFR-002.
- **Pre** `index.css`.
- **Input** Read the CSS.
- **Expected** It holds `:root { color-scheme: light }`, `.dark { color-scheme: dark }` and the `.theme-switching` rule that sets `transition: none !important` on the element and its descendants and pseudo-elements.
- **Mock needed** none.

## 6. End-to-end cases (TC-E-18xx)

All use `e2e/ut-*.spec.ts`, a fresh admin-created user per test and the helpers `pickTheme`,
`firstPaintBackground` and `storedTheme` of `e2e/lib/ut.ts`. A "light background" means the
computed `background-color` of `<body>` equals the light `--background`.

### TC-E-1850
- **Level** E2E. **Priority** P1. **Technique** UC. **Covers** FR-004, NFR-002.
- **Pre** Signed-in U; `investhesis.theme = dark` stored through `addInitScript`; OS light.
- **Input** Cold load `/stocks`, then reload; sample `body` and `html` background on the first `requestAnimationFrame` (init script) and again after load.
- **Expected** No sampled frame is light on either load; `html` has `.dark` and `color-scheme: dark` before the module script runs; the same for the not-found page (`/nope`) and the route error page.
- **Mock needed** none.

### TC-E-1851
- **Level** E2E. **Priority** P1. **Technique** UC. **Covers** FR-004, FR-005, NFR-002.
- **Pre** Signed out; context `dark-os` with nothing stored, then context `light-os` with `dark` stored.
- **Input** Open `/auth/sign-in` cold and after reload.
- **Expected** Both paint dark on the first sampled frame (System with a dark OS; explicit stored Dark); a `light-os` context with nothing stored paints light; no light frame in the first two.
- **Mock needed** none.

### TC-E-1852
- **Level** E2E. **Priority** P1. **Technique** UC. **Covers** FR-001, FR-006, UC-001.
- **Pre** Signed-in U (UT-A).
- **Input** Open the account menu, pick `Dark`; reload; read `GET /settings` as U through `apiAs`.
- **Expected** The page is dark at once, the menu stays open with `Dark` checked; exactly one `PATCH /settings { theme: "dark" }` was sent and no other request (record all); after reload the page is dark from the first frame; the API holds `dark`.
- **Mock needed** none.

### TC-E-1853
- **Level** E2E. **Priority** P1. **Technique** ST. **Covers** FR-002, UC-002, NFR-001.
- **Pre** Signed-in U, choice `system`, `page.emulateMedia({ colorScheme: 'light' })`.
- **Input** `emulateMedia dark`, then `light`; then pick `Light` and emulate dark; repeat on `/auth/sign-in` signed out.
- **Expected** Under System the page follows within one frame each time with no request; under `Light` the OS change does nothing; on the auth page the same; reading `<html>` shows class and `color-scheme` agree.
- **Mock needed** none.

### TC-E-1854
- **Level** E2E. **Priority** P1. **Technique** 2U (two devices). **Covers** FR-005, FR-006, UC-003.
- **Pre** User U; browser contexts A and B (separate storage), both OS light.
- **Input** In A sign in and pick `Dark`. In B (nothing stored) sign in; reload B; sign out of B and open `/auth/sign-in` in B.
- **Expected** After sign-in B is dark (account value applied once, from the same `GET /settings` as the language, no extra request); B stored `dark`; after reload B paints dark on the first frame; the guest page in B is dark (last choice in this browser). A second user V with `null` signing in on B keeps `dark` and nothing is written.
- **Mock needed** none.

### TC-E-1855
- **Level** E2E. **Priority** P1. **Technique** ST. **Covers** FR-007.
- **Pre** One context, signed in, two pages (tabs) on `/stocks`.
- **Input** In tab 1 pick `Dark`; then `System` with OS dark; then `Light`; in tab 2 make no input.
- **Expected** Tab 2 changes to match within a frame each time, with no reload (a marker node survives) and no request from tab 2; a `storage` write of `sepia` from tab 1's console is ignored by tab 2.
- **Mock needed** none.

### TC-E-1856
- **Level** E2E. **Priority** P1. **Technique** UC, DT. **Covers** FR-001, FR-005, UC-004.
- **Pre** Signed out; context `light-os`.
- **Input** On `/auth/sign-in` open the theme menu, pick `Dark`; reload; then sign in as U (account `light`), then as another sign-in with account `null`.
- **Expected** No request is sent by the switch; the device copy is `dark` and the page is dark after reload; after signing in as U the account value `light` wins and is stored; with an account `null` the device choice stays and no `PATCH` is sent.
- **Mock needed** none.

### TC-E-1857
- **Level** E2E. **Priority** P1. **Technique** EG. **Covers** FR-006, FR-008.
- **Pre** Signed-in U; run once in English and once in Thai (`switchInPlace`).
- **Input** Route `PATCH **/settings` to 500; pick `Dark`; read the toast; unroute; press Retry; then route a 401 and pick `Light`.
- **Expected** The page stays dark; the toast (in the current language) offers Retry; after Retry a second PATCH succeeds, no toast, the API holds `dark`; on 401 the page is light and no toast is raised; no raw error text is shown.
- **Mock needed** `page.route`.

### TC-E-1858
- **Level** E2E. **Priority** P1. **Technique** EG, 2U. **Covers** FR-005, FR-006.
- **Pre** U's account `light`; device in U's browser holds `dark` with the unsaved mark for U (set through `addInitScript`).
- **Input** Sign in as U; then in a second run set the mark for V and sign in as U.
- **Expected** With U's mark the device `dark` stays, mark kept, nothing written; with V's mark U gets the account's `light` and the store is updated; neither run sends a `PATCH`.
- **Mock needed** none.

### TC-E-1859
- **Level** E2E. **Priority** P1. **Technique** EP. **Covers** FR-009, NFR-004.
- **Pre** Signed-in U with stocks (UT-A); record requests, URLs and storage.
- **Input** In light and in dark: visit `/stocks`, `/concentration`, `/chains`; export the CSV and the backup JSON and CSV; read `localStorage` keys.
- **Expected** Addresses, file contents (bytes) and request lists (apart from the switch's one PATCH) are identical; the only new storage key is `investhesis.theme` (and `.unsaved` after a failure); `dev-server.log` and `api` logs (the `zz-api-logs` scan) show no theme value or settings body.
- **Mock needed** none.

### TC-E-1860
- **Level** E2E. **Priority** P1. **Technique** EP. **Covers** NFR-003, FR-003.
- **Pre** UT-D; each state reached through the real switch (`pickTheme('dark')`), not `applyScheme`; English and Thai (`switchInPlace`).
- **Input** Run the existing walkers (`stateTests` over `STATES`, `HC_STATES`, `TL_STATES`, `VC_STATES`, `VCG_STATES`, `VCM_STATES`, `SR_STATES`, `SS_STATES`) in Dark.
- **Expected** No axe violation in any state, English and Thai, in Light and Dark; the page is dark in every Dark run (`html.dark`); the colour-contrast rule is left out under the owner's decision (section 0, Q-1) and the report lists it as not verified.
- **Mock needed** none.

### TC-E-1861
- **Level** E2E. **Priority** P1. **Technique** BVA. **Covers** NFR-003.
- **Pre** Signed out; viewport 360 x 640, 320 x 568 and 1280 x 800; English and Thai.
- **Input** Open each auth page (`sign-in`, `forgot-password`, `check-email`, `link-expired`, `confirm` fallback, `reset-password` fallback).
- **Expected** The header row holds brand, theme button and language toggle on one line at 360 px and up with no horizontal scroll (`scrollWidth <= clientWidth`); the buttons are at least 24 px; at 320 px nothing is clipped (the row may wrap, none overlaps); the theme menu opens inside the viewport.
- **Mock needed** none.

### TC-E-1862
- **Level** E2E. **Priority** P1. **Technique** UC. **Covers** FR-001, NFR-003.
- **Pre** Signed-in U; `trackPointer` active; then signed out for the auth page.
- **Input** Account menu with keys only: open, ArrowDown to `Theme` items (order EN, TH, Light, Dark, System, Account, Sign out), Space on `Dark`, ArrowDown, Enter on `System`, Escape. Auth page: Tab to the button, Enter, ArrowDown, Enter.
- **Expected** The picks apply, the menu stays open after each pick and Escape returns focus to the account trigger; on the auth page the menu closes and focus returns to the theme button; no pointer event was used; every step shows a visible focus ring.
- **Mock needed** none.

### TC-E-1863
- **Level** E2E. **Priority** P2. **Technique** EG. **Covers** NFR-002.
- **Pre** Signed-in U on `/stocks` with 50 stocks (UT-C).
- **Input** Pick `Dark` and read `document.getAnimations()` and the computed transition of a button and a table row in the same task and after one frame.
- **Expected** Right after the switch no CSS transition or animation of the page is running (`getAnimations()` has none from colour transitions), `html` has `theme-switching`; after one frame the class is gone and a hover transition works again.
- **Mock needed** none.

### TC-E-1864
- **Level** E2E. **Priority** P1. **Technique** BVA. **Covers** NFR-001.
- **Pre** UT-C, signed in, `/stocks`, in `FINAL_SPECS` (`ut-perf.spec.ts`, runs alone like the other wall-clock specs).
- **Input** 30 switches (Light, Dark, System in rotation, OS dark for System), timing each from the click to the first frame in which `html` and the table background agree (`requestAnimationFrame` after the click).
- **Expected** p95 of the 30 is under 100 ms; the request count is 29 PATCH (one per real change; a repeated choice sends none) and nothing else; the figure is logged.
- **Mock needed** none.

### TC-E-1865
- **Level** E2E. **Priority** P1. **Technique** EG. **Covers** NFR-005.
- **Pre** Context `blocked-storage` (`addInitScript` makes `localStorage.getItem` and `setItem` throw); a second context with `investhesis.theme = "sepia"`.
- **Input** Load `/auth/sign-in` and `/stocks` (signed in with `storageState` replaced by cookies where possible); pick `Dark`; reload.
- **Expected** Both pages load with no console error and no error screen; the choice falls back to System; the pick recolours this page; after reload with blocked storage the page is back to System; with `sepia` stored the page is System and the value is replaced on the next valid pick.
- **Mock needed** `addInitScript`.

### TC-E-1866
- **Level** E2E. **Priority** P1. **Technique** EP. **Covers** FR-003.
- **Pre** Signed-in U with chains (`seedVcgD`); choice Dark.
- **Input** Open `/chains?view=graph`, a stock page, the filter sheet, a dialog, a menu and a toast; read computed colours and `color-scheme`.
- **Expected** The React Flow canvas background, node, edge and control colours resolve to the `.dark` tokens; the toast, sheet, dialog and menu use the dark surfaces; `getComputedStyle(html).colorScheme` is `dark` and a native scrollbar/`<select>` reports dark (`matchMedia('(prefers-color-scheme: dark)')` is not used for this check).
- **Mock needed** none.

### TC-E-1867
- **Level** E2E. **Priority** P2. **Technique** UC, 2U. **Covers** FR-005, UC-003.
- **Pre** Users U (account `dark`) and V (account `light`) in the same browser context.
- **Input** Sign in U, sign out, sign in V, sign out, sign in U; read the page scheme and storage after each step.
- **Expected** After each sign-in the account value is applied and stored; the sign-out page keeps the last scheme; a guest page forgets the user id so the next sign-in reads again (one `GET /settings` per sign-in, never two).
- **Mock needed** none.

### TC-E-1868
- **Level** E2E. **Priority** P2. **Technique** ST. **Covers** FR-006, NFR-005.
- **Pre** Signed-in U; `PATCH /settings` failing.
- **Input** Pick `Dark`; reload; sign out and in again with the API fixed.
- **Expected** After reload the page is dark (stored); after the next sign-in the unsaved `dark` still wins over the account value and Retry is still offered as it was on the first failure (**proposed**: no automatic re-save; see Q-3); once a Retry succeeds the mark is cleared and the account holds `dark`.
- **Mock needed** `page.route`.

### TC-E-1869
- **Level** E2E. **Priority** P2. **Technique** EP. **Covers** NFR-002, FR-002.
- **Pre** The existing helper `applyScheme(page, 'dark')` of `e2e/lib/hc.ts`.
- **Input** Call it before a walker visit on a page that has the store running; then `emulateMedia` back.
- **Expected** The helper still yields a dark page and the store listener does not undo it (the helper sets both the media preference and the class, ADR-008); `applyTheme` (which also waits for transitions) returns after `theme-switching` is gone.
- **Mock needed** none.

### TC-E-1870
- **Level** E2E. **Priority** P2. **Technique** EG. **Covers** FR-001, FR-008.
- **Pre** Signed-in U in Thai.
- **Input** Open the account menu; read names; pick `มืด`; switch language in place to English with the menu open.
- **Expected** Labels read `ธีม`, `สว่าง`, `มืด`, `ตามระบบ` and re-word in place to `Theme`, `Light`, `Dark`, `System` without closing the menu or changing the checked item; the trigger name stays `เมนูบัญชี` / `Account menu`.
- **Mock needed** none.

### TC-E-1871
- **Level** E2E. **Priority** P3. **Technique** EG. **Covers** FR-004.
- **Pre** Signed-in U; stored `dark`; JavaScript module loading delayed with `page.route` (the app bundle held for 2 s).
- **Input** Load `/stocks` and sample the background every frame until the bundle is released.
- **Expected** Every sampled frame (including before the bundle arrives, so before React runs) is dark: the inline script alone decides the first paint.
- **Mock needed** `page.route` delay.

## 7. Traceability

| Requirement | Cases |
|---|---|
| FR-001 switch, three choices, no reload, nothing lost | TC-U-1830, 1831, 1838, 1840; TC-C-1850, 1851, 1858; TC-E-1852, 1856, 1862, 1870 |
| FR-002 resolve, System live | TC-U-1810, 1815; TC-C-1852, 1853; TC-E-1853, 1869 |
| FR-003 applied everywhere, `color-scheme` | TC-U-1813, 1819, 1820; TC-C-1851, 1860, 1866, 1868; TC-E-1860, 1866 |
| FR-004 before first paint | TC-U-1818; TC-C-1864; TC-E-1850, 1851, 1871 |
| FR-005 order before account; account wins | TC-U-1811, 1834, 1835, 1836; TC-C-1854, 1855; TC-E-1851, 1854, 1856, 1858, 1867 |
| FR-006 account setting, save, Retry, 401, no-op | TC-U-1800..1807, 1830..1833; TC-A-1850..1854, 1856; TC-C-1856, 1857; TC-E-1852, 1857, 1858, 1868 |
| FR-007 across tabs | TC-U-1816; TC-C-1853; TC-E-1855 |
| FR-008 English and Thai wording | TC-U-1839; TC-C-1859, 1865; TC-E-1857, 1870 |
| FR-009 theme stays out of data | TC-C-1863; TC-A-1855; TC-E-1859 |
| NFR-001 performance (100 ms, 2 KB, no extra request) | TC-C-1853, 1867; TC-E-1864 |
| NFR-002 no flash, transitions suppressed | TC-U-1814; TC-C-1862, 1868; TC-E-1850, 1851, 1863, 1871 |
| NFR-003 accessibility, keyboard, 360 px | TC-U-1838, 1840; TC-C-1850, 1858; TC-E-1860, 1861, 1862 (contrast half not verifiable, Q-1) |
| NFR-004 privacy and strict validation | TC-U-1801, 1804, 1806; TC-A-1850..1852, 1857..1859; TC-E-1859 |
| NFR-005 robustness | TC-U-1812; TC-C-1854 (R9, R10), 1861, 1864; TC-E-1865 |
| UC-001 | TC-E-1852. UC-002: TC-E-1853. UC-003: TC-E-1854, 1867. UC-004: TC-E-1856 |

Every FR-001..FR-009 and NFR-001..NFR-005 has at least one case.

## 8. Coverage by technique and level

| Level | Cases |
|---|---|
| Unit (task contracts) | 31 (TC-U-1800..1840) |
| API and script | 10 (TC-A-1850..1859) |
| Component | 14 (TC-C-1850..1863) |
| Static | 5 (TC-C-1864..1868) |
| E2E | 22 (TC-E-1850..1871) |

Techniques: EP (every field and value), BVA (invalid theme values, 360/320 px, 2 KB, p95), DT
(decision tables 2.2, rules R1..R12), ST (table 2.1), UC (UC-001..004), 2U (two users, two devices),
CC (concurrent saves, stale answers), EG (throwing storage, blocked storage, 401, 500, sentinel in
logs, Data API).

## 9. Open points and proposed expectations

| Id | Point | Proposed |
|---|---|---|
| Q-1 | The colour-contrast results of the a11y walkers are relaxed by the owner's decision of 2026-12-07 (`e2e/lib/axe.ts`). NFR-003's contrast half cannot be checked | T-005 keeps the walkers running without `color-contrast`, the report states it, and the cases re-enable it when the tokens are retuned |
| Q-2 | The migration is `20261208000000`; if a later one lands first it takes the next free timestamp | TC-A-1859 reads the file by name pattern `*_user_theme.sql`, not by timestamp |
| Q-3 | After a failed save and a later sign-in, is the unsaved device choice re-sent automatically? Design says "wins until a retry succeeds" and names no automatic re-save | No automatic re-save (TC-E-1868); a Retry or a new switch saves it |
| Q-4 | `toast` copy on Retry failure | Raise the same toast again (ux-design.md); TC-C-1856 checks one toast per failure |
| Q-5 | The p95 budget of TC-E-1864 on a loaded machine | `ut-perf` runs in `FINAL_SPECS` on a quiet machine, like `vc-perf` |
