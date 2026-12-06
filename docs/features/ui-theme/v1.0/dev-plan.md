---
version: 1.0
status: active
date: 2026-12-06
requires: design.md
ux-design: ux-design.md
---

# Development Plan: Light and Dark Theme

This plan builds [requirements.md](requirements.md) to the specs in [design.md](design.md) and
[ux-design.md](ux-design.md). Every engineering task follows `.claude/rules/test-gate.md`:

1. develop the task, using `pnpm test:quick` along the way;
2. run the full **Investhesis gate** from `CLAUDE.md`;
3. commit;
4. move the task to `review`.

The gate commands are `pnpm db:start && pnpm db:reset`, `pnpm test:supabase`, `pnpm lint`,
`pnpm typecheck`, `pnpm test`, `pnpm build` and `pnpm test:e2e`.

**Test ids.** This slice uses the 1800 range:

- `TC-U-18xx` for the task contracts below;
- `TC-A-18xx`, `TC-C-18xx` and `TC-E-18xx` from
  [T-004](#t-004--design-test-cases--light-and-dark-theme).

Every test title starts with its id. E2E specs of this slice are named `ut-*.spec.ts`.

**Migration order.** The migration is `20261208000000_user_theme.sql`, after the Stock Shares
migration (`20261207000000_share_transactions.sql`). If a later migration lands on `main` first,
take the next free timestamp; the column does not depend on any other slice.

**Existing tests that change.** Changed in the task that causes it, never by loosening an
assertion:

- the `GET /settings` and `PATCH /settings` response shapes (one more key, `theme`);
- the schema drift test for `app.user_settings`;
- the account-menu tests that list its items in order;
- tests that import `LanguageSaverContext` / `createAccountLanguageSync` (renamed);
- the auth-layout tests that count the header controls.

The E2E helper `applyScheme` (`e2e/lib/hc.ts`) keeps working unchanged: it emulates the media
preference and sets the class, which is what the store does for `System`
([ADR-008](design.md#key-decisions)).

## Summary

- **Total tasks:** 5, of which 3 are engineering, 1 is test design and 1 is test automation.
- **Estimated effort:** about 3.5 days of agent work (S ≈ 0.4 day, M ≈ 0.75 day, L ≈ 1.5 days),
  about 2.5 days elapsed: T-001 (API) and T-002 (web core) run in parallel, T-004 beside them.
- **Critical path:** [T-002](#t-002--web-theme-store-pre-paint-script-toaster-and-graph)
  → [T-003](#t-003--theme-switches-account-save-and-sync)
  → [T-005](#t-005--automate-tests--light-and-dark-theme).

## Tasks

### T-001 — Domain, database and API: the theme setting

```yaml
- title: Domain, database and API theme setting
- description: >
  Per design.md §Data Model and §API Contracts. Domain: add
  theme: oneOf(['light','dark','system']).nullable().optional() to settingsShape in
  packages/domain/src/holding-schema.ts (SettingsPatch stays strict). Database: migration
  supabase/migrations/20261208000000_user_theme.sql adding app.user_settings.theme text
  check (theme in ('light','dark','system')), nullable, no default, no backfill; the Drizzle
  typing in apps/api/src/db/schema/holdings.ts. API: modules/settings route schema, service
  and repository carry theme exactly like language (absent keeps, null clears, GET returns
  null without a row and never writes, {} changes nothing). Covers FR-006 (account side),
  FR-009, NFR-004, ADR-009.
- agent: software-engineer-backend
- depends_on: []
- status: backlog
- size: S
```

#### Acceptance criteria

- [ ] `pnpm db:reset` applies the migration; the drift test knows the column
- [ ] `GET /settings` returns `theme` (`null` for a user without a row or without a choice)
- [ ] `PATCH /settings` sets, keeps and clears `theme`; an invalid value is `400 validation_failed` on path `theme` and changes nothing
- [ ] The backup (`GET /exports/backup.json`) is byte-for-byte unchanged in shape: no `theme` key
- [ ] Coverage of `src/modules/settings/` stays at or above 85 % lines
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1800
    scenario: SettingsPatch accepts each theme and null
    given: the domain schema
    when: parse each body
    then: it parses to the same object
    test_data:
      input: [{ theme: light }, { theme: dark }, { theme: system }, { theme: null }, {}]
      expected: same objects
  - id: TC-U-1801
    scenario: SettingsPatch refuses other theme values
    given: the domain schema
    when: parse each body
    then: one issue on path theme
    test_data:
      input: [{ theme: Dark }, { theme: "" }, { theme: auto }, { theme: 1 }, { theme: true }]
      expected: issue path ["theme"], message "must be one of: light, dark, system"
  - id: TC-U-1802
    scenario: PATCH sets the theme and GET reads it back
    given: a user with no settings row
    when: PATCH /settings { theme: dark } then GET /settings
    then: both answer theme dark; the other fields keep their defaults
    test_data:
      input: { theme: dark }
      expected: { concentrationThreshold: 40, usdThbRate: null, language: null, theme: dark }
  - id: TC-U-1803
    scenario: absent keeps and null clears
    given: a user whose theme is dark
    when: PATCH { concentrationThreshold: 30 } then PATCH { theme: null }
    then: after the first the theme is still dark; after the second it is null
    test_data:
      input: [{ concentrationThreshold: 30 }, { theme: null }]
      expected: [theme dark, theme null]
  - id: TC-U-1804
    scenario: an invalid theme is refused all-or-nothing
    given: a user whose threshold is 40 and theme is light
    when: PATCH { concentrationThreshold: 25, theme: sepia }
    then: 400 validation_failed on path theme; GET still answers 40 and light
    test_data:
      input: { concentrationThreshold: 25, theme: sepia }
      expected: 400, errors[0].path "theme", stored values unchanged
  - id: TC-U-1805
    scenario: GET never creates a row
    given: a user with no settings row
    when: GET /settings
    then: theme null and still no row in app.user_settings
    test_data:
      input: GET /settings
      expected: { theme: null }, row count 0
  - id: TC-U-1806
    scenario: the CHECK constraint holds through SQL
    given: a settings row
    when: update app.user_settings set theme = 'blue'
    then: check violation 23514
    test_data:
      input: theme 'blue'
      expected: SQLSTATE 23514
  - id: TC-U-1807
    scenario: one user's theme never touches another's
    given: users A and B, both theme null
    when: A sends PATCH { theme: dark }
    then: B's GET still answers theme null
    test_data:
      input: A PATCH { theme: dark }
      expected: B theme null
```

**Notes** — Mirror `settings.language.test.ts`. The column joins the existing RLS-on, no-policy
table, so no new policy work is needed.

### T-002 — Web: theme store, pre-paint script, Toaster and graph

```yaml
- title: Web theme store, pre-paint script, Toaster and graph
- description: >
  Per design.md §Components and ADR-001, 002, 005, 006, 007, 008. Add src/theme/theme.ts
  (THEMES, isTheme, THEME_STORAGE_KEY 'investhesis.theme', readStoredTheme/storeTheme
  try/caught, resolveTheme, applyScheme, and an external store getTheme/getResolved/
  setTheme/subscribe with a matchMedia listener that acts only for 'system' and a storage
  listener for other tabs) and initTheme() called in main.tsx before render. Add
  src/theme/use-theme.ts (useTheme via useSyncExternalStore; setTheme without saving for
  now). Add the classic inline pre-paint script to apps/web/index.html <head>. In
  index.css add the theme-switching transition guard and color-scheme for :root and .dark.
  components/ui/sonner.tsx reads useTheme().resolved; remove next-themes from package.json.
  chain-graph.tsx passes colorMode={resolved}. src/test/setup.ts resets the store to light
  with storage cleared before each test (tests keep starting in light). No visible switch
  yet. Covers FR-002, FR-003, FR-004, FR-005 (device side), FR-007, NFR-002, NFR-005.
- agent: react-vite-developer
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] `next-themes` is gone from `apps/web/package.json` and the lockfile; nothing imports it
- [ ] With `investhesis.theme = dark` in storage, `index.html`'s script alone sets `.dark` and `color-scheme: dark` on `<html>`
- [ ] The script and `theme.ts` agree on the key and values (a test reads `index.html`)
- [ ] Toaster and the React Flow canvas follow the resolved scheme
- [ ] The entry chunk grows by at most 2 KB gzip (NFR-001)
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1810
    scenario: resolveTheme maps each choice
    given: the pure function
    when: resolveTheme(theme, prefersDark) for every pair
    then: light -> light, dark -> dark, system -> dark only when prefersDark
    test_data:
      input: [[light,false],[light,true],[dark,false],[dark,true],[system,false],[system,true]]
      expected: [light, light, dark, dark, light, dark]
  - id: TC-U-1811
    scenario: initTheme uses a valid stored choice, else system
    given: storage holding each value
    when: initTheme()
    then: getTheme() returns the stored choice or system
    test_data:
      input: [dark, light, system, Dark, "", null, "{}"]
      expected: [dark, light, system, system, system, system, system]
  - id: TC-U-1812
    scenario: storage that throws never breaks the page
    given: localStorage.getItem and setItem throw
    when: initTheme() then setTheme(dark)
    then: no throw; theme system then dark; .dark is on html
    test_data:
      input: throwing storage
      expected: getTheme() dark, html has class dark
  - id: TC-U-1813
    scenario: applying a scheme sets class and color-scheme
    given: html without .dark
    when: setTheme(dark) then setTheme(light)
    then: class dark and colorScheme dark, then neither class nor dark colorScheme
    test_data:
      input: [dark, light]
      expected: [{ class: dark, colorScheme: dark }, { class: none, colorScheme: light }]
  - id: TC-U-1814
    scenario: a switch suppresses transitions for one frame
    given: a stubbed requestAnimationFrame
    when: setTheme(dark)
    then: html has theme-switching right after; it is gone after the frame runs
    test_data:
      input: setTheme(dark)
      expected: theme-switching present, then absent
  - id: TC-U-1815
    scenario: System follows the OS; an explicit choice does not
    given: a controllable matchMedia, choice system, OS light
    when: the OS turns dark; then choice becomes light and the OS turns light and dark again
    then: resolved goes dark under system; stays light under light
    test_data:
      input: media changes
      expected: [dark, light, light]
  - id: TC-U-1816
    scenario: another tab's change is applied; an invalid one ignored
    given: choice light
    when: a storage event for investhesis.theme with dark, then with "sepia", then for another key
    then: theme dark after the first; unchanged after the other two
    test_data:
      input: [{ key: investhesis.theme, newValue: dark }, { key: investhesis.theme, newValue: sepia }, { key: investhesis.language, newValue: th }]
      expected: [dark, dark, dark]
  - id: TC-U-1817
    scenario: subscribers are told once per real change
    given: a subscriber
    when: setTheme(dark) twice, then setTheme(system) with OS dark
    then: notified for the first call; not for the repeat; once for system (choice changed, resolved same)
    test_data:
      input: [dark, dark, system]
      expected: 2 notifications
  - id: TC-U-1818
    scenario: the pre-paint script matches the module
    given: apps/web/index.html
    when: read its inline script and run it in jsdom with each stored value and media state
    then: it uses THEME_STORAGE_KEY, and its result equals resolveTheme for every case (storage throwing included)
    test_data:
      input: the TC-U-1810 pairs plus [sepia,true] and throwing storage
      expected: same class and colorScheme as theme.ts
  - id: TC-U-1819
    scenario: Toaster receives the resolved scheme
    given: the Toaster rendered with sonner mocked
    when: theme system with OS dark, then setTheme(light)
    then: the theme prop is dark, then light (never system)
    test_data:
      input: [system+OS dark, light]
      expected: [dark, light]
  - id: TC-U-1820
    scenario: the graph receives the resolved scheme
    given: ChainGraph with @xyflow/react mocked to capture props
    when: render under dark, then switch to light
    then: colorMode dark, then light
    test_data:
      input: [dark, light]
      expected: colorMode [dark, light]
```

**Notes** — Keep `theme.ts` free of React and i18n so the store can start before `initI18n`. The
pre-paint script cannot import, so it duplicates three values; TC-U-1818 is what keeps them
together. Do not touch any colour token.

### T-003 — Theme switches, account save and sync

```yaml
- title: Theme switches, account save and sync
- description: >
  Per design.md ADR-003, ADR-004 and ux-design.md. Rename LanguageSaverContext to
  AccountSaverContext (shared { api, userId }) and createAccountLanguageSync to
  createAccountPreferencesSync in src/lib/sync-account-preferences.ts: the one GET
  /settings per user id applies language and theme, each with its own unsaved mark
  (investhesis.theme.unsaved { userId, theme }). Add src/theme/save-theme.ts (PATCH
  /settings { theme }, Retry toast common:theme.saveFailed, silent on 401) and make
  useTheme().setTheme save when a saver is present and skip the current choice. Add
  components/theme-switch.tsx: ThemeMenuItems (row after LanguageMenuItems in
  nav-user.tsx) and ThemeSwitch (icon menu button beside LanguageSwitch in
  auth-layout.tsx), exactly per ux-design.md §Hi-fi Component Specs. Add the six
  common.theme.* entries in en and th. Covers FR-001, FR-005, FR-006, FR-008, NFR-003.
- agent: react-vite-developer
- depends_on: [T-001, T-002]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] The account menu shows Theme under Language with three `menuitemradio` named Light, Dark, System, the current one checked and its name shown beside the label
- [ ] Every auth page shows the theme button (`Theme: <name>`) left of the language toggle; at 360 px the header row does not overflow
- [ ] A signed-in switch sends exactly one `PATCH /settings { theme }`; the current choice sends nothing; an auth-page switch sends nothing
- [ ] Sign-in applies a saved theme from the existing single `GET /settings` (no second request)
- [ ] Bundle parity and the literal scan pass with the new keys
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1830
    scenario: menu row picks a theme and saves it
    given: the signed-in app with StubApi, theme system
    when: open the account menu and click Dark
    then: html has .dark, Dark is aria-checked, one PATCH /settings { theme: dark }, the menu stays open
    test_data:
      input: click menuitemradio "Dark"
      expected: requests [PATCH /settings { theme: dark }]
  - id: TC-U-1831
    scenario: picking the current choice sends nothing
    given: theme dark
    when: click Dark again
    then: no request, no toast
    test_data:
      input: click "Dark"
      expected: requests []
  - id: TC-U-1832
    scenario: a failed save keeps the theme and offers Retry
    given: PATCH /settings answers 500
    when: pick Light, then press Retry with the API fixed
    then: theme stays light; toast.error(common:theme.saveFailed) with Retry; unsaved mark { userId, light }; after Retry a second PATCH and the mark is cleared
    test_data:
      input: [500, 200]
      expected: 2 PATCH calls, 1 toast, mark cleared
  - id: TC-U-1833
    scenario: a 401 raises no toast
    given: PATCH /settings answers 401
    when: pick Dark
    then: theme dark, no toast, no unsaved mark
    test_data:
      input: 401
      expected: toast not called
  - id: TC-U-1834
    scenario: sign-in applies the saved theme once per user
    given: device theme light; GET /settings answers { language: en, theme: dark }
    when: the app route loader runs twice for user U, then once for user V
    then: theme dark and stored; GET /settings sent once for U and once for V
    test_data:
      input: loads [U, U, V]
      expected: 2 GET /settings
  - id: TC-U-1835
    scenario: null or a failed read changes nothing
    given: device theme light
    when: GET /settings answers { theme: null }, and in a second run fails with 503
    then: theme light, storage unchanged, no PATCH
    test_data:
      input: [{ theme: null }, 503]
      expected: theme light, no write
  - id: TC-U-1836
    scenario: an unsaved device choice wins over the account until saved
    given: unsaved mark { U, dark } and stored dark; account answers light
    when: the sync runs for U
    then: theme stays dark, mark kept; with a mark for another user the account's light applies
    test_data:
      input: [{ mark: U/dark }, { mark: V/dark }]
      expected: [dark, light]
  - id: TC-U-1837
    scenario: language sync behaviour is unchanged by the rename
    given: the existing language sync cases
    when: run against createAccountPreferencesSync
    then: they pass unchanged apart from the import
    test_data:
      input: existing language cases
      expected: all pass
  - id: TC-U-1838
    scenario: auth-page button opens, picks and returns focus
    given: /auth/sign-in signed out, theme system
    when: Tab to the theme button, Enter, ArrowDown to Dark, Enter
    then: html .dark; menu closed; focus on the button named "Theme: Dark"; no request sent
    test_data:
      input: keyboard only
      expected: requests [], focus on button
  - id: TC-U-1839
    scenario: the switch is worded in Thai
    given: renderInThai on the account menu and the auth layout
    when: open both
    then: label ธีม, items สว่าง, มืด, ตามระบบ, button name "ธีม: ตามระบบ"; no English leak
    test_data:
      input: language th
      expected: Thai names
  - id: TC-U-1840
    scenario: menu order keeps arrows predictable
    given: the open account menu
    when: list menu items in DOM order
    then: EN, TH, Light, Dark, System, Account, Sign out
    test_data:
      input: open menu
      expected: that order
```

**Notes** — Radix returns focus to the trigger after the menu's close animation; tests wait for the
menu to leave before asserting focus (CLAUDE.md parallel-test rules). Keep the Retry toast worded
from `i18n.t` at the time of the failure.

### T-004 — Design test cases — light and dark theme

```yaml
- title: Design test cases — light and dark theme
- description: >
  Using the software-tester-design skill, produce structured TC-xxx test cases covering
  all test levels: unit boundaries, API (happy path + error paths + auth), frontend
  component, and E2E flows. Run Steps 0–4 (SUT definition → business flow → field specs
  → scenarios → test data). Output must be in TC-xxx format for software-tester-automation.
  Inputs: requirements.md, design.md, ux-design.md of this slice. Ids in the 1800 range
  (TC-A-18xx API, TC-C-18xx component, TC-E-18xx E2E), after the TC-U ids used above. Must
  cover every FR and NFR; the choice by state transition (light, dark, system x OS light/dark,
  unsaved); the start-up decision table (stored valid/invalid/absent/throwing x account
  null/value/failed x unsaved mark for this user/another); no light frame on a cold load and a
  reload with stored Dark on /stocks and /auth/sign-in; two tabs in step; two devices (browser
  contexts) through the account; API auth (401 without token, another user's row), log
  privacy, Data API refusal of the column; the a11y walkers in Dark through the real switch
  in English and Thai; the 360 px auth header; keyboard-only paths; and the switch timing
  (NFR-001, p95 of 30 switches, in FINAL_SPECS). Save as
  docs/features/ui-theme/v1.0/test-cases.md.
- agent: software-tester-design
- depends_on: []
- status: backlog
- size: S
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-xxx cases cover happy path, boundaries, error paths, and business rules
- [ ] Each TC includes Level, Input, Expected Output, Preconditions, and Mock needed
- [ ] A traceability table maps every FR-001 to FR-009 and NFR-001 to NFR-005 to at least one TC

**Notes** — Runs in parallel with engineering tasks; depends only on requirements/design, not on code.

### T-005 — Automate tests — light and dark theme

```yaml
- title: Automate tests — light and dark theme
- description: >
  Using the software-tester-automation skill, convert the TC-xxx cases from T-004 into
  runnable scripts at the appropriate levels (Unit, API, Frontend Component, E2E).
  Run the full suite against the implementation.
  - API: modules/settings/settings.theme{,.supabase}.test.ts and
    src/db/user-settings.theme.constraints.test.ts.
  - Data API refusal and migration on populated data: scripts/theme-integration.test.ts
    (runs under pnpm test:supabase).
  - Web: src/theme/theme-cases-*.test.tsx.
  - E2E: e2e/ut-{switch,paint,sync,a11y,responsive,keyboard,privacy,perf}.spec.ts with
    e2e/lib/ut.ts (pickTheme through the menu and the auth button, firstPaintBackground via
    addInitScript, storedTheme); ut-perf joins FINAL_SPECS; specs that reach the mock pair
    carry @serial and restore the mock user's theme.
  - Housekeeping:
    - e2e/quick-map.json entries for apps/web/src/theme/ and components/theme-switch.tsx -> ut-*;
    - pnpm test:report:ut (scripts/ui-theme-report.mjs);
    - docs/features/ui-theme/v1.0/test-report.md;
    - update CLAUDE.md (theme module, pre-paint script, settings column, next-themes removed,
      the applyScheme note in e2e/lib/hc.ts, commands) and docs/todo.md.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003, T-004]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] All TC-* from T-004 automated and passing (findings pinned with `test.fail` and a finding id only with the owner's agreement)
- [ ] Coverage at or above 85 % lines for `apps/api/src/modules/settings/` and 70 % for `apps/web/src/features`; `apps/web/src/theme/` at or above 90 %
- [ ] A test report is produced with pass/fail per TC id
- [ ] The full Investhesis gate is green on HEAD

**Notes** — Report "T-005 done" with the full test report when all TCs pass. A contrast or focus
failure found here goes back to T-003 as a fix; a token change needs the owner's yes
(requirements §Constraints).

## Status Legend

| Status | Changed By | Meaning |
|--------|-----------|---------|
| `backlog` | Orchestrator | Ready, waiting to be picked up |
| `doing` | Orchestrator / Agent | Agent actively working |
| `blocked` | Agent | Stuck, needs human intervention |
| `test` | Agent | Dev done, needs testing |
| `review` | Agent / Tester | Human must review before advancing |
| `done` | Human | Approved and complete |
