---
version: 1.0
status: approved
date: 2026-12-06
source: owner request 2026-12-06 ("add theme feature"); brief NFR-008 (WCAG 2.1 AA contrast in light and dark themes)
---

# Requirements: Light and Dark Theme

The investor chooses how Investhesis looks: **Light**, **Dark**, or **System** (follow the
operating system's light or dark setting, live). The dark colours already exist (`.dark` in
`apps/web/src/index.css`, tuned to WCAG AA, and measured in dark mode by the E2E contrast and axe
walkers), but nothing in the app turns them on: the E2E helper toggles the class by hand and
`components/ui/sonner.tsx` reads `next-themes`, which no provider supplies. This slice adds the
switch, saves the choice, and applies it before the first paint.

The shape follows the language setting (i18n v2.0): one nullable account setting next to
`language` in `GET|PATCH /settings`, a copy on the device, and a switch in the account menu and on
the auth pages.

## Decisions taken for this slice

These are owner decisions of 2026-12-06.

- **Three choices: Light, Dark, System.** No other colour themes, accents or a high-contrast theme;
  only the existing light and dark token sets.
- **Saved on the device and in the account.** The device copy lets the first paint use the right
  theme with no flash; the account copy (`user_settings.theme`) makes the choice follow the
  investor to other devices.
- **Switch placement:** a Theme group in the account menu (beside Language) and a theme switch on
  the auth pages (beside the language switch). No sidebar button.

## Actors

- **Investor** — the signed-in user, who picks a theme.
- **Visitor** — someone on the auth pages (sign-in, forgot password, email-link pages), not signed
  in.

## Use Cases

### UC-001

**Switch theme** — From the account menu the investor picks Light, Dark or System; the page
changes at once and the choice is saved to their account.

### UC-002

**Follow the system** — With System chosen, the investor's OS switches to dark at sunset; the open
page follows within a moment, with no reload and no request.

### UC-003

**Same look on another device** — The investor signs in on a second device; after sign-in the page
takes the theme saved in their account, and later visits on that device paint in it from the
start.

### UC-004

**Theme before sign-in** — A visitor opens the sign-in page; it shows in the theme last used in
this browser, else the system's, and the visitor can switch it there.

## Functional Requirements

### FR-001

The system SHALL offer a theme switch with three choices, `Light`, `Dark` and `System`, in the
account menu of the signed-in area (a group of three single-choice items after the Language group)
and on every auth page (beside the language switch). The current choice SHALL be shown as
selected. Choosing one SHALL change the current page's colours without a reload, without changing
the address, and without losing what is typed in an open form or dialog.

### FR-002

The system SHALL resolve the choice to a scheme: `Light` → light, `Dark` → dark, `System` → dark
when the browser reports `prefers-color-scheme: dark`, else light. With `System`, a change of the
OS setting SHALL re-apply the scheme on every open tab without a reload and without a request.

### FR-003

The system SHALL apply the resolved scheme everywhere the app draws: the page tokens (`.dark` on
`<html>`), sonner toasts, dialogs, sheets, menus, popovers, the stock tables, the concentration
page, and the value-chain Lanes and Graph views (React Flow canvas, nodes, edges, controls,
minimap if any). It SHALL set `color-scheme` on `<html>` so native controls and scrollbars match.

### FR-004

The system SHALL apply the theme before the first paint of any page (signed-in, auth, not-found and
error pages), so no page shows one scheme and then the other on load or reload.

### FR-005

The system SHALL choose the theme before the account setting is known (first load, auth pages,
after sign-out) in this order: the last choice made in this browser; else `System`. After sign-in a
saved account setting wins and becomes the browser's last choice. An investor with no saved
setting keeps the theme on screen; nothing is written until they switch.

### FR-006

The system SHALL save the signed-in investor's choice as an account setting (`theme`:
`light | dark | system`, nullable; `null` = never chosen) in `GET|PATCH /settings`, and SHALL store
it on the device. A failed save SHALL keep the new theme on screen, show a message in the current
language that it could not be saved, and offer Retry; a 401 SHALL raise no message (the
session-ended path takes over). Choosing the theme already selected SHALL send nothing.

### FR-007

The system SHALL keep the choice in step across tabs of the same browser: switching in one tab
SHALL change the other open tabs of the app without a reload.

### FR-008

The system SHALL word every new text (the group label, the three choices, the switch's accessible
name, the save-failed message and its Retry) in English and Thai through the i18n catalogues.

### FR-009

The system SHALL keep the theme out of data: requests other than the one `PATCH /settings`,
addresses, CSV and clipboard exports, import templates and the JSON and CSV backups are the same
in both schemes, and the backup does not carry the setting (as with `language`).

## Non-Functional Requirements

### NFR-001

**Performance** — A switch SHALL repaint the current page within 100 ms (p95 of 30 switches in a
real browser on `/stocks` with 50 stocks) and send no request except the one `PATCH /settings`
(none on the auth pages or when the choice is unchanged). The theme SHALL add at most 2 KB gzipped
to the entry chunk and no extra request on page load.

### NFR-002

**No flash** — On a cold load and a reload of `/stocks` and `/auth/sign-in` with a stored `Dark`
choice, no frame SHALL paint the light background (checked in a real browser), and colour
transitions SHALL be suppressed for the frame of a switch so components do not animate between
schemes.

### NFR-003

**Accessibility** — Both schemes SHALL keep the current WCAG 2.2 AA results on every screen the
a11y walkers visit (axe with no new violation, contrast unchanged, in English and Thai). The
switch SHALL be keyboard operable, expose its choices as single-choice items (`menuitemradio` in
the menu, a pressed/checked state on the auth pages), and have an accessible name in both
languages. The auth-page switch SHALL fit beside the language switch at 360 px width without
overflow.

### NFR-004

**Privacy** — The theme is the only new data stored. It SHALL not reach a log line or a third
party; `PATCH /settings` validates it strictly (an unknown value is `400 validation_failed` on
path `theme`).

### NFR-005

**Robustness** — Storage that is unavailable or throws (private mode, quota, blocked) SHALL never
break the page: the theme then falls back to `System` for that load. An invalid stored value SHALL
be ignored.

## Constraints

- Stack and patterns as in `CLAUDE.md`: Vite SPA, React 19, Tailwind v4 `@custom-variant dark`,
  shadcn/ui; the Fastify API owns `app.user_settings` through a new Supabase migration, Drizzle and
  the domain `SettingsPatch`.
- **No new colour tokens.** Both schemes use the existing `:root` and `.dark` token sets; a token
  change is allowed only to fix a contrast result this slice exposes, and is listed in the design.
- The pre-paint step must run before React (in `index.html` or the first module), work without the
  API, and survive the existing tests' `applyTheme` / `applyScheme` helpers.
- Tests keep starting in light mode unless a test chooses otherwise.

## Out of Scope

- Colour themes beyond light and dark, accent pickers, a high-contrast or reduced-transparency
  theme, per-page themes.
- A theme for Supabase auth emails and the import templates.
- A keyboard shortcut for switching theme.
- A theme-colour `<meta>` for mobile browser chrome (may be added if trivial; not required).
- Fixing the pinned findings of earlier slices (F-2, the F-3 hover case, F-4) beyond what this
  slice's own checks require.

## Open Questions

### OQ-1

Keep `next-themes` (already a dependency, used only by `sonner.tsx`) as the theme engine, or write
a small theme module like `src/i18n/language.ts` and change `sonner.tsx` to read it? Proposal:
decide in the design phase (ADR); the requirements hold either way.

### OQ-2

The auth-page switch: a three-item toggle group (`Light`, `Dark`, `System` icons with labels for
screen readers) or a single icon button that opens a small menu? Proposal: decide in the UX phase,
checked against the 360 px constraint of [NFR-003](#nfr-003).
