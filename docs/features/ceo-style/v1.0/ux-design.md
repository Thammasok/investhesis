---
version: 1.0
status: approved
date: 2026-12-10
requires: design.md
---

# UX/UI Design: CEO Style

This slice reuses the Thesis section pattern ([Thesis log ux-design](../../thesis-log/v1.0/ux-design.md#hi-fi-component-specs)):
same card, entry list, dialogs, Undo toast, skeleton and load error, same tokens. `.claude/design/`
has no mockup for it, so only what differs is specified here. Colours come from the existing theme
tokens; nothing new is added. Every text is catalogue text in English and Thai
([FR-010](requirements.md#fr-010)).

## Screens in Scope

- **CEO history section** — on `/stocks/:id`, between Relations and Thesis ([FR-003](requirements.md#fr-003)).
- **CEO year dialog** — Add year and Edit year ([FR-001](requirements.md#fr-001), [FR-002](requirements.md#fr-002)).
- **Delete year** — confirm and Undo ([FR-004](requirements.md#fr-004)).
- **Filters sheet** — one more section, CEO style ([FR-006](requirements.md#fr-006)).
- **Concentration Group by** — one more option, CEO style ([FR-007](requirements.md#fr-007)).

## Lo-fi Wireframes

### CEO history section

<pre>
┌──────────────────────────────────────────────────────────┐
│ CEO history   Current: Turnaround · 3 years   [+ Add year]│
├──────────────────────────────────────────────────────────┤
│ 2024  Jane Doe            [Turnaround]        ✎  🗑      │
│       Cut costs, exited two segments.                    │
│ ──────────────────────────────────────────────────────── │
│ 2023  Jane Doe            [Turnaround]        ✎  🗑      │
│ ──────────────────────────────────────────────────────── │
│ 2021  John Smith          [Founder-led]       ✎  🗑      │
└──────────────────────────────────────────────────────────┘
Empty:    "No CEO history yet" + text + [Add year]
Loading:  three skeleton lines
Error:    alert "Couldn't load the CEO history." [Retry]
</pre>

- **Layout notes** — newest year first; a gap in years is shown as is (no filler rows). The heading
  names the current style (the style of the first row) or "Current: not set".
- **User flow** — Add year -> dialog -> save -> row appears, focus goes to its Edit button. Delete -> row leaves, focus goes to the neighbour row's Edit button (else the heading), toast with Undo for 5 s.
- **Annotations** — the year is the row's anchor and is bold; the note shows two lines with Show more, as the thesis note.

### CEO year dialog

<pre>
┌ Add year ─────────────────────────────┐
│ Year        [ 2025 ]                  │
│ CEO name    [______________________]  │
│ Style       [ Select a style     ▾ ]  │
│ Note (optional)                       │
│ [                                  ]  │
│                      [Cancel] [Add year]
└───────────────────────────────────────┘
Error on Year, taken: "2024 already has an entry (Jane Doe). Edit it instead."
</pre>

- **User flow** — Year defaults to the current year, or the latest year + 1 capped at the current year when the stock has rows. A taken year shows the error on the field before sending (the list is on screen) and on a 409.

### Delete year

AlertDialog: "Delete the 2024 CEO entry?" Cancel focused, destructive Delete, then the Undo toast.

### Filters sheet and Group by

The CEO style section is a checkbox group like every lens section (values with counts, "Not set"
last and italic). Group by lists "CEO style" with the other single-valued lenses. No new layout.

## Hi-fi Component Specs

### CEO history section

#### Layout

- **Wrapper** — `Card` with `aria-labelledby`, `CardTitle` as `h2` "CEO history" (`tabIndex={-1}`, focus target after a delete with no neighbour), the current-style text in `text-sm text-muted-foreground` beside it, `CardAction` with **Add year**.
- **Row** — `li` with `article`; `flex flex-wrap items-center gap-x-3 gap-y-1`: year, name, style badge, actions at `ms-auto`; the note under it.
- **Responsive** — below `sm` the name and badge wrap under the year; the actions stay on the first line; **Add year** keeps its text at 360 px (the title is allowed to wrap). From `sm` one line.

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Add year | `Button` | outline / sm | `PlusIcon` | default, hover, focus |
| Year | `time dateTime="2024"` | — | `text-sm font-semibold tabular-nums` | static |
| CEO name | `span` | — | `text-sm wrap-anywhere` | static |
| Style | `Badge` | secondary | text only; `:lang(th)` rule of the shared Badge | static |
| Edit / Delete | `Button` | ghost / icon-sm | `PencilIcon` / `Trash2Icon`; names "Edit 2024 CEO entry", "Delete 2024 CEO entry" | default, hover, focus |
| Note | `p` | — | `whitespace-pre-wrap wrap-anywhere max-w-prose text-sm`, `line-clamp-2` | collapsed, expanded |
| Show more | `Button` | link / sm | `aria-expanded`, `aria-controls` | collapsed, expanded |
| Separator | `Separator` | — | — | between rows |
| Empty / Loading / Error | as the Thesis section | — | texts from the `ceo` catalogue | empty, loading, failed |

#### Accessibility

- **Contrast** — as the Thesis section (`foreground` and `muted-foreground` on `card`); the badge is measured in E2E in light, dark and Thai.
- **ARIA roles** — `ol` named by the heading, `article` per row; the heading is described by "Current: Turnaround, 3 years"; skeleton `aria-busy` with an `sr-only` text; the load error `role="alert"`.
- **Keyboard navigation** — Tab: Add year -> per row Edit -> Delete -> Show more. Delete returns focus as described in the flow above.

### CEO year dialog

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Dialog | `Dialog` + header, `sm:max-w-md` | — | `max-h-[90svh] overflow-y-auto` | open, saving, error |
| Year | `Input` in `Field` | default | `inputMode="numeric"`, `w-28 tabular-nums`, `maxLength=4`; digits only | default, focus, error |
| CEO name | `Input` in `Field` | default | counter at 100 code points, `aria-live="off"` | default, focus, error |
| Style | `Select` in `Field` | default | options in `CEO_STYLES` order, placeholder "Select a style" | unset, set, focus, error |
| Note | `Textarea` in `Field` | — | `min-h-24`, counter at 1,000 | default, focus, error |
| Form error | `Alert` | default | `TriangleAlertIcon` | server or network failure |
| Cancel / Add year / Save | `Button` in `DialogFooter` | outline / default | spinner `motion-reduce:animate-none`; busy button `aria-disabled` | default, loading |

#### Accessibility

- **ARIA roles** — labels from `FieldLabel`; errors with `FieldError`, `aria-describedby`, `aria-invalid`; the taken-year error names the existing row.
- **Keyboard navigation** — focus starts on Year (Edit: CEO name); Tab: Year -> CEO name -> Style -> Note -> Cancel -> Save. Ctrl/⌘ + Enter submits; Esc closes and focus returns to the opener found by `data-ceo-edit` / the Add ref, as in the Thesis panel.

### Delete year

`AlertDialog`, Delete as `SOLID_DESTRUCTIVE_LIGHT`, Cancel has initial focus, Undo toast 5000 ms.

## Design Review

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| 1 | Visibility of status | Current style must be visible without scrolling | 2 | Named in the section heading |
| 3 | User control | A delete is easy to hit | 2 | Confirm plus 5 s Undo |
| 5 | Error prevention | Duplicate year | 2 | Checked in the dialog and on 409 |
| 9 | Error recovery | A taken year | 2 | Message names the existing row and says to edit it |

No issue of score 3 or 4.

### Accessibility Audit

- **WCAG AA** — same tokens and patterns as the Thesis section, which passed; E2E axe walkers cover the new states in light, dark and Thai.
- **Keyboard flow** — specified above; covered by a keyboard spec in the plan.
