---
version: 1.0
status: approved
date: 2026-12-06
requires: requirements.md
---

# System Design: Light and Dark Theme

The web app gets a small theme module (`src/theme/`) that stores the choice on the device, resolves
it to a scheme, puts `.dark` and `color-scheme` on `<html>`, and lets React read it through
`useSyncExternalStore`. An inline script in `index.html` does the same resolve-and-apply before any
module loads, so the first paint is already right ([FR-004](requirements.md#fr-004)). The account
copy is one nullable column next to `language` in `app.user_settings`, read by the same
once-per-user `GET /settings` that already restores the language, and written by the same kind of
`PATCH /settings` with Retry on failure.

Nothing new is drawn: both schemes are the token sets already in `apps/web/src/index.css`. The
existing `next-themes` dependency (read only by `components/ui/sonner.tsx`, with no provider, so it
always reports `system`) is removed ([ADR-001](#key-decisions)).

## Architecture Overview

```mermaid
flowchart LR
  subgraph Browser
    LS[(localStorage<br/>investhesis.theme)]
    MQ[matchMedia<br/>prefers-color-scheme]
    PRE[index.html<br/>pre-paint script]
    TS[theme store<br/>src/theme/theme.ts]
    HTML[html.dark +<br/>color-scheme]
    UI[useTheme consumers<br/>switches, Toaster, ChainGraph]
    SYNC[account sync<br/>app route loader]
    SAVE[saveTheme<br/>+ Retry toast]
  end
  subgraph API
    SET[GET / PATCH /settings]
    DB[(app.user_settings.theme)]
  end
  LS --> PRE --> HTML
  LS --> TS
  MQ -- change --> TS
  TS --> HTML
  TS --> UI
  UI -- choose --> TS
  UI -- choose --> SAVE --> SET
  SYNC -- once per user --> SET
  SYNC -- saved theme --> TS
  SET --> DB
  LS -. storage event, other tabs .-> TS
```

**Switch sequence** (signed in): the investor picks Dark in the account menu → `setTheme('dark')`
stores `investhesis.theme`, adds `theme-switching` to `<html>` (no transitions), toggles `.dark`
and `color-scheme`, removes `theme-switching` after the next frame, and notifies subscribers →
the Toaster and an open graph re-render with the new scheme → `PATCH /settings { theme: 'dark' }`
is sent; on failure the choice stays, `investhesis.theme.unsaved` is written and a toast offers
Retry ([FR-006](requirements.md#fr-006)).

**Sign-in sequence:** the `app` route loader already calls the account language sync once per user
id; that sync becomes `createAccountPreferencesSync` and applies `theme` from the same response
([FR-005](requirements.md#fr-005)). A `null` theme or a failed read changes nothing and writes
nothing.

## Components

| Component | Responsibility |
|-----------|----------------|
| `apps/web/index.html` pre-paint script | A classic inline `<script>` in `<head>`, before the module script: reads `investhesis.theme` inside `try`, treats anything but `light`/`dark`/`system` as `system`, resolves with `matchMedia('(prefers-color-scheme: dark)')`, sets `.dark` and `style.colorScheme` on `<html>`. No imports, under 400 bytes, no network ([FR-004](requirements.md#fr-004), [NFR-005](requirements.md#nfr-005)) |
| `src/theme/theme.ts` | `THEMES = ['light','dark','system'] as const`, `isTheme`, `THEME_STORAGE_KEY = 'investhesis.theme'`, `readStoredTheme` / `storeTheme` (try/caught), `resolveTheme(theme, prefersDark)`, `applyScheme(scheme)` (class, `color-scheme`, transition guard), and a tiny external store: `getTheme`, `getResolved`, `setTheme(theme, { store })`, `subscribe`. Listens to the media query (only acts while `system`) and to the `storage` event for `investhesis.theme` (other tabs, [FR-007](requirements.md#fr-007)). Started by `initTheme()` in `main.tsx` before render |
| `src/theme/use-theme.ts` | `useTheme()` → `{ theme, resolved, setTheme }` through `useSyncExternalStore`. `setTheme` is a no-op for the current choice; otherwise applies, then saves through the account saver when signed in ([FR-006](requirements.md#fr-006)) |
| `src/theme/save-theme.ts` | `saveTheme(saver, theme)`: `PATCH /settings { theme }`; on failure (not 401) marks `investhesis.theme.unsaved` `{ userId, theme }` and raises `toast.error(i18n.t('common:theme.saveFailed'))` with a Retry action; on success clears the mark. Same shape as `saveLanguage` |
| `src/i18n/sync-account-language.ts` → `src/lib/sync-account-preferences.ts` | Renamed `createAccountPreferencesSync`: the one `GET /settings` per user id now applies `language` and `theme`, each with its own unsaved-mark rule (a failed save on this device wins until a retry succeeds). `reset()` on guest pages as today |
| `LanguageSaverContext` → `AccountSaverContext` | The `{ api, userId }` value the `AppShell` already provides, renamed because language and theme both use it. `useLanguage` and `useTheme` read it |
| `components/theme-switch.tsx` | `ThemeMenuItems` (account menu row after Language: label + three `DropdownMenuRadioItem`s with Sun / Moon / Monitor icons and accessible names) and `ThemeSwitch` (auth pages, beside `LanguageSwitch`). Exact look in `ux-design.md` ([FR-001](requirements.md#fr-001), [OQ-2](requirements.md#oq-2)) |
| `components/ui/sonner.tsx` | Reads `useTheme().resolved` instead of `next-themes`; re-apply if a `shadcn add` overwrites it ([FR-003](requirements.md#fr-003)) |
| `features/chains/graph/chain-graph.tsx` | Passes `colorMode={resolved}` to `ReactFlow` (default is `'light'`, which adds React Flow's light class to the wrapper); the colours still come from `chain-graph.css`'s `--xy-*` = token mapping ([FR-003](requirements.md#fr-003)) |
| `src/index.css` | Adds `html.theme-switching *, html.theme-switching *::before, html.theme-switching *::after { transition: none !important }` ([NFR-002](requirements.md#nfr-002)) and `:root { color-scheme: light } .dark { color-scheme: dark }` |
| `locales/{en,th}/common.ts` | `theme.label`, `theme.light`, `theme.dark`, `theme.system`, `theme.saveFailed` ([FR-008](requirements.md#fr-008)) |
| `packages/domain` `SettingsPatch` | Gains `theme: oneOf(['light','dark','system']).nullable().optional()`; unknown keys still fail |
| `apps/api` `modules/settings` | Route schema, service and repository carry `theme` exactly like `language`; Drizzle typing in `db/schema/holdings.ts` |
| Migration `supabase/migrations/20261208000000_user_theme.sql` | `alter table app.user_settings add column theme text check (theme in ('light','dark','system'));` no default, no backfill |

## Data Model

```
app.user_settings                      (existing; RLS on, no policy)
  user_id                  uuid pk
  concentration_threshold  smallint     1..100, default 40
  usd_thb_rate             numeric(18,6) null
  usd_thb_rate_updated_at  timestamptz  null
  language                 text null    check in ('en','th')
+ theme                    text null    check in ('light','dark','system')   -- null = never chosen
```

Device storage (`localStorage`, all access try/caught):

| Key | Value | Written by |
|-----|-------|-----------|
| `investhesis.theme` | `light` \| `dark` \| `system` | every switch, and the account sync when it applies a saved theme |
| `investhesis.theme.unsaved` | `{ "userId": "<uuid>", "theme": "<theme>" }` | a failed save; cleared on the next successful save or when the account already holds that value |

The backup (`BackupV5`) and the exports are unchanged: they do not carry `language` and will not
carry `theme` ([FR-009](requirements.md#fr-009)).

## API Contracts

### GET /settings

- **Method / Path** — `GET /settings` (bearer token)
- **Request** — none
- **Response 200** — adds `theme`; `null` when never chosen or without a row (the route never writes)

```json
{
  "concentrationThreshold": 40,
  "usdThbRate": "36.250000",
  "usdThbRateUpdatedAt": "2026-12-01T03:00:00.000Z",
  "language": "th",
  "theme": "dark"
}
```

- **Errors** — `401 unauthenticated`, `503 db_unavailable` (unchanged)

### PATCH /settings

- **Method / Path** — `PATCH /settings` (bearer token)
- **Request** — strict object; `theme` absent keeps it, `null` clears it, one of `light | dark | system` sets it; may be sent with the other fields, all-or-nothing

```json
{ "theme": "system" }
```

- **Response 200** — the whole settings object as in `GET`
- **Errors** — `400 validation_failed` with an issue on path `theme` (`must be one of: light, dark, system`) for any other value or type ([NFR-004](requirements.md#nfr-004)); `401`; `503`. `{}` still changes nothing and creates no row

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-001: Theme engine ([OQ-1](requirements.md#oq-1)) | `next-themes` with a `ThemeProvider`; a small own module | Own module `src/theme/`, remove `next-themes` | The app already keeps the language this way (`i18n/language.ts`: storage key, apply, unsaved mark). `next-themes` would need a provider, injects its own script into React's tree (too late for the first paint of a Vite SPA unless duplicated in `index.html`), and owns the storage key, so the account sync and unsaved mark would fight it. The own module is about 80 lines and has no dependency |
| ADR-002: Pre-paint | Inline script in `index.html`; apply in `main.tsx` before `createRoot`; CSS-only `prefers-color-scheme` | Inline classic script in `<head>` | `main.tsx` is a module that runs after the CSS is applied and the top-level `await initI18n` delays it further, so a stored `Dark` would flash light ([NFR-002](requirements.md#nfr-002)). A classic script blocks parsing for well under 1 ms. CSS-only cannot honour an explicit choice that differs from the OS. The module re-applies the same result on init, so the two can never disagree for long; a unit test reads `index.html` and checks the script uses `THEME_STORAGE_KEY` and the same three values |
| ADR-003: Where the account theme is read | A second `GET /settings`; reuse the language sync's read | Reuse: one read per user id applies both | The sign-in path already pays for exactly one `GET /settings`; a second read would add a request and a second race. Renaming to `createAccountPreferencesSync` keeps one owner of "settings read once per user" |
| ADR-004: Saver context | A new `ThemeSaverContext`; share the language one | Rename `LanguageSaverContext` to `AccountSaverContext` and share it | Both need only `{ api, userId }` from the `app` route; one provider, no duplication |
| ADR-005: Live `System` and other tabs | Poll; `matchMedia` change listener + `storage` event | Listeners in the theme store | No request, no reload ([FR-002](requirements.md#fr-002), [FR-007](requirements.md#fr-007)). The media listener only re-applies while the choice is `system`. A `storage` event with an invalid value is ignored |
| ADR-006: No animated switch | Leave transitions; suppress for one frame | `theme-switching` class removes transitions until the next animation frame after the class flip | Components have 150 ms colour transitions; without the guard each animates between schemes (visible flicker, and the E2E `applyScheme` helper already has to wait them out) ([NFR-002](requirements.md#nfr-002)) |
| ADR-007: React Flow | Leave `colorMode` at its default; pass the resolved scheme | `colorMode={resolved}` | The default `'light'` puts React Flow's light class on the wrapper; with our `--xy-*` overrides the colours are right either way, but the attribution and any built-in part that is not overridden would stay light in dark mode. Passing the resolved value (not `'system'`) keeps one source of truth |
| ADR-008: Default before any choice | `light`; `system` | `system` | The requirement ([FR-005](requirements.md#fr-005)); matches what the OS user expects and what the E2E `applyScheme` helper emulates (it sets both the media preference and the class, so it keeps working with the store's media listener) |
| ADR-009: Column type | Postgres enum; `text` + `check` | `text` + `check` | Same as `language`; adding a value later is a one-line migration with no enum `alter type` |

## Testing notes for later phases

- Unit (web): `theme.ts` (resolve table, invalid stored value, storage throws, media change only
  while `system`, storage event from another tab, `theme-switching` removed after a frame),
  `use-theme` (no-op for current, save, Retry toast, 401 silent, unsaved mark), the preferences sync
  (theme applied once per user, `null` keeps, unsaved wins), `index.html` script parity.
- API: `settings.theme.test.ts` mirroring `settings.language.test.ts` (set, clear, absent keeps,
  invalid 400 on path `theme`, combined patch all-or-nothing, another user's row untouched,
  `GET` never writes), the constraint through SQL, the drift test, and the migration on populated
  data.
- E2E: no light frame on cold load with stored Dark (read the background on the first
  `requestAnimationFrame` through `page.addInitScript`), switch from the menu and the auth page,
  persistence across reload and a second browser context, `System` following
  `page.emulateMedia`, two tabs in step, the existing a11y walkers run in both schemes through the
  real switch, and the 100 ms p95 switch timing in `FINAL_SPECS`.

## Dependencies

- **Removed: `next-themes`** — no longer imported anywhere ([ADR-001](#key-decisions)).
- **lucide-react** (existing) — `SunIcon`, `MoonIcon`, `MonitorIcon` for the switch.
- **@xyflow/react 12.12.1** (existing) — `colorMode` prop (`'light' | 'dark' | 'system'`, default `'light'`).
- No new package.
