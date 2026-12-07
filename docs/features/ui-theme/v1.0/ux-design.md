---
version: 1.0
status: approved
date: 2026-12-06
requires: design.md
---

# UX/UI Design: Light and Dark Theme

As in earlier slices there are no mockups (`.claude/design/` does not exist in this repo): the
switch builds on the `sidebar-08` shell, the `login-02` auth layout, the token sets in
`apps/web/src/index.css` and the installed `ui/` components. **No new shadcn component and no new
colour, radius or token.** Every screen keeps its layout; both schemes are the existing `:root`
and `.dark` sets, already measured by the a11y walkers through `applyScheme`.

The [Shared patterns](../../stock-lists/v1.0/ux-design.md#shared-patterns) of Stock Lists apply
(toasts, the contrast rule), and the Language row of
[i18n v2.0](../../i18n/v2.0/ux-design.md#screens-in-scope) is the model for the new row. Added here:

- **Choice names and icons** — always in this order: `Light` (`SunIcon`), `Dark` (`MoonIcon`),
  `System` (`MonitorIcon`), from `lucide-react`. Thai: `สว่าง`, `มืด`, `ตามระบบ`. An icon is never
  the only cue: every choice has an accessible name, and the account-menu row also shows the
  current choice's name in text.
- **No animation** — the switch changes colours in one frame (the `theme-switching` guard,
  [ADR-006](design.md#key-decisions)); nothing fades or slides, so there is nothing to reduce under
  `prefers-reduced-motion`.

## Screens in Scope

- **Account menu** (signed-in area, sidebar footer, `nav-user.tsx`) — gains the Theme row after
  the Language row ([FR-001](requirements.md#fr-001)).
- **Auth layout** (`/auth/*`, `auth-layout.tsx`) — gains a theme menu button beside the language
  toggle ([FR-001](requirements.md#fr-001), [OQ-2](requirements.md#oq-2)).
- **Theme not saved toast** — new state, any signed-in page ([FR-006](requirements.md#fr-006)).
- **Every existing screen in Dark** — unchanged layouts; only the scheme differs. The a11y walkers
  already visit them in dark ([NFR-003](requirements.md#nfr-003)).

## Lo-fi Wireframes

### Account menu

<pre>
┌──────────────────────────────────────┐
│ (IN) investor@example.com            │  ← DropdownMenuLabel (unchanged)
├──────────────────────────────────────┤
│ Language              [ EN | TH ]    │  ← existing row (unchanged)
│ Theme                 [ ☀ | ☾ | ▭ ]  │  ← NEW: label, 3 radio items (no current name: owner decision 2026-12-07)
├──────────────────────────────────────┤
│ 👤 Account                           │  (unchanged)
├──────────────────────────────────────┤
│ ⎋  Sign out                          │  (unchanged)
└──────────────────────────────────────┘
</pre>

- **Layout notes** — Theme sits directly under Language, inside the same separated block (no
  separator between the two rows: both are preferences). The row has the same shape as the
  Language row: label on the left, a bordered segmented group on the right, the checked item
  filled with the primary colour.
- **User flow** — open menu → arrow down past Language to the Theme items → Enter/Space or click
  picks one → the page changes at once; the menu stays open (radio items keep the menu open, as
  the Language items do) so the investor can compare schemes → Esc or click outside closes it.
- **Annotations** — the muted current name (`System`) after the label says what the filled icon
  means, which matters most for `System`, whose monitor icon is the least obvious. It is
  `aria-hidden`: the checked radio item already tells assistive technology.

### Auth layout

<pre>
360 px and up
┌────────────────────────────────────────────┐
│ [▲] Investhesis          [☾▾] [English|ไทย] │  ← NEW icon menu button left of the language toggle
│                                            │
│              Sign in                       │
│              …                             │
└────────────────────────────────────────────┘

menu open
                           ┌──────────────┐
                           │ ☀ Light      │  ← DropdownMenuRadioItem
                           │ ☾ Dark     ● │  ← checked
                           │ ▭ System     │
                           └──────────────┘
</pre>

- **Layout notes** — OQ-2 is settled as **one icon button that opens a small radio menu**, not a
  three-item toggle. Width at 360 px: the header has 312 px inside `p-6`; brand ≈ 112 px, theme
  button 32 px, gap 8 px, language toggle ≈ 125 px ≈ 277 px, which fits. A three-item toggle
  (≈ 96 px) would make it ≈ 345 px and overflow ([NFR-003](requirements.md#nfr-003)). The two
  controls sit in a `flex items-center gap-2` wrapper on the right of the existing
  `justify-between` row.
- **User flow** — Tab reaches the theme button, then the language toggle → Enter/Space/ArrowDown
  opens the menu with focus on the checked item → arrows move, Enter/Space picks it and closes the
  menu → focus returns to the button, whose icon now shows the new choice. Nothing is saved to an
  account here; the choice is stored on the device only ([FR-005](requirements.md#fr-005)).
- **Annotations** — the button shows the icon of the **choice** (monitor for System), not of the
  resolved scheme, so it always matches the checked item. Its accessible name says both:
  `Theme: System`.

### Theme not saved toast

<pre>
┌───────────────────────────────────────────────────────────┐
│ ⊗ Couldn't save your theme. It applies on this device      │
│   until you try again.                          [ Retry ]  │
└───────────────────────────────────────────────────────────┘
</pre>

- **Layout notes** — `toast.error` with an action, exactly like the language toast; the toast is
  drawn in the new scheme.
- **User flow** — Retry sends the same `PATCH /settings { theme }` again; success raises no toast;
  a further failure raises the toast again. A 401 raises none (session-ended path).

## Hi-fi Component Specs

### Account menu — Theme row

#### Layout

- **Wrapper** — `ThemeMenuItems` in `components/theme-switch.tsx`, rendered by `nav-user.tsx`
  right after `<LanguageMenuItems />`. Outer `div`:
  `flex items-center justify-between gap-3 px-1.5 py-1` (same as the Language row).
- **Responsive** — the menu is `min-w-56` at every width; on a phone it opens below the trigger
  (`side="bottom"`) as today. The row needs about 200 px in Thai (`ธีม  ตามระบบ` + 3 × 40 px), so it
  fits.

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Label | `span` `id="theme-menu-label"` | — | `text-sm` | static |
| Current name | `span` `aria-hidden` | — | `ml-1.5 text-xs text-muted-foreground` | follows the choice |
| Group | `DropdownMenuRadioGroup` `aria-labelledby="theme-menu-label"`, `value={theme}` | — | `flex divide-x overflow-hidden rounded-md border` | — |
| Choice ×3 | `DropdownMenuRadioItem` `value`, `aria-label={t('theme.<value>')}` | — | `min-w-10 justify-center rounded-none px-2.5 pr-2.5 [&>span:first-child]:hidden data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=checked]:focus:bg-primary data-[state=checked]:focus:text-primary-foreground` (same as the Language items) | default; highlighted/focus (`focus:bg-accent`); checked (primary fill); checked + focus (stays primary) |
| Icon | `SunIcon` / `MoonIcon` / `MonitorIcon` | — | `size-4` (`aria-hidden` by lucide default) | inherits text colour |

#### Accessibility

- **Contrast** — the checked fill is the same `primary`/`primary-foreground` pair the Language
  row already uses and the a11y walkers already pass in both schemes; unchecked icons are
  `foreground` on `popover` (≥ 4.5:1 in both, and icons need 3:1). The group border uses `border`
  like the Language row.
- **ARIA roles** — `group` labelled `Theme`; three `menuitemradio` with `aria-checked`; names
  `Light`, `Dark`, `System` (Thai `สว่าง`, `มืด`, `ตามระบบ`).
- **Keyboard navigation** — the items are menu items, so ArrowUp/ArrowDown reach them in menu
  order (… EN, TH, Light, Dark, System, Account …), Enter/Space picks, the menu stays open, Esc
  closes and returns focus to the account trigger.

### Auth layout — theme button

#### Layout

- **Wrapper** — `ThemeSwitch` in `components/theme-switch.tsx`; `auth-layout.tsx` wraps it and
  `<LanguageSwitch />` in `<div className="flex items-center gap-2">`.
- **Responsive** — identical at every width (the header row does not change from 360 px to `lg`;
  from `lg` the decorative panel appears on the right of the page, not in this row).

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Trigger | `DropdownMenuTrigger asChild` → `Button` | `variant="outline"`, `size="icon-sm"` (32 px, same height as the `sm` language toggle) | — | default; hover (`hover:bg-accent`); focus-visible ring; open (`data-[state=open]:bg-accent`) |
| Trigger icon | lucide icon of the current choice | — | `size-4` | follows the choice |
| Menu | `DropdownMenuContent` `align="end"` | — | `min-w-36` | open/closed (Radix animation as every menu) |
| Group | `DropdownMenuRadioGroup` `value={theme}` | — | — | — |
| Choice ×3 | `DropdownMenuRadioItem` with icon + visible name | — | stock item classes (the radio indicator dot shows the checked one) | default, highlighted, checked |

#### Accessibility

- **Contrast** — outline button and stock menu items, already measured on every auth page in
  both schemes.
- **ARIA roles** — trigger is a `button` with `aria-haspopup="menu"` and `aria-expanded` (Radix);
  `aria-label={t('theme.button', { name })}` → `Theme: System` / `ธีม: ตามระบบ`. Menu items are
  `menuitemradio` with visible names.
- **Keyboard navigation** — Tab order on the auth pages: brand link → theme button → language
  toggle → page content. (Known finding F-I18N-3, a fresh auth page focusing its h1, is unchanged
  by this slice.) In the menu: arrows, Enter/Space picks and closes, Esc closes; focus returns to
  the trigger.

### Theme not saved toast

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Toast | sonner `toast.error(t('common:theme.saveFailed'), { action })` | — | sonner theme from `useTheme().resolved` | shown; Retry pressed |
| Retry | sonner action | — | — | default, focus |

#### Accessibility

- **Contrast** — sonner's own error colours in the matching scheme (the Toaster now receives
  `light` or `dark` instead of always `system`).
- **ARIA roles** — sonner's live region, as every toast.

### Catalogue entries (common)

| Key | English | Thai |
|-----|---------|------|
| `theme.label` | Theme | ธีม |
| `theme.light` | Light | สว่าง |
| `theme.dark` | Dark | มืด |
| `theme.system` | System | ตามระบบ |
| `theme.button` | Theme: {{name}} | ธีม: {{name}} |
| `theme.saveFailed` | Couldn't save your theme. It applies on this device until you try again. | บันทึกธีมไม่สำเร็จ ธีมนี้จะใช้บนอุปกรณ์นี้จนกว่าจะลองอีกครั้ง |

## Design Review

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| 1 | Visibility of system status | The monitor icon alone does not say "System" | 2 | Muted current name beside the label in the menu; `Theme: System` name and visible item names on the auth menu |
| 2 | Match with the real world | Sun / moon / monitor are the common OS symbols | 1 | none |
| 3 | User control and freedom | A wrong pick is one press away from undo; no confirm needed | 1 | none |
| 4 | Consistency and standards | Two different controls (segmented row vs. icon menu) | 2 | Accepted: each matches its neighbour (Language row in the menu; a compact button beside the language toggle on auth, forced by the 360 px width); both use the same names, icons and order |
| 5 | Error prevention | Picking the current choice must not send a request | 1 | no-op in `setTheme` |
| 6 | Recognition over recall | Choice visible in both places | 1 | none |
| 7 | Flexibility | System follows the OS live | 1 | none |
| 8 | Aesthetic and minimalist | One more row in the account menu | 1 | none |
| 9 | Help users recover from errors | Save failure explained with Retry | 1 | none |
| 10 | Help and documentation | Not needed | 1 | none |

No score 3 or 4: nothing blocks Phase 4.

### Accessibility Audit

- **WCAG AA** — pass by construction: only existing component styles and token pairs that the
  walkers already measure in both schemes. The automation task re-runs the walkers in Dark through
  the real switch.
- **Keyboard flow** — confirmed: the menu row is reachable by arrows like the Language row; the
  auth button opens, picks and returns focus with the keyboard only.
