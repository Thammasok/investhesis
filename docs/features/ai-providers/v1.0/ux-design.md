---
version: 1.0
status: approved
date: 2026-12-12
requires: design.md
---

# UX/UI Design: AI Providers (bring your own key)

This slice reuses existing patterns and adds no colour token:

- Page header, cards, dialogs mounted with their form, toasts and focus return follow the
  concentration settings dialog (`ConcentrationSettingsDialog`) and the list dialogs.
- Status badges use the outline `Badge` with an icon carrying the colour (as the `Over N%` badge
  does), so text always stays `foreground` and passes AA in light mode.
- Busy buttons use `aria-disabled` and keep focus (as `BackupCard`); spinners carry
  `motion-reduce:animate-none`.

`.claude/design/` holds no mockup, so every screen and state is specified here. Every text comes
from the `ai` catalogue in English and Thai ([FR-011](requirements.md#fr-011)); provider and model
names are product names and stay as written.

## Screens in Scope

- **Account menu** — new Settings item.
- **AI providers page** — `/settings/ai`: notice, three provider cards in every state, the
  unavailable state, loading and load error.
- **Connect / Change dialog** — key, model picker, saving and checking, validation errors.
- **Remove dialog**.

## Lo-fi Wireframes

### Account menu

```text
┌ Account menu ──────────────────────┐
│ (avatar) Charan · charan@…         │
│ ────────────────────────────────── │
│ Language   ● English  ○ ไทย        │
│ Theme      ○ Light ○ Dark ● System │
│ ────────────────────────────────── │
│ 👤 Account                         │
│ ⚙ Settings                         │  ← new, opens /settings/ai
│ ────────────────────────────────── │
│ ⎋ Sign out                         │
└────────────────────────────────────┘
```

### AI providers page (`lg`, one active, one refused, one not connected)

```text
Settings › AI
AI providers (h1)
Connect an AI provider with your own API key. AI features in Investhesis will use the active one.

┌ ⓘ ──────────────────────────────────────────────────────────────────────────────────────┐
│ Requests go to the provider under your account and terms, and the provider may charge   │
│ for use. Investhesis never sends share counts, prices or cost amounts to an AI provider.│
│ Your key is stored encrypted and is never shown again after you save it.                │
└─────────────────────────────────────────────────────────────────────────────────────────┘

┌ Claude · Anthropic (h2) ───────────────────── [Active] ┐
│ Model     Claude Sonnet 5.5                             │
│ API key   •••• 1a2b                                     │
│ Status    (✓) Connected · checked 12 Dec 2026, 14:05    │
│ [Test connection]  [Change]  [Remove]                   │
└─────────────────────────────────────────────────────────┘
┌ OpenAI (h2) ───────────────────────── [Use this provider]┐
│ Model     gpt-…  (custom id)                             │
│ API key   •••• 9xYz                                      │
│ Status    (⚠) Key refused · checked 11 Dec 2026, 09:12   │
│ The provider refused this key. Enter a new one.  [Change]│
│ [Test connection]  [Change]  [Remove]                    │
└──────────────────────────────────────────────────────────┘
┌ Gemini · Google (h2) ────────────────────────────────────┐
│ Not connected                                            │
│ [+ Connect]                                              │
└──────────────────────────────────────────────────────────┘
```

- **Layout notes** — Cards stack in one column, `max-w-3xl`, in `AI_PROVIDERS` order. A connected
  card is a definition list (Model, API key, Status). "Use this provider" only shows on connected,
  inactive cards; the active card shows the Active badge instead.
- **User flow** — Connect → dialog → Save → "Checking…" → dialog closes, card shows the result,
  toast. Test connection → button busy ("Checking…") → badge and time update, toast. Use this
  provider → Active moves to that card, toast "OpenAI is now the active provider". Remove →
  confirm → card returns to Not connected.
- **Annotations** — When no connection is active but some are saved, a status line above the
  cards says "No provider is active. Choose one to use AI features." The custom model id shows as
  typed with "(custom id)".

### Page states

```text
No connections                                 AI setup unavailable (no server secret)
┌ ⓘ notice ─────────────────────────────┐      ┌ ⚠ ────────────────────────────────────────┐
└───────────────────────────────────────┘      │ AI setup is not available on this server. │
┌ Claude · Anthropic ───────────────────┐      │ Ask the administrator to set it up.       │
│ Not connected          [+ Connect]    │      └───────────────────────────────────────────┘
└───────────────────────────────────────┘      (no cards)
┌ OpenAI ─── Not connected [+ Connect] ┐
┌ Gemini ─── Not connected [+ Connect] ┐      Loading: header + notice + three card skeletons.
                                               Load error: Alert "AI settings could not be
                                               loaded." [Retry]
```

### Status values on a card

```text
(✓) Connected                 · checked <date, time>
(!) Model not found           · checked …   "The key works, but this model was not found.
                                              A custom id may still work."
(⚠) Key refused               · checked …   + "Needs attention" line with [Change]
(⏱) Rate limited              · checked …   "The provider is limiting requests. Try again later."
(☁) Provider unavailable      · checked …   "Could not reach the provider. Try again later."
( ) Not checked yet                          (saved, check not finished: rare, after a crash)
```

### Connect / Change dialog

```text
┌ Connect Claude · Anthropic ───────────────────────── [×] ┐
│ API key *                                                │
│ [ ••••••••••••••••••••••••••••              ] [👁 Show ]  │
│ Create a key in the Anthropic Console. It is stored      │
│ encrypted and never shown again.                         │
│                                                          │
│ Model *                                                  │
│ [ Claude Sonnet 5.5 (default)                       ▾ ]  │
│     Claude Opus 5.5                                      │
│     Claude Haiku 5.5                                     │
│     Other model id…                                      │
│ (when Other: [ claude-…                             ])   │
│                                                          │
│                              [Cancel]  [Save and check]  │
└──────────────────────────────────────────────────────────┘

Change (connected):  title "Change Claude · Anthropic"; API key empty and optional,
                     hint "Leave empty to keep the saved key •••• 1a2b".
Saving:              [⟳ Checking…] (aria-disabled), fields read-only, Cancel still works
                     (closing does not cancel the save; the card updates when it answers).
Errors:              field problems under the field; 429 "Too many checks. Try again in
                     N seconds." and network/server as an Alert above the buttons; the typed
                     model is kept, the key field is cleared (it is never kept after a send).
```

### Remove dialog

```text
┌ Remove OpenAI? ──────────────────────────────────────────┐
│ The saved key is deleted. To use OpenAI again you will   │
│ need to enter a key. (When active:) No provider will be  │
│ active until you choose one.                             │
│                                 [Cancel] [Remove]        │
└──────────────────────────────────────────────────────────┘
```

### Phone (360 px)

```text
┌──────────────────────────────┐
│ ☰ Settings › AI              │
│ AI providers (h1)            │
│ (notice, wraps)              │
│ ┌ Claude · Anthropic ──────┐ │
│ │ [Active]                 │ │  ← badge moves under the title
│ │ Model                    │ │  ← dl becomes stacked (term over value)
│ │ Claude Sonnet 5.5        │ │
│ │ API key  •••• 1a2b       │ │
│ │ (✓) Connected · 12 Dec   │ │
│ │ [Test connection]        │ │  ← actions wrap, full width below sm
│ │ [Change] [Remove]        │ │
│ └──────────────────────────┘ │
└──────────────────────────────┘
Dialog: full width, buttons stacked (Save first).
```

## Hi-fi Component Specs

### AI providers page

#### Layout

- **Wrapper** — `PageHeader` h1 "AI providers" (tab title "AI providers"), lead `p`
  `text-muted-foreground`; content `mx-auto w-full max-w-3xl space-y-4`.
- **Notice** — `Alert` default with `InfoIcon`.
- **Cards** — `Card` per provider with `aria-labelledby` its `CardTitle` (`h2`, `tabIndex={-1}`
  for focus after Remove); `CardAction` holds the Active badge or "Use this provider".
- **Responsive** — The `dl` is `grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2` from `sm`, stacked
  below; actions `flex flex-wrap gap-2`.

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Settings menu item | `DropdownMenuItem` asChild `Link` | — | `SettingsIcon` | default, focus |
| Notice | `Alert` | default | `InfoIcon` | static |
| Active badge | `Badge` | secondary | `CheckIcon` | active |
| Use this provider | `Button` | outline / sm | — | default, busy (`aria-disabled` + spinner), focus |
| Key value | `span` | — | `font-mono tabular-nums` with sr-only "API key ending in 1a2b" | — |
| Status badge | `Badge` | outline | `border-muted-foreground`; icon `size-3.5`: connected `text-primary`, model not found / rate limited / unavailable `text-muted-foreground`, key refused `text-destructive`; text `text-foreground` | five statuses, not checked |
| Checked time | `time` | — | `text-xs text-muted-foreground` | — |
| Needs attention line | `p` | — | `text-sm` with `AlertTriangleIcon text-destructive` | key refused only |
| Test connection | `Button` | outline / sm | spinner `animate-spin motion-reduce:animate-none` | default, checking (`aria-disabled`, "Checking…"), focus |
| Change / Connect | `Button` | outline / sm; Connect default / sm | `PlusIcon` on Connect | default, focus |
| Remove | `Button` | ghost / sm | `TrashIcon` | default, focus |
| Unavailable / Load error | `Alert` | destructive icon, text `foreground` | Retry `Button` outline / sm | static |

#### Accessibility

- **Contrast** — Text stays `foreground`/`muted-foreground` on `card`; status colour lives on icons
  only (≥ 3:1 for `primary`, `destructive` and `muted-foreground` icons on `card`, measured in
  `ai-a11y`).
- **ARIA roles** — Each card is a `section` named by its h2. The status badge text says the status
  (colour is never the only signal). A polite `aria-live` region on the page announces each check
  result and active change once (the toast repeats it visually).
- **Keyboard navigation** — Tab: notice links (none), then per card: Use this provider, Test
  connection, Change, Remove (or Connect). After a check, focus stays on Test connection. After
  Use this provider, focus goes to the new Active card's h2. After Remove, focus goes to that card's
  Connect button. After Connect or Change, focus returns to the opener (or to Test connection,
  which replaces Connect).

### Connect / Change dialog

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Dialog | `Dialog`, `sm:max-w-lg` | — | mounts its form with the dialog | open, saving, error |
| API key | `Field` + `InputGroup` (`Input type="password"` + addon `Button` ghost / icon-xs Show/Hide, `aria-pressed`) | default | `font-mono`, `autoComplete="off"`, `spellCheck={false}`, `autoCapitalize="none"` | empty, typed, shown, error (`aria-invalid`), read-only while saving |
| Key hint | `FieldDescription` | — | links to the provider's key page open in a new tab (`rel="noopener noreferrer"`) | — |
| Model | `Field` + `Select` | default | items: curated models, separator, "Other model id…" | default, open, focus |
| Custom model id | `Input` | default | `font-mono`, shown only for Other; checked with `MODEL_ID_PATTERN` | default, error |
| Save and check | `Button` | default / sm | "Checking…" + spinner while saving, `aria-disabled` | default, saving |
| Cancel | `Button` | outline / sm | — | default |
| Problem | `Alert` destructive | — | above the buttons | 429, network, server, unavailable |

#### Accessibility

- **ARIA** — The key field is labelled "API key" and described by its hint (and its problem when
  present); Show/Hide is a toggle button named "Show key" with `aria-pressed`. The saving state is
  announced ("Checking the key with Anthropic…") through the dialog's `aria-live` region.
- **Keyboard** — Focus starts on the API key (on Change too). Tab: key, Show, provider link, model,
  (custom id), Cancel, Save and check. Esc closes (also while saving; the save is not cancelled).
  Focus is trapped inside while open (Radix).
- **Privacy in the UI** — The key value is cleared from component state on send and on close, is
  never put in the address, local storage or the router's form history, and the password type
  keeps it from screenshots of the field.

## Design Review

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| 1 | Visibility of status | Saving waits up to 10 s on the provider | 3 | "Checking…" label, spinner and an announced message; the card updates even if the dialog was closed |
| 2 | Match with real world | "BYOK" is jargon | 2 | Plain words: "your own API key", provider names as the investor knows them, a link to where keys are made |
| 3 | User control | A removed key cannot be brought back | 3 | Confirmation that says so; no Undo by design ([FR-008](requirements.md#fr-008)) |
| 5 | Error prevention | Pasting a key with a trailing space or newline | 2 | Trimmed before checks; inner white space refused with a clear message |
| 5 | Error prevention | A typo in a custom model id | 2 | The check reports "Model not found" right after saving |
| 6 | Recognition | Which key is saved | 2 | `•••• 1a2b` hint matches the end of the key shown in the provider's console |
| 9 | Error recovery | A refused key goes unnoticed | 3 | Destructive icon, "Needs attention" line and a Change button on the card |
| 10 | Help | What will the provider charge, what data is sent | 2 | The notice at the top states both |

Every score-3 issue is resolved above; no issue scores 4.

### Accessibility Audit

- **WCAG AA** — Token pairs already measured elsewhere; the new icon colours on `card` are
  measured in `ai-a11y`. `AI_STATES` for the axe and 360 px walkers in light, dark, Thai light and
  Thai dark: no connections, all three states mixed (active, refused, not connected), no active,
  unavailable, load error, connect dialog (empty, errors, saving, custom id), change dialog,
  remove dialog, account menu open.
- **Keyboard flow** — Confirmed on paper for the menu, cards, both dialogs and every focus return;
  automated in `ai-keyboard.spec.ts`.
