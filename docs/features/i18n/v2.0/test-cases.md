---
version: 2.0
status: draft
date: 2026-11-27
requires: requirements.md, design.md, ux-design.md, dev-plan.md
task: T-007
---

# Test Cases: Thai and English UI

Test design for [requirements.md](requirements.md), [design.md](design.md) and
[ux-design.md](ux-design.md). It keeps the 58 `TC-U-1000..1057` cases already written into tasks
T-001 to T-006 of [dev-plan.md](dev-plan.md) (same ids, none renumbered or redefined; section 3
indexes them) and adds three series: `TC-A-10xx` (API, database, privacy), `TC-C-10xx` (web
component and static) and `TC-E-10xx` (end to end). `software-tester-automation` (T-008) turns every
case into a test whose title starts with its id.

**ID scheme.** Every three-digit range is taken by earlier slices, so this slice uses the 1000 range
with one numbering per series: `TC-A-1000..1015`, `TC-C-1000..1045`, `TC-E-1000..1024`. `TC-U-10xx`
is owned by the task contracts. No id is reused across series.

## 0. Inputs, assumptions and conventions

| Source | Used for |
|---|---|
| requirements.md | FR-001..FR-013, NFR-001..NFR-006, UC-001..UC-004, OQ-1 (resolved in ux-design.md) |
| design.md | `/settings` contract, `detectLanguage`, `applyLanguage`, `syncAccountLanguage`, `labels.ts`, `messages.ts` (`ruleOf`, `problemText`), `format-date.ts`, ADR-001..012 |
| ux-design.md | account menu and auth toggle structure, toast copy, Thai lens catalogue, places to check at 360 px |
| dev-plan.md T-001..T-006 | the 58 `TC-U-10xx` cases (extended, not duplicated) |
| Earlier slices' test cases | house format and fixtures (`StubApi`, `makeStock`, `renderApp`, `apiAs`, `trackPointer`, `contrast.ts`, `STATES`, `HC_STATES`, `TL_STATES`, `VC_STATES`) |

Levels: **Unit** (domain and pure web helpers, in the task contracts), **API** (`app.inject` on the
real local database, or script level against the stack), **Component** (Testing Library, `StubApi`,
jsdom), **Static** (source or build scan), **E2E** (Playwright, real web + API + local Supabase,
admin-created users). Priority: P1 smoke, P2 regression, P3 edge. Technique: EP, BVA, DT (decision
table), ST (state transition), EG (error guessing), UC (use case), 2U (two users), CC
(concurrency).

**Case anatomy.** Level, Priority, Technique, Covers, Preconditions (**Pre**), Input, Expected
Output (**Expected**), **Mock needed**. Where the three documents are silent the expected value is
marked **(proposed)** and listed in section 9.

**Behaviour the cases rely on** (from design.md):

- Tests start in English (`test/setup.ts`, ADR-012); Thai cases use `renderInThai()` or
  `i18n.changeLanguage('th')`. "In Thai" below means that.
- The language lives in the i18next instance and `localStorage['investhesis.language']`; the
  account setting is `app.user_settings.language` (`en`, `th`, `NULL`).
- Language order of precedence before sign-in: stored, then browser (Thai tag before any English
  tag), then English. After sign-in the account setting, if not null, wins and is stored.
- The account setting is read once per signed-in user id per tab (ADR-004) and saved by one
  `PATCH /settings { language }` per switch.
- Canonical values, domain messages and API `detail` stay English. The web maps rules and codes to
  catalogue text. Dates are formatted from `YYYY-MM-DD` text (`27 Nov 2026`, `27 พ.ย. 2026`).
  Numbers stay `en-US` in both languages.

**Test data sets.**

| Set | Content |
|---|---|
| LG-A | Users U, V (random uuids per file). U has no settings row; V has `{ threshold 55, rate "35.120000", language "th" }`. |
| LG-B | 50 stocks (25 US, 25 TH), every lens set to a different canonical value in rotation, 10 held (mixed USD/THB), one list "Core" of 5, one chain "AI & Semis" with 6 stocks in three lanes, 3 thesis entries on one stock (dates `2026-11-27`, `2026-01-01`, `2024-02-29`). Built through the API (`apiAs`). |
| LG-C | Free text that must not change: ticker `AAPL`, `PTT`; name `Apple Inc`, `ปตท.`; theme `AI`; list `Core`; chain `AI & Semis`; note `Buy the dip <b>x</b>`. |
| LG-D | Language inputs: stored `th`/`en`/`TH`/`fr`/absent; `navigator.languages` `['th-TH','en']`, `['en-US','th']`, `['th']`, `['fr']`, `[]`. |
| LG-E | Problem codes: every code of the `problems` namespace plus `zz_unknown_code`; field errors with each `MESSAGES` rule. |
| LG-F | Dates: `2026-01-01`, `2026-11-27`, `2026-12-31`, `2024-02-29`, all twelve months; zones `Asia/Bangkok`, `America/Los_Angeles`, `Pacific/Kiritimati`, `Etc/GMT+12`. |

## 1. SUT definition

**System under test.** The Thai and English UI slice: the `language` setting
(`supabase/migrations/*_user_language.sql`, `SettingsPatch`, `apps/api/src/modules/settings/`); the
web i18n layer (`apps/web/src/i18n/`: instance, catalogues, `language.ts`, `use-language.ts`,
`sync-account-language.ts`, `labels.ts`, `messages.ts`), `lib/format-date.ts`, `language-switch.tsx`,
the account menu and auth layout, the font and `<html lang>`; and every translated screen of
`apps/web/src`.

| Part | Inputs | Outputs | Boundaries and invariants |
|---|---|---|---|
| `GET /settings` | bearer identity | 200 with `language` `"en" \| "th" \| null` | `null` without a row; never creates a row |
| `PATCH /settings { language }` | bearer identity, `"en"`, `"th"`, `null`, absent | 200 settings; 400 `validation_failed` on path `language`; 401; 503 | exactly two values plus null; absent keeps; `{}` writes nothing; other fields untouched; per-user |
| Backup and exports | existing routes | unchanged bodies | no `language` key; validates as `BackupV2` |
| Language selection | stored value, `navigator.languages`, account setting | language on screen, `<html lang>`, stored value | order of FR-003; one account read per user per tab; no write until the investor switches |
| Switch controls | click or key on the menu radio or toggle | page in the other language, one `PATCH` when signed in | no reload, no address change, forms keep input, current value is a no-op, toggle never empty |
| Catalogues and lookups | key, lens value, `MESSAGES` text, problem code, `YYYY-MM-DD` | text in the language | both bundles hold the same keys and variables; unknown input has a safe fallback; no English in Thai output |
| Data neutrality | any request, address, file, clipboard | canonical values | identical in both languages; order independent of language |
| Presentation | Thai text, 360 px | Noto Sans Thai after Geist; no overflow or clipping | self-hosted; subset only; AA unchanged |

**Invariants.** (1) A switch never sends a request except the one `PATCH /settings`. (2) What is
stored, sent, addressed, exported or copied is the same in both languages. (3) No text shown in
Thai is English apart from the allowlist (product name, codes, user text). (4) Order never depends
on language. (5) Nothing reaches a third party.

## 2. Business flows

```
Happy path:      sign in (English) -> account menu -> ไทย -> page Thai at once -> PATCH saved -> reload, still Thai
Alt flows:       auth page toggle before sign-in | browser prefers Thai | second device follows the account |
                 switch back to English | pick the current language (no-op) | no saved setting, keep screen language
Exception flows: PATCH fails (network, 5xx) -> toast + Retry | settings read fails after sign-in | localStorage throws |
                 unknown API problem code | unknown lens value | domain message the map cannot invert
Edge cases:      rapid th/en/th | switch with an open dialog and typed text | second user in the same tab |
                 sign-out then sign-in as a different user | Thai at 360 px | Thai dates across zones and leap day
```

## 3. Task-contract cases (indexed, not repeated)

| Task | Ids | Subject |
|---|---|---|
| T-001 | TC-U-1000..1006 | `SettingsPatch`, `/settings` read and save, isolation, backup without language |
| T-002 | TC-U-1010..1017 | `detectLanguage`, storage failure, `applyLanguage`, parity check, plurals |
| T-003 | TC-U-1020..1028 | menu switch, no-op, failed save, once-per-user sync, auth toggle, dialog input |
| T-004 | TC-U-1030..1038 | lens labels, `ruleOf`, `problemText`, dates, crumbs |
| T-005 | TC-U-1040..1047 | stocks, form, holding, auth pages, toasts, not-found in Thai |
| T-006 | TC-U-1050..1057 | filters, export, import, concentration, chains, theses, literal scan |

The `TC-A`, `TC-C` and `TC-E` cases below add what those do not: authentication and isolation at the
API, the database constraint and migration, every screen in Thai with leak checks, canonical
requests and files, ordering, catalogue and bundle checks, and real-browser accessibility, layout,
keyboard, timing and privacy.

## 4. API and database cases (TC-A-10xx)

### TC-A-1000
- **Level** API. **Priority** P1. **Technique** EP. **Covers** FR-002.
- **Pre** User U (LG-A), no settings row.
- **Input** `GET /settings`.
- **Expected** 200 `{ concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null, language: null }`; `app.user_settings` has no row for U afterwards.
- **Mock needed** none (real database, mock identity).

### TC-A-1001
- **Level** API. **Priority** P1. **Technique** EP. **Covers** FR-002.
- **Pre** User U, no row.
- **Input** `PATCH /settings { "language": "th" }`, then `GET /settings`, then `PATCH { "language": "en" }`.
- **Expected** Each PATCH 200 with `language` `th` then `en`; the GET returns `th` between them; the row exists with threshold 40 and rate null.
- **Mock needed** none.

### TC-A-1002
- **Level** API. **Priority** P1. **Technique** EP. **Covers** FR-002.
- **Pre** User with `{ language: "th", threshold 55, rate "35.120000" }` saved.
- **Input** `PATCH { "language": null }`.
- **Expected** 200, `language: null`, threshold 55 and rate `35.120000` and `usdThbRateUpdatedAt` unchanged; the column is `NULL`, not the text "null".
- **Mock needed** none.

### TC-A-1003
- **Level** API. **Priority** P1. **Technique** BVA, EG. **Covers** FR-002.
- **Pre** User with `language "th"` saved.
- **Input** One PATCH per value: `"TH"`, `"En"`, `"th-TH"`, `"fr"`, `""`, `" th"`, `"th "`, `1`, `true`, `["th"]`, `{}`.
- **Expected** Each is 400 `validation_failed` with `errors` holding one entry on path `language`; the `oneOf` message for strings reads `must be one of: en, th`; the stored language is still `th` after every call.
- **Mock needed** none.

### TC-A-1004
- **Level** API. **Priority** P2. **Technique** DT. **Covers** FR-002.
- **Pre** User with `{ threshold 55, rate "35.120000", language "th" }`.
- **Input** (a) `PATCH { concentrationThreshold: 60 }`; (b) `PATCH { usdThbRate: null }`; (c) `PATCH { language: "en", concentrationThreshold: 70 }`; (d) `PATCH { language: "invalid", concentrationThreshold: 80 }`.
- **Expected** (a) language stays `th`; (b) rate cleared, `usdThbRateUpdatedAt` null, language stays `th`; (c) both saved; (d) 400 and the threshold is still 70 (all-or-nothing).
- **Mock needed** none.

### TC-A-1005
- **Level** API. **Priority** P2. **Technique** EG. **Covers** FR-002.
- **Pre** User U, no row.
- **Input** `PATCH {}`; then (with a row holding `th`) `PATCH {}` again.
- **Expected** The first returns defaults with `language: null` and creates no row; the second returns `th` and does not move `usdThbRateUpdatedAt`.
- **Mock needed** none.

### TC-A-1006
- **Level** API. **Priority** P1. **Technique** EP. **Covers** FR-002, NFR-006.
- **Pre** Supabase-mode app with signed test tokens (`test/auth.ts`).
- **Input** `GET /settings` and `PATCH /settings { language: "th" }` with: no `Authorization`; a malformed token; an expired token; a token with the wrong audience; an anonymous-role token.
- **Expected** Every call is 401 `unauthenticated` with `WWW-Authenticate: Bearer`; no row is created or changed; with a valid token both calls are 200.
- **Mock needed** JWKS via `createLocalJWKSet`.

### TC-A-1007
- **Level** API. **Priority** P1. **Technique** 2U. **Covers** FR-002, NFR-006.
- **Pre** Users U and V (LG-A), V has `th`.
- **Input** U `PATCH { language: "en" }`; V `GET /settings`; V `PATCH { language: null }`; U `GET /settings`.
- **Expected** V still reads `th` after U's save; U still reads `en` after V clears; each user has exactly one row; no id from the request body or query can address another user's row.
- **Mock needed** none.

### TC-A-1008
- **Level** API. **Priority** P1. **Technique** EP. **Covers** FR-006.
- **Pre** User with stocks, a list, theses, settings `{ language "th" }`; a twin dataset for a second user with `language` null.
- **Input** `GET /exports/backup.json` and `/exports/backup.csv` for both users; the backup of the first user again after `PATCH { language: "en" }`.
- **Expected** `settings` holds only threshold and rate, no key `language` anywhere in the body (deep scan); the JSON validates against `BackupV2` with `formatVersion: 2`; the three bodies for equal data are byte-identical apart from the export timestamp and the file-name date; the CSV is byte-identical for all.
- **Mock needed** `AppDeps.now` fixed.

### TC-A-1009
- **Level** API (database). **Priority** P1. **Technique** BVA. **Covers** FR-002.
- **Pre** Local database, user rows seeded through `psql`.
- **Input** Direct SQL: `update app.user_settings set language = $1` for `'en'`, `'th'`, `NULL`, `'fr'`, `''`, `'TH'`, `'th '`; `insert` of a row with `'xx'`.
- **Expected** `'en'`, `'th'`, `NULL` succeed; the others fail with SQLSTATE 23514 on the language check; the failing statements leave the previous value.
- **Mock needed** none.

### TC-A-1010
- **Level** API (script). **Priority** P1. **Technique** EP. **Covers** FR-002, NFR-006.
- **Pre** A database migrated up to the previous migration, with settings rows holding thresholds and rates, then `20261127000000_user_language.sql` applied.
- **Input** Apply the migration; read the table; read `pg_class.relrowsecurity` and `pg_policies`; call the Data API with the anon key for `app.user_settings`.
- **Expected** Every old row has `language IS NULL` and unchanged threshold, rate and timestamps; the column is `text`, nullable, no default; RLS is on with no policy; the Data API refuses the table as before; `schema.drift.test.ts` passes.
- **Mock needed** none (stack running).

### TC-A-1011
- **Level** API. **Priority** P2. **Technique** EP. **Covers** FR-002.
- **Pre** App built with `/openapi.json` served.
- **Input** `GET /openapi.json`.
- **Expected** The `PATCH /settings` request schema has `language` with enum `en`, `th` and `null` allowed and not required; the 200 response schema has `language` (enum or null); both routes keep `bearerAuth`; no other path changes (snapshot of the path list equals the committed one plus nothing).
- **Mock needed** none.

### TC-A-1012
- **Level** API. **Priority** P2. **Technique** CC. **Covers** FR-002.
- **Pre** User U, no row.
- **Input** 20 concurrent `PATCH` calls alternating `th` and `en`, plus 5 concurrent first-time upserts for a new user.
- **Expected** Every response is 200 (no 500, no duplicate-key error); the final stored value is `th` or `en`; one row per user.
- **Mock needed** none.

### TC-A-1013
- **Level** API. **Priority** P2. **Technique** EG. **Covers** FR-009.
- **Pre** User with `language "th"`.
- **Input** Trigger one error of each kind: `POST /stocks` with a bad body (400), `GET /stocks/{random uuid}` (404), a duplicate `POST /lists` name (409), a request without a token (401), `GET /settings` with no database (503).
- **Expected** Each problem body is `application/problem+json` with English `detail` and the same `code` and `errors[].message` as for a user with `en` or no setting; the stored language changes no wording.
- **Mock needed** none (a `deps.db` of undefined for the 503).

### TC-A-1014
- **Level** API (log). **Priority** P2. **Technique** EG. **Covers** NFR-006.
- **Pre** Quiet `logStream` captured; supabase mode.
- **Input** `PATCH /settings { language: "th" }` with a failing repository (forced error) and a successful one; one successful `GET`.
- **Expected** No outbound HTTP call is made by the settings routes (HTTP agent spy sees none); the log lines hold no `authorization` or `cookie` value; the pg error serializer still drops `detail` and `where`.
- **Mock needed** repository stub for the failure; an HTTP spy.

### TC-A-1015
- **Level** API (script). **Priority** P3. **Technique** EG. **Covers** FR-002.
- **Pre** Stack running; `pnpm test:supabase`.
- **Input** The script-level suite adds: apply every migration from scratch (`db:reset`); run `schema.drift.test.ts`; insert and select the column through the API's owner role only.
- **Expected** The reset succeeds with the new migration last; drift test is green; `anon` and `authenticated` roles get no privilege on `app.user_settings.language`.
- **Mock needed** none.

## 5. Web component and static cases (TC-C-10xx)

### 5.1 Switch, sync and detection

### TC-C-1000
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-001, NFR-004.
- **Pre** Signed-in `renderApp('/stocks', emptyApi())`.
- **Input** Open the account menu.
- **Expected** A group labelled `Language` holds two `menuitemradio` items in the order `English`, `ไทย`; `English` is checked; the items carry `lang="en"` and `lang="th"`; the group is named by its label; Account and Sign out are still below it.
- **Mock needed** `StubApi`.

### TC-C-1001
- **Level** Component. **Priority** P1. **Technique** ST. **Covers** FR-001, FR-004.
- **Pre** As TC-C-1000 with 5 stocks, and a marker element obtained before the switch.
- **Input** Pick `ไทย`.
- **Expected** The heading, nav, table headers, the menu button name (`เมนูบัญชี`) and the group label (`ภาษา`) are Thai at once; `router.state.location` and `window.location` are unchanged; the marker node is the same object (no remount, no reload); `ไทย` is now checked; focus is on the menu button.
- **Mock needed** `StubApi` recording calls.

### TC-C-1002
- **Level** Component. **Priority** P1. **Technique** ST. **Covers** FR-001, FR-002, NFR-001.
- **Pre** As TC-C-1001.
- **Input** Pick `ไทย`, then pick `English`.
- **Expected** The page returns to English with identical text to the start; the call log shows exactly `PATCH /settings {"language":"th"}` then `PATCH /settings {"language":"en"}` and no other request after the switches (no `GET /stocks`, `/lists`, `/me`, `/settings`).
- **Mock needed** `StubApi`.

### TC-C-1003
- **Level** Component. **Priority** P2. **Technique** EG. **Covers** FR-001.
- **Pre** English on screen.
- **Input** Pick `English` in the menu; on an auth page press the pressed `English` toggle item.
- **Expected** Nothing changes, no request is sent, the toggle keeps one pressed item (never empty), no toast.
- **Mock needed** `StubApi`.

### TC-C-1004
- **Level** Component. **Priority** P2. **Technique** CC. **Covers** FR-001, FR-002.
- **Pre** Signed in, English.
- **Input** Pick `ไทย`, `English`, `ไทย` in three quick events, with the first PATCH held and released last.
- **Expected** The screen ends in Thai; the last call's body is `th`; a late success of an older PATCH does not change the language on screen; no error toast.
- **Mock needed** `StubApi` with controllable delay.

### TC-C-1005
- **Level** Component. **Priority** P1. **Technique** UC. **Covers** FR-001.
- **Pre** `/stocks/new` with the ticker `PTT` and name `ปตท.` typed and a select changed; a second case with an open thesis dialog holding a note.
- **Input** Switch to Thai through the menu.
- **Expected** Labels are Thai; typed ticker, name, select value and the note keep their values and focus stays where it was in the dialog; no validation error appears because of the switch.
- **Mock needed** `StubApi`.

### TC-C-1006
- **Level** Component. **Priority** P1. **Technique** ST. **Covers** FR-002.
- **Pre** Signed in; `PATCH /settings` scripted to fail with network error, then 500, then 200.
- **Input** Pick `ไทย` (fail); press Retry (fail); press Retry (success). A second run with 401.
- **Expected** The page stays Thai throughout; each failure shows a toast `บันทึกภาษาไม่สำเร็จ ภาษานี้จะใช้บนอุปกรณ์นี้จนกว่าจะลองอีกครั้ง` (English text when the switch was to English) with `ลองอีกครั้ง`; each Retry sends the same body; the success shows no toast; with 401 the api-client's session-ended path runs and no language toast shows.
- **Mock needed** `StubApi` scripted responses; `vi.mock('sonner')`.

### TC-C-1007
- **Level** Component. **Priority** P1. **Technique** DT. **Covers** FR-003.
- **Pre** `initI18n(detectLanguage(...))` then render the sign-in page, for each row of LG-D: stored `th` + `['en']` → th; stored `en` + `['th']` → en; stored `fr` + `['th']` → th; stored `TH` + `['en']` → en; absent + `['th-TH','en']` → th; absent + `['en-US','th']` → en; absent + `['th']` → th; absent + `['fr']` → en; absent + `[]` → en.
- **Input** Render the page.
- **Expected** The heading is in the language of the row on the first render (no flash of the other); `<html lang>` matches.
- **Mock needed** stubbed `navigator.languages` and `localStorage`.

### TC-C-1008
- **Level** Component. **Priority** P1. **Technique** ST. **Covers** FR-002, FR-003.
- **Pre** Stored `en`, browser `['en']`, account setting `th` in the stub; mock-free supabase fake client signed out.
- **Input** Sign in, then navigate across three pages and open the account menu.
- **Expected** After sign-in the area is Thai and `localStorage` holds `th`; the call log has exactly one `GET /settings` for the user; navigating and a form submit send none; sign-out returns the sign-in page to `th` (the stored value) and clears the memo, so a second sign-in reads `/settings` again.
- **Mock needed** `FakeAuthClient`, `StubApi`.

### TC-C-1009
- **Level** Component. **Priority** P1. **Technique** ST. **Covers** FR-003.
- **Pre** Screen in Thai (stored `th`); the account setting is `null`.
- **Input** Sign in; then switch to English.
- **Expected** After sign-in the area stays Thai and no `PATCH /settings` is sent; only after the switch is one `PATCH` sent with `en`.
- **Mock needed** `StubApi`.

### TC-C-1010
- **Level** Component. **Priority** P2. **Technique** EG. **Covers** FR-002, FR-003.
- **Pre** `GET /settings` fails (500, then network error); stored `th`.
- **Input** Sign in.
- **Expected** The area opens in Thai with no toast and no error page; the next sign-in tries the read again.
- **Mock needed** `StubApi`.

### TC-C-1011
- **Level** Component. **Priority** P2. **Technique** 2U. **Covers** FR-002, FR-003.
- **Pre** One tab: user U (account `th`) signs out, user V (account `null`) signs in.
- **Input** Sign-in flows in sequence.
- **Expected** V's first `GET /settings` is sent (memo is per user id); U's language does not persist as V's account setting; V sees the language on screen (stored `th`) and no `PATCH` is sent for V until V switches **(proposed)**.
- **Mock needed** `FakeAuthClient`, `StubApi`.

### TC-C-1012
- **Level** Component. **Priority** P2. **Technique** EG. **Covers** FR-001, FR-003.
- **Pre** `localStorage` getter and setter throw (private window).
- **Input** Start the app, switch to Thai on an auth page, then sign in and switch in the menu.
- **Expected** No exception reaches the user; the switch works for the session; detection falls back to the browser or English at start; nothing is persisted.
- **Mock needed** a throwing `Storage`.

### 5.2 Auth pages and the document

### TC-C-1013
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-001, NFR-004.
- **Pre** Signed-out routes: `/auth/sign-in`, `/auth/forgot-password`, `/auth/check-email`, `/auth/link-expired`, `/auth/reset-password`, and the not-found path under `/auth`.
- **Input** Render each.
- **Expected** Each has one group named `Language` (`ภาษา` in Thai) holding radios `English` and `ไทย` with their own `lang`; it sits before the form in DOM order; the brand row keeps brand and toggle together.
- **Mock needed** `FakeAuthClient.signedOut()`.

### TC-C-1014
- **Level** Component. **Priority** P1. **Technique** UC. **Covers** FR-001, FR-003.
- **Pre** Sign-in page with an email and a password typed.
- **Input** Press `ไทย`.
- **Expected** Labels, button, links and the decorative panel text are Thai; the typed email and password keep their values; the password stays masked; no API or auth call is made; the choice is stored in this browser only.
- **Mock needed** `FakeAuthClient`.

### TC-C-1015
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-004, FR-009.
- **Pre** Each auth page in Thai, including `ConfirmingScreen`, link-expired (email, recovery, unknown), `CheckEmailPanel` with Resend cooldown, reset-password errors `same_password`, `weak_password`, `link_invalid`.
- **Input** Drive each state.
- **Expected** Every heading, field label, hint, button, error, status and `aria-live` text is Thai; Resend cooldown text reads `<n>` seconds in Thai with Arabic digits; the focused h1 and the tab title are Thai.
- **Mock needed** `FakeAuthClient` scripted errors.

### TC-C-1016
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-012.
- **Pre** Signed-in app.
- **Input** Visit `/stocks`, `/lists`, `/concentration`, `/chains`, `/import-export`, a stock page and a list page; switch language on each.
- **Expected** `document.documentElement.lang` is `en` or `th` to match after every switch and navigation; `document.title` follows the page title in that language; the stock page's title uses the ticker; after the switch the title changes without a navigation.
- **Mock needed** `StubApi`.

### 5.3 Every screen in Thai

### TC-C-1017
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-004.
- **Pre** Signed in, Thai, LG-B (small subset).
- **Input** Render the app shell at `/stocks`; collapse the sidebar; open a nav tooltip; resize to a phone width and open the sidebar sheet.
- **Expected** Nav labels are `หุ้น`, `รายการ`, `การกระจุกตัว`, `ห่วงโซ่คุณค่า`, `นำเข้า/ส่งออก`; tooltips, the sidebar trigger's accessible name, the breadcrumb (with its `aria-label`) and the skeleton's text are Thai; Account menu item text and Sign out are Thai.
- **Mock needed** `StubApi`.

### TC-C-1018
- **Level** Component. **Priority** P1. **Technique** EP, BVA. **Covers** FR-004.
- **Pre** Thai; `/stocks` with 0, 1, 2 and 1000 stocks (generated).
- **Input** Render each; read the result line, empty state and the sr-only text.
- **Expected** Counts read `0 หุ้น`, `1 หุ้น`, `2 หุ้น`, `1,000 หุ้น` (no plural suffix in Thai); in English `0 stocks`, `1 stock`, `2 stocks`, `1,000 stocks`; the empty state, Add stock and Import buttons, the table headers (wrapping, never truncated: no `truncate` on headers) and row action labels are Thai.
- **Mock needed** `StubApi`, `makeStock`.

### TC-C-1019
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-004, FR-005, FR-011.
- **Pre** Thai; a held stock, an unheld stock, a held stock with unknown amounts.
- **Input** Open `/stocks/:id` for each; open Mark as held, Edit holding, Stop holding.
- **Expected** Card states read `ถือ`, `ไม่ได้ถือ`, `ถือ ไม่ทราบจำนวน`; dialogs, buttons and the 5 s Undo toast are Thai (`เลิกทำ`); numbers and money stay `1,234.5000` style, `฿1,234,567.89`, `USD` and `THB` unchanged; Cost still equals shares x average cost exactly.
- **Mock needed** `StubApi`.

### TC-C-1020
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-004, FR-005, FR-008.
- **Pre** Thai; `/stocks/new` and `/stocks/:id/edit`.
- **Input** Walk every section; open each select; submit empty; submit a bad ticker.
- **Expected** Section titles, labels, placeholders, help text, `Not set` (`ไม่ระบุ`), every select option of the 14 lenses (Thai names and values from the approved catalogue), the Holding card, the TagInput hints and the `Save` and `Cancel` buttons are Thai; field errors are Thai; a toast `No changes to save` equivalent is Thai.
- **Mock needed** `StubApi`.

### TC-C-1021
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-004.
- **Pre** Thai; `/lists`, `/lists/:id` with members, empty list.
- **Input** Create, rename, delete a list; add and remove a stock with Undo; open the picker.
- **Expected** Page text, dialogs, the picker (`AddStockPicker` search placeholder and empty text), menus, toasts and the focus-return behaviour are Thai and unchanged in structure; a list named `Core` stays `Core`.
- **Mock needed** `StubApi`.

### TC-C-1022
- **Level** Component. **Priority** P1. **Technique** DT. **Covers** FR-004, FR-009.
- **Pre** Thai; import wizard with `mixed.csv`-like fixtures and each problem code (`file_too_many_rows`, unsupported type, over 1 MB, empty file, bad encoding, missing columns, `list_name_taken`, `network_error`).
- **Input** Walk file, review and done; trigger each problem; download a template.
- **Expected** Steps, statuses, duplicate options, row error messages by code, the `ignoredColumns` note, error counts (`text-foreground` with icon), buttons and the done summary are Thai; each problem code shows its own Thai entry; no raw code is shown; template download buttons are Thai.
- **Mock needed** `StubApi` with `"DOWNLOAD /path"`.

### TC-C-1023
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-004, FR-005.
- **Pre** Thai; `/stocks` with filters.
- **Input** Open the Filters sheet; tick a value in three sections; clear; read the Filters button.
- **Expected** The sheet title, 18 section headings (wrapping), checkbox names in the order `<value>, <N> หุ้น` with the value in Thai (`ต้นน้ำ, 2 หุ้น`), `ไม่ระบุ` last and italic, the result line, the Clear control and the button name (`ตัวกรอง 2 ใช้งานอยู่` equivalent from the catalogue) are Thai; the address carries canonical values (`valueChainPosition=Upstream`).
- **Mock needed** `StubApi`.

### TC-C-1024
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-004, FR-005, FR-011.
- **Pre** Thai; `/concentration` with LG-B (held mix, rate saved) and again with a USD holding and no rate.
- **Input** Change Scope, Group by (all 16 lenses) and Measure; open Settings; save a threshold.
- **Expected** The 16 lens options and the group names are Thai; `เกิน 40%` replaces `Over 40%` with the same icon; notes for left-out USD holdings and multi-value lenses are Thai; settings dialog labels, `Clear rate` and errors are Thai; percentages and THB amounts keep `41.3%`, `฿175,200.00`.
- **Mock needed** `StubApi`.

### TC-C-1025
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-004, FR-005, FR-011.
- **Pre** Thai; `/chains` with the VC-A style dataset (three lanes, Integrated, No position, a left-out line).
- **Input** Render; open Rename; type an existing name; merge; save.
- **Expected** Lane names `ต้นน้ำ`, `กลางน้ำ`, `ปลายน้ำ`, `ครบวงจร`, `ไม่มี` (No position), the counts line, the left-out line, the merge prompt and toasts (`Renamed to X · N stocks changed` equivalent) are Thai; chain names like `AI & Semis` stay as typed; links keep canonical address parameters.
- **Mock needed** `serverApi` of the chains slice.

### TC-C-1026
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-004, FR-005, FR-010.
- **Pre** Thai; a stock with entries dated `2026-11-27`, `2026-01-01`, `2024-02-29` and one with an edit.
- **Input** Open the thesis section; add, edit and delete an entry (Undo within 5 s); read the dialog.
- **Expected** Type labels `ซื้อ`, `ขาย`, `อัปเดต`, `ทบทวน`; the section, empty state, skeleton, load-error with `Retry`, the Edited marker, dialog labels and validation text, delete confirmation and the toast are Thai; dates read `27 พ.ย. 2026`, `1 ม.ค. 2026`, `29 ก.พ. 2024`; the note text (`Buy the dip <b>x</b>`) renders as typed text.
- **Mock needed** `StubApi`.

### TC-C-1027
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-004.
- **Pre** Thai; paths `/nope`, `/stocks/nope/extra`, `/lists/missing` with a 404 loader, a thrown loader error, `RouteError` for paths under `/lists`.
- **Input** Render each.
- **Expected** Not-found and error pages, their buttons (`Reload`, link to `/lists`) and the tab title are Thai.
- **Mock needed** `StubApi`.

### TC-C-1028
- **Level** Component. **Priority** P1. **Technique** EG. **Covers** FR-004, NFR-003.
- **Pre** Thai; every screen of TC-C-1017..1027 rendered with LG-B and LG-C data.
- **Input** For each rendered screen, collect visible text nodes, and `aria-label`, `title`, `placeholder` and `alt` values and sr-only text.
- **Expected** No text matches `[A-Za-z]{3,}` unless it is in the allowlist (product name `Investhesis`, tickers, company names, market and exchange codes, index names, currency codes, themes, list and chain names, the language option `English`, user note text); each failure names the screen and the text.
- **Mock needed** `StubApi`.

### 5.4 Data stays language-neutral

### TC-C-1029
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-005.
- **Pre** Thai; LG-B.
- **Input** Read the Sector, Size and Position cells in the table, the stock page, the form options, the Filters sheet, concentration group names and chain lanes; add a stock whose value is not in the catalogue (`Quasar`).
- **Expected** Every lens name and value reads the Thai catalogue entry; market `TH`, exchange `SET`, index names, `USD`/`THB`, themes, chain names and list names are not translated; the unknown value shows as stored (`Quasar`) with no error.
- **Mock needed** `StubApi`.

### TC-C-1030
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-006.
- **Pre** The same flows run once in English and once in Thai with the same inputs: create a stock, patch a stock, add to a list, save a holding, save settings, add a thesis, rename a chain, import confirm.
- **Input** Perform the flows and record request bodies and query strings.
- **Expected** Every body and path is deep-equal between the two runs (`valueChainPosition: "Upstream"`, never `ต้นน้ำ`); only the one `PATCH /settings` for the switch itself differs.
- **Mock needed** `StubApi` call log.

### TC-C-1031
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-006.
- **Pre** Thai; `/stocks?market=TH&valueChainPosition=Upstream&valueChainPosition=&q=PT&sort=size&dir=desc`; `/concentration?scope=held&lens=moat&measure=value`.
- **Input** Render in Thai; read the address after interactions; copy `location.href`; render it in English.
- **Expected** The address never contains Thai text or percent-encoded Thai; the English render shows the same rows, the same checked filters, the same scope, lens and measure, and the same sort; `replace` navigation is used as before.
- **Mock needed** `StubApi`.

### TC-C-1032
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-006.
- **Pre** LG-B in both languages.
- **Input** Export CSV; Copy table; download the backup JSON and CSV; download the import templates; build the error-rows CSV from a fixed import preview.
- **Expected** For each artefact the bytes (as string compare, BOM and CRLF included) are identical between English and Thai; the file name keeps `investhesis-stocks-YYYY-MM-DD.csv`; the clipboard text has canonical values and English column names; the toast text (not the file) is the only thing that differs.
- **Mock needed** `navigator.clipboard` spy, `saveFile` spy, `StubApi`.

### TC-C-1033
- **Level** Component. **Priority** P1. **Technique** EP, DT. **Covers** FR-007.
- **Pre** LG-B.
- **Input** Sort `/stocks` by each lens column in both directions in English, record the ticker order; switch to Thai and read the order; record the Filters sheet option order for three lenses and the concentration group order for a tie (two groups of equal size) and for all 16 lenses in `CONCENTRATION_LENSES` order.
- **Expected** All orders are identical before and after the switch and between a fresh English and a fresh Thai render; no `localeCompare('th')` or sort by label occurs; user-text ties keep their current rule.
- **Mock needed** `StubApi`.

### 5.5 Messages, problems, dates, numbers

### TC-C-1034
- **Level** Component. **Priority** P1. **Technique** DT, BVA. **Covers** FR-008.
- **Pre** Thai; forms of the stock, holding, settings dialog, list name dialog, thesis dialog and chain-rename dialog.
- **Input** Submit one failing value per `MESSAGES` rule in LG-E (required, `oneOf`, exchange for market, index for market, ticker pattern, lengths at 40, 41, 60, 61 and 80 code points, negative, non-numeric, 7 decimals, threshold 0, 1, 100, 101, a future thesis date, a target price of `0`, an empty chain name).
- **Expected** Each error shows beside its field in Thai, looked up by rule, with parameters (the `oneOf` values) filled; the same inputs in English read the domain's English text; a value at the limit shows no error; the same rule on the server side (`errors[].message`) shows the same Thai text.
- **Mock needed** `StubApi`.

### TC-C-1035
- **Level** Component. **Priority** P1. **Technique** DT. **Covers** FR-009.
- **Pre** Thai; a route action or loader for each call site that handles problems.
- **Input** Make the API answer with every code of LG-E: `list_name_taken`, `stock_exists` (with `existingStockId`), `already_in_list`, `chain_exists`, `chain_not_found`, `thesis_exists`, `not_found` (also on thesis add versus edit), `validation_failed` with field errors, the import file codes, `network_error`, 401 `unauthenticated`, 503 `db_unavailable`, 500, and `zz_unknown_code`.
- **Expected** Each code shows its own Thai catalogue text (the existing links and actions, such as the existing-stock link, remain); `zz_unknown_code` and a status-only failure show the generic Thai text, never the code or the English `detail`; a field error whose message `ruleOf` cannot match shows the generic validation text; Supabase auth errors (`invalid_credentials`, `email_not_confirmed`, `over_request_rate_limit`, `weak_password`, `same_password`, `link_invalid`) show Thai.
- **Mock needed** `StubApi`, `FakeAuthClient`.

### TC-C-1036
- **Level** Component. **Priority** P1. **Technique** BVA, EG. **Covers** FR-010.
- **Pre** Process zones set in turn from LG-F (`TZ`, or a mocked `Intl` offset).
- **Input** Render thesis dates `2026-01-01`, `2026-11-27`, `2026-12-31`, `2024-02-29`, one date per month, and an instant `2026-11-27T20:30:00.000Z` for each zone.
- **Expected** English `1 Jan 2026`, `27 Nov 2026`, `31 Dec 2026`, `29 Feb 2024`; Thai `1 ม.ค. 2026`, `27 พ.ย. 2026`, `31 ธ.ค. 2026`, `29 ก.พ. 2024` with the twelve Thai abbreviations; the year is never `2569` or `2567`; text dates do not move in any zone; instants show the day in the browser's zone in both languages; the `tabular-nums` class stays.
- **Mock needed** time-zone control.

### TC-C-1037
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** FR-011.
- **Pre** Thai and English renders of the holding card, stock table Held column, concentration values and chain values.
- **Input** Read every number, money and percent string.
- **Expected** Strings are identical across languages (`1,234.5`, `฿1,234,567.89`, `41.3%`, `1,000`); no Thai digits (`๑`-`๙`); no floats are introduced (decimal strings pass through `number-format.ts`); the currency codes `USD` and `THB` read as before.
- **Mock needed** `StubApi`.

### 5.6 Catalogue, build and static checks

### TC-C-1038
- **Level** Static. **Priority** P1. **Technique** EP. **Covers** NFR-003.
- **Pre** The catalogues under `apps/web/src/i18n/locales/`.
- **Input** The completeness suite plus mutated copies of the catalogue (a key removed from `th`, an extra key in `th`, a changed `{{count}}` to `{{n}}`, an empty string, a missing plural form, a Thai `_one` key).
- **Expected** The tree passes; each mutation fails naming the namespace and key; Thai may omit `_one`/`_few`; every `LENS_VALUES` entry, `MESSAGES` key and problem code has an entry in both languages; lens value keys contain no `.` or `:`.
- **Mock needed** none (mutations built in memory).

### TC-C-1039
- **Level** Static. **Priority** P1. **Technique** EP. **Covers** NFR-005.
- **Pre** A type-check fixture file `apps/web/src/i18n/types.fixture.ts` compiled by `tsc -b` with `@ts-expect-error` lines.
- **Input** `t('stocks:doesNotExist')`, `t('stocks:count', {})` (missing `count`), `t('common:nope')`, a valid call.
- **Expected** The three invalid calls are type errors (their `@ts-expect-error` lines are used, so an unused one fails `pnpm typecheck`); the valid call compiles; `pnpm typecheck` is green.
- **Mock needed** none.

### TC-C-1040
- **Level** Static. **Priority** P1. **Technique** EP, EG. **Covers** NFR-003.
- **Pre** `oxc-parser` scan of `apps/web/src/**/*.tsx?` (no tests, no `components/ui/`).
- **Input** The tree; then fixtures with an English JSX text, an English `aria-label`, `placeholder`, `title`, `alt`, a multi-line JSX string, a template literal in `toast.error`, and an allowlisted literal.
- **Expected** The tree has no finding; each fixture literal is reported with file and line; the allowlisted literal passes; the allowlist file has at most the reviewed entries (a size ceiling in the test, **proposed**: 30) and each entry has a reason.
- **Mock needed** fixture sources in memory.

### TC-C-1041
- **Level** Static (build). **Priority** P1. **Technique** BVA. **Covers** NFR-002.
- **Pre** `pnpm --filter @investhesis/web build`.
- **Input** gzip the two catalogue sets as bundled (sum of `locales/en/*.json` and `locales/th/*.json` after minification) and every WOFF2 file in `dist` that comes from `@fontsource-variable/noto-sans-thai`.
- **Expected** The catalogues together add at most 40 kB gzipped to the entry JavaScript (compare against the size recorded before the slice, logged); each Thai font file is at most 60 kB; the Thai subset file only (no Latin, no Vietnamese) is emitted; the figures are logged.
- **Mock needed** none.

### TC-C-1042
- **Level** Static (build). **Priority** P1. **Technique** EG. **Covers** NFR-006, FR-013.
- **Pre** The build output and `package.json`.
- **Input** Scan `dist/**/*.{js,css,html}` for `http(s)://` URLs; scan `apps/web/package.json` dependencies; scan `src/i18n/` and `main.tsx` for `fetch`, `XMLHttpRequest`, `navigator.sendBeacon`.
- **Expected** No URL to `fonts.googleapis.com`, `fonts.gstatic.com`, a CDN or a translation host (known library constants such as w3.org namespaces are allowlisted by exact string); no `i18next-http-backend`, `i18next-browser-languagedetector` or analytics package; no network call in the i18n code; the font `@font-face` `src` is a relative asset URL.
- **Mock needed** none.

### TC-C-1043
- **Level** Static. **Priority** P1. **Technique** EP. **Covers** FR-013.
- **Pre** `src/index.css` and `main.tsx`.
- **Input** Parse the `--font-sans` token and the font imports.
- **Expected** `--font-sans` lists `'Geist Variable'` first and `'Noto Sans Thai Variable'` after it, then a generic family; `main.tsx` imports `@fontsource-variable/noto-sans-thai/thai.css` (the Thai subset file, not the full index CSS); the `@font-face` has a `unicode-range` covering U+0E01-0E5B.
- **Mock needed** none.

### TC-C-1044
- **Level** Static. **Priority** P2. **Technique** EG. **Covers** NFR-004.
- **Pre** Source scan of `apps/web/src` outside `components/ui/` and tests.
- **Input** Find elements whose class list has `truncate`, `line-clamp-*` or `overflow-hidden` together with `leading-none` or `leading-tight`.
- **Expected** Only the two reviewed sites named in ux-design.md (account menu summary and one badge) are found and they are in an allowlist; any new site fails the test with its file and line.
- **Mock needed** none.

### TC-C-1045
- **Level** Component. **Priority** P1. **Technique** EP. **Covers** NFR-001, NFR-006.
- **Pre** `StubApi` call log; Thai and English.
- **Input** Open each page in turn, in each language, from a fresh render; switch language ten times on `/stocks` with 50 stocks.
- **Expected** Opening a page sends only the page's own reads (as in earlier slices) and no request for a catalogue, language file or font (call log and `fetch` spy); the ten switches send ten `PATCH /settings` and nothing else; the test harness starts in `en` and `afterEach` restores it (a second test in the same file sees English); `renderInThai()` returns a Thai render.
- **Mock needed** `StubApi`, `fetch` spy.

## 6. End-to-end cases (TC-E-10xx)

All specs create users through the Admin API (`confirmedUser`), seed through `apiAs`, and put shared
helpers in `e2e/lib/i18n.ts`. The Thai variants walk `STATES`, `HC_STATES`, `TL_STATES` and
`VC_STATES` of `e2e/lib/states.ts` plus the auth pages. Browser contexts set `locale` explicitly
(`en-US` unless a case says otherwise).

### TC-E-1000
- **Level** E2E. **Priority** P1. **Technique** UC. **Covers** FR-001, FR-002, FR-012.
- **Pre** Fresh user U, signed in, `/stocks` with 5 stocks, locale `en-US`.
- **Input** Account menu, pick `ไทย`; read `<html lang>`, heading, tab title; record requests; reload.
- **Expected** The page is Thai at once with the same URL; `html lang="th"`; the tab title is Thai; exactly one `PATCH /settings` with `{"language":"th"}` and no other request during the switch; `GET /settings` through the API returns `th`; after reload the page is Thai.
- **Mock needed** none (real stack).

### TC-E-1001
- **Level** E2E. **Priority** P1. **Technique** UC. **Covers** FR-001, FR-003.
- **Pre** Signed out, locale `en-US`, an account (U) with saved language `th`.
- **Input** Open `/auth/sign-in`; type email; press `ไทย`; reload; press `English`; type credentials; sign in.
- **Expected** The page is Thai with the typed email kept; after reload the page is Thai (remembered in this browser); on every auth page (sign-in, forgot-password, check-email, link-expired, reset-password through a real email link) the toggle is present; after sign-in the account setting `th` wins even though `English` was the last pick; the browser's stored value becomes `th`; no request is sent by the toggle itself.
- **Mock needed** none.

### TC-E-1002
- **Level** E2E. **Priority** P1. **Technique** UC. **Covers** FR-002, FR-003, UC-001.
- **Pre** User U with no saved language; two browser contexts A and B (separate storage), both locale `en-US`.
- **Input** In A: sign in, switch to Thai. In B: sign in as U. In B: switch to English. In A: sign out, sign in again.
- **Expected** B opens in Thai after sign-in (account setting, not browser); B's switch saves `en`; A shows Thai until it signs in again and then shows English (the setting is read at sign-in, not live); there is never a reload on a switch.
- **Mock needed** none.

### TC-E-1003
- **Level** E2E. **Priority** P1. **Technique** DT. **Covers** FR-003, NFR-006.
- **Pre** Empty storage; contexts with `locale` and `Accept-Language`: `th-TH`; `th`; `en-US`; `fr-FR`; and a context overriding `navigator.languages` to `['en-US','th']`.
- **Input** Open `/auth/sign-in` in each.
- **Expected** `th-TH` and `th` show Thai; `en-US` and `fr-FR` show English; `['en-US','th']` shows English (English tag first); `<html lang>` matches; after the first load no `PATCH` or other write happens.
- **Mock needed** none.

### TC-E-1004
- **Level** E2E. **Priority** P2. **Technique** ST. **Covers** FR-002.
- **Pre** User U signed in; `PATCH /settings` blocked by `page.route` (abort), then continued.
- **Input** Pick `ไทย`; read the toast; press Retry while still blocked; unblock; press Retry; reload.
- **Expected** The page stays Thai; the error toast appears twice with the Thai copy (the first switch from English shows the English copy); the third attempt shows no toast; `GET /settings` returns `th` afterwards; before it succeeds, a reload keeps Thai through the browser's stored value and the account stays unchanged **(proposed)**.
- **Mock needed** `page.route`.

### TC-E-1005
- **Level** E2E. **Priority** P1. **Technique** UC. **Covers** FR-004, FR-005, UC-002.
- **Pre** User U, language `th`, dataset LG-B and LG-C; locale `en-US`.
- **Input** Visit `/stocks`, `/stocks/new`, a stock page, `/stocks/:id/edit`, `/lists`, a list page, `/import-export` (wizard to the review step with a mixed CSV), `/concentration` (each lens), `/chains`, `/nope`; open the Filters sheet, a dialog per page and each menu.
- **Expected** Every page's headings, labels, buttons, empty and loading texts, toasts and dialogs are Thai; lens names and values are Thai; tickers, names, themes, list and chain names, market and exchange codes are as typed; the English-leak check of TC-C-1028 (visible text and aria attributes) passes on each screen in the real browser.
- **Mock needed** none.

### TC-E-1006
- **Level** E2E. **Priority** P1. **Technique** UC. **Covers** FR-006, UC-004.
- **Pre** Two users U1 (English) and U2 (Thai) with the same seeded data (LG-B) and timezone `Asia/Bangkok`.
- **Input** For each user: export CSV from `/stocks`, from a list and from `/concentration` filters; copy the table to the clipboard; download `/exports/backup.json` and `.csv`; download both import templates; import `mixed.csv` and download the error-rows CSV; import the prototype CSV.
- **Expected** Each pair of files is byte-identical (backup JSON compared after removing the export timestamp); file names keep `YYYY-MM-DD`; the imported stocks are the same through the API for both users; Thai users get Thai toasts only.
- **Mock needed** clipboard permission granted.

### TC-E-1007
- **Level** E2E. **Priority** P1. **Technique** UC. **Covers** FR-006.
- **Pre** User U in Thai with a filtered `/stocks` view (market, two lens values, `Not set`, search, sort by size descending), a `/concentration?scope=held&lens=moat&measure=value` view and a `/chains?scope=<listId>` view.
- **Input** Copy each URL; open it in a second context signed in as U but in English (set the stored language to `en` before sign-in override, then reload).
- **Expected** The URLs contain only canonical values; the English page shows the same rows, ticks, group order and scope; no Thai appears in any URL.
- **Mock needed** none.

### TC-E-1008
- **Level** E2E. **Priority** P1. **Technique** EP. **Covers** FR-007.
- **Pre** User U with LG-B.
- **Input** For `/stocks` sorted by each of the 14 lens columns ascending and descending, read the ticker order in English; switch to Thai without leaving; read again; read the Filters sheet option order for four lenses and the concentration group order for all 16 lenses in both languages.
- **Expected** All sequences are identical before and after the switch; the Filters option order and the lens order equal the English order; equal-size groups keep their tie rule.
- **Mock needed** none.

### TC-E-1009
- **Level** E2E. **Priority** P1. **Technique** EP. **Covers** NFR-004.
- **Pre** Axe configuration of the earlier slices (AA ruleset, light and dark where they run both), account menu left out where finding F-5 says; user language `th` in one project and `en` in the other.
- **Input** Run axe on every screen of `STATES`, `HC_STATES`, `TL_STATES`, `VC_STATES`, the auth pages (including the toggle) and with the account menu open (Language group included, if F-5 is not hit by the group **(proposed)**).
- **Expected** No violation in Thai beyond what English has today (same rule ids and targets as the English baseline); the new toggle and the menu radios add no violation; the `lang` attributes on the options pass `valid-lang` and `html-has-lang`/`html-lang-valid`.
- **Mock needed** none.

### TC-E-1010
- **Level** E2E. **Priority** P1. **Technique** BVA. **Covers** NFR-004.
- **Pre** `e2e/lib/contrast.ts` (computed colour, tints composited over the real parent); Thai and English; light and dark.
- **Input** Measure: the pressed and unpressed toggle items, the checked and highlighted menu radio, the `เกิน N%` badge, the Thai error text, the `ไม่ระบุ` italic option, the toast Retry action, the focus ring on the toggle.
- **Expected** Text is at least 4.5:1, UI components and focus indicators at least 3:1, and every Thai figure equals the English one for the same element (the colours do not depend on language); the pressed toggle item meets AA in both themes.
- **Mock needed** none.

### TC-E-1011
- **Level** E2E. **Priority** P1. **Technique** BVA. **Covers** NFR-004.
- **Pre** Viewport 360 x 740, language `th`, `STATES`, `HC_STATES`, `TL_STATES`, `VC_STATES`, auth pages, the Filters sheet (bottom sheet), the account menu, the sidebar sheet.
- **Input** Visit each; scroll to the end; read `documentElement.scrollWidth` and each flagged element.
- **Expected** No horizontal page scroll (`scrollWidth <= clientWidth`); the brand and toggle fit on one line on auth pages; no control is cut off; for elements with `truncate`, `line-clamp-*` or `overflow-hidden`, `scrollHeight <= clientHeight + 1` unless the element is a one-line `truncate` text (the trigger of the Group by select truncates with the full name in the options); the account menu summary and the badge with `leading-tight`/`leading-none` do not clip Thai tone marks (bounding box of the text contains the glyph box); header buttons wrap per the page's rule.
- **Mock needed** none.

### TC-E-1012
- **Level** E2E. **Priority** P2. **Technique** EG. **Covers** NFR-004.
- **Pre** Viewport 1280 x 800, language `th`, collapsed icon sidebar.
- **Input** Hover each nav item; read the stock table headers and Filters sheet headings.
- **Expected** Tooltips show the short Thai labels fully; table headers wrap to two lines and are not truncated (`textOverflow` is not `ellipsis` on headers); sheet headings wrap; nothing overlaps its neighbour.
- **Mock needed** none.

### TC-E-1013
- **Level** E2E. **Priority** P1. **Technique** UC. **Covers** FR-001, NFR-004.
- **Pre** Signed in, English, `trackPointer` proves no pointer events.
- **Input** Keyboard only: Tab to the account menu button, Enter, ArrowDown to the Language group, ArrowDown to `ไทย`, Enter; then repeat to pick `English`; then open the menu and press Escape.
- **Expected** The items are reachable in the written order; Enter picks and closes the menu; focus returns to the menu button; the page changes language; Escape closes without a change; the current item is announced as checked (`aria-checked`); the focus ring is visible.
- **Mock needed** none.

### TC-E-1014
- **Level** E2E. **Priority** P1. **Technique** UC. **Covers** FR-001, NFR-004.
- **Pre** `/auth/sign-in`, English, no pointer.
- **Input** Tab from the page start; ArrowRight; Space; ArrowLeft; Space on the pressed item; continue Tab.
- **Expected** The toggle is the first stop and comes before the email field; arrows move the roving focus; Space picks; Space on the pressed item leaves it pressed (never empty); the form keeps typed text; focus is not lost on the switch.
- **Mock needed** none.

### TC-E-1015
- **Level** E2E. **Priority** P1. **Technique** EG. **Covers** NFR-006, NFR-001, FR-013.
- **Pre** All requests recorded (`page.on('request')`), a fresh context per run; one English-only session and one Thai session.
- **Input** Walk auth pages, sign in, visit the five main pages, switch language both ways, export a CSV.
- **Expected** Every request goes to the web origin, the API origin or the local Supabase origin; none to `fonts.googleapis.com`, `fonts.gstatic.com` or any other host; no request fetches a `.json` catalogue or `locales`; no request URL, header or body holds the language except the `PATCH /settings` body; the Noto Sans Thai file is requested from the web origin only in the Thai session and only once Thai text is on screen (it is not requested in the English-only session **(proposed: unicode-range loading)**); the dev server log (without `[vite]` lines) has no sentinel typed text.
- **Mock needed** none.

### TC-E-1016
- **Level** E2E. **Priority** P1. **Technique** BVA. **Covers** NFR-001.
- **Pre** User U with 50 stocks (25 US, 25 TH) on `/stocks`; Chromium.
- **Input** 30 switches alternating `ไทย` and `English` through the account menu; time each from the click's dispatch to the first frame in which the page heading and the 50th row's lens cell show the new language (`performance.now`, `requestAnimationFrame` poll); record request counts.
- **Expected** p95 of the 30 timings is at most 200 ms (the figure and the median are logged); exactly 30 `PATCH /settings` and no other request in the interval; no long task over 200 ms **(proposed)**.
- **Mock needed** none.

### TC-E-1017
- **Level** E2E. **Priority** P1. **Technique** EP. **Covers** FR-001, NFR-001.
- **Pre** User U on `/concentration`, on `/stocks` with the Filters sheet open, and on a stock page with the thesis dialog open and text typed.
- **Input** Switch to Thai on each.
- **Expected** The sheet stays open with its ticks; the dialog stays open and the typed text is kept; focus is not lost; no request except one `PATCH`; the address (including the query string) is unchanged.
- **Mock needed** none.

### TC-E-1018
- **Level** E2E. **Priority** P1. **Technique** BVA. **Covers** FR-010.
- **Pre** User U with the three thesis entries of LG-B; separate contexts with `timezoneId` `Asia/Bangkok`, `America/Los_Angeles`, `Pacific/Kiritimati`, `Etc/GMT+12`; language `th` and `en`.
- **Input** Open the stock page; read the entry dates; add an entry dated today; read the "Edited" marker date.
- **Expected** Dates read `27 พ.ย. 2026`, `1 ม.ค. 2026`, `29 ก.พ. 2024` (English `27 Nov 2026`, ...) in every zone; the new entry shows the local date of the browser's zone; the year is Common Era everywhere; digits are Arabic.
- **Mock needed** none.

### TC-E-1019
- **Level** E2E. **Priority** P2. **Technique** EP. **Covers** FR-013.
- **Pre** Thai session with a Thai heading, a Latin ticker and a Thai name on one page.
- **Input** `document.fonts.check` for `'Noto Sans Thai Variable'` and `'Geist Variable'`; computed `font-family` of the body; screenshot compare of the Thai heading against a reference element forced to a different font.
- **Expected** The computed stack is Geist, then Noto Sans Thai, then a generic family; the Thai face is loaded (`document.fonts.check` true for a Thai string); Latin text is drawn in Geist; the Thai glyphs differ from the generic-font reference (the font applied, not the fallback).
- **Mock needed** none.

### TC-E-1020
- **Level** E2E. **Priority** P1. **Technique** EP. **Covers** FR-012, FR-004.
- **Pre** Signed in; language `th`.
- **Input** Navigate with the sidebar to each page and open a stock page; switch language on a stock page; press Back.
- **Expected** `html lang` and the tab title are Thai on every page and after Back; after a switch on the stock page the tab title changes in place; the ticker in the title stays.
- **Mock needed** none.

### TC-E-1021
- **Level** E2E. **Priority** P2. **Technique** ST. **Covers** FR-002, FR-003.
- **Pre** Users U (account `th`) and V (account null) and the same browser profile.
- **Input** U signs in (Thai), signs out; read the sign-in page; V signs in; switch V to English; V signs out; U signs in.
- **Expected** After U signs out the sign-in page is Thai (the browser's stored value); V's first view keeps the screen language and writes nothing until the switch **(proposed)**; V's switch does not alter U's account; U signs in Thai again from the account setting.
- **Mock needed** none.

### TC-E-1022
- **Level** E2E. **Priority** P2. **Technique** EP. **Covers** FR-001, FR-002, FR-003.
- **Pre** The mock-mode pair (`AUTH_MODE=mock`, :5273/:3100); the fixed mock user.
- **Input** Switch to Thai and back; reload; then restore the setting to `null` through the API at the end.
- **Expected** The switch works with no session; the setting saves; a reload keeps the language; the test leaves the mock user's language as it found it (fixed-user rule).
- **Mock needed** mock-mode servers.

### TC-E-1023
- **Level** E2E. **Priority** P2. **Technique** EG. **Covers** FR-002, FR-004, FR-009.
- **Pre** User U, language `th`; the API stopped or routed to fail for specific calls.
- **Input** Make `GET /stocks` fail (network), `POST /lists` return 409, `POST /stocks` return 409 `stock_exists`, and `GET /settings` fail at sign-in.
- **Expected** The error page, the dialog error, the existing-stock link text and the not-found text are Thai; the settings read failure shows nothing and the area opens; no English `detail` text appears on screen.
- **Mock needed** `page.route`.

### TC-E-1024
- **Level** E2E. **Priority** P2. **Technique** UC. **Covers** FR-004, FR-005, FR-009.
- **Pre** User U, language `th`, a CSV with a duplicate, an invalid market and a formula-looking cell, and an over-limit file.
- **Input** Import (preview, review, confirm, download error CSV); then upload a 1,001-row file.
- **Expected** The preview summary, row errors by code, duplicate options and the done screen are Thai; the 1,000-row problem names the limit in Thai; the error-rows CSV contains the original English values and English headers (same bytes as for an English user); stored rows hold canonical values.
- **Mock needed** none.

## 7. Traceability

| Requirement | Cases |
|---|---|
| FR-001 | TC-U-1020, 1021, 1026, 1027; TC-C-1000..1005, 1012, 1013, 1014; TC-E-1000, 1001, 1013, 1014, 1017, 1022 |
| FR-002 | TC-U-1000..1006, 1020, 1022..1025, 1028; TC-A-1000..1012, 1015; TC-C-1002, 1004, 1006, 1008..1011; TC-E-1000, 1002, 1004, 1021..1023 |
| FR-003 | TC-U-1010..1013, 1023, 1024, 1028; TC-C-1007..1012, 1014; TC-E-1001..1003, 1021, 1022 |
| FR-004 | TC-U-1040..1047, 1050..1056; TC-C-1001, 1015, 1017..1028, 1045; TC-E-1005, 1020, 1023, 1024 |
| FR-005 | TC-U-1030, 1031; TC-C-1019..1021, 1023..1026, 1029; TC-E-1005, 1024 |
| FR-006 | TC-U-1041, 1051; TC-A-1008, 1013; TC-C-1030, 1031, 1032; TC-E-1006, 1007 |
| FR-007 | TC-U-1041, 1054; TC-C-1033; TC-E-1008 |
| FR-008 | TC-U-1032..1034, 1042; TC-C-1020, 1034 |
| FR-009 | TC-U-1035, 1043, 1044, 1052, 1053; TC-A-1013; TC-C-1015, 1022, 1035; TC-E-1023, 1024 |
| FR-010 | TC-U-1036, 1037, 1056; TC-C-1026, 1036; TC-E-1018 |
| FR-011 | TC-U-1045, 1054, 1055; TC-C-1019, 1024, 1025, 1037 |
| FR-012 | TC-U-1014, 1038, 1047; TC-C-1016; TC-E-1000, 1020 |
| FR-013 | TC-C-1042, 1043; TC-E-1015, 1019 |
| NFR-001 | TC-U-1021; TC-C-1002, 1045; TC-E-1000, 1015, 1016, 1017 |
| NFR-002 | TC-C-1041 |
| NFR-003 | TC-U-1015, 1016, 1031, 1034, 1057; TC-C-1028, 1038, 1040 |
| NFR-004 | TC-C-1000, 1013, 1044; TC-E-1009..1014, 1019 |
| NFR-005 | TC-C-1039 |
| NFR-006 | TC-U-1005; TC-A-1006, 1007, 1010, 1014; TC-C-1042, 1045; TC-E-1003, 1015 |

Use cases: UC-001 TC-E-1000, 1002; UC-002 TC-E-1005, TC-C-1017..1026; UC-003 TC-C-1013, 1014,
TC-E-1001, 1003; UC-004 TC-C-1032, TC-E-1006.

## 8. Coverage matrix

| Test area | Unit | API | Component | E2E | Covered |
|---|---|---|---|---|---|
| Happy path (switch and save) | TC-U-1020 | TC-A-1001 | TC-C-1001, 1002 | TC-E-1000 | yes |
| Validation and boundaries | TC-U-1001, 1032..1034 | TC-A-1003, 1009 | TC-C-1034, 1036 | TC-E-1018 | yes |
| Auth and authorisation | - | TC-A-1006, 1007 | TC-C-1011 | TC-E-1021 | yes |
| State transitions | TC-U-1022, 1023 | - | TC-C-1004, 1006, 1008, 1009 | TC-E-1002, 1004 | yes |
| Error and failure paths | TC-U-1025, 1035 | TC-A-1013, 1014 | TC-C-1010, 1012, 1035 | TC-E-1004, 1023 | yes |
| Data neutrality and order | TC-U-1041, 1051 | TC-A-1008 | TC-C-1030..1033 | TC-E-1006..1008 | yes |
| Completeness and static | TC-U-1015..1017, 1031, 1057 | TC-A-1011 | TC-C-1038..1044 | - | yes |
| Accessibility and layout | - | - | TC-C-1000, 1013, 1044 | TC-E-1009..1014, 1019 | yes |
| Performance | - | - | TC-C-1045 | TC-E-1016 | yes |
| Security and privacy | - | TC-A-1006, 1007, 1014 | TC-C-1042 | TC-E-1015 | yes |
| Concurrency | - | TC-A-1012 | TC-C-1004 | - | yes |
| Migration | - | TC-A-1010, 1015 | - | - | yes |

## 9. Gaps, risks and proposed expectations

- **Proposed expectations** (the documents are silent; the owner or the task owner confirms at
  review): TC-C-1011 and TC-E-1021 (a second user with no saved language keeps the screen language
  and nothing is written); TC-E-1004 (after a failed save a reload keeps the browser's stored
  language); TC-E-1015 (the Thai font file is not requested in an English-only session, which
  follows from `unicode-range`); TC-E-1016 (no long task above 200 ms); TC-C-1040 (allowlist
  ceiling of 30 entries); TC-E-1009 (axe on the open account menu).
- **Thai wording** is the approved lens table plus copy written by T-005 and T-006. The cases assert
  the catalogue entries for the table in ux-design.md and check other Thai text only for presence
  and for no English leak; the owner reviews the wording of each task.
- **Switch timing** is measured in a real browser on one machine; the 200 ms budget is p95 of 30
  samples and may be flaky under load, so the spec runs alone in its project (the same rule as
  `vc-perf.spec.ts`).
- **Not covered**: Thai search of lens values (out of scope), Supabase auth emails and the import
  template instructions (stay English), right-to-left layouts, Buddhist Era years and Thai digits
  (excluded, asserted only as absence in TC-C-1036 and TC-C-1037), and screen-reader speech (the
  cases check `lang`, roles and names, not the spoken output).
- **Risk**: `ruleOf` regexes for function messages (ADR-005) are covered at unit level
  (TC-U-1033, 1034) and again from the user's side in TC-C-1034; a new domain message that is not
  in the catalogue fails TC-U-1034 first.
- **Known pattern from earlier slices**: after a click, assertions on the table, the address or a
  checkbox wait (`expect.poll`, `toBeChecked`), because the address drives the view.
