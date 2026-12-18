---
version: 1.0
status: approved
date: 2026-12-18
requires: design.md
---

# UX/UI Design: Exchange Rates

Source of truth: the built app. This slice adds no colour, radius or new component. It changes
the Concentration settings dialog (`features/concentration/components/settings-dialog.tsx`, first
specified in [holdings-concentration ux-design](../../holdings-concentration/v1.0/ux-design.md)),
adds one row to the account menu (`components/layout/sidebar/nav-user.tsx`, next to the rows of
[ui-theme ux-design](../../ui-theme/v1.0/ux-design.md)), and changes the currency of
mixed-currency figures on existing screens.

## Screens in Scope

- **Concentration settings dialog** (`/concentration`, header Settings button and "Set rate"):
  a rate-source choice, Daily rate or My own rate ([FR-010](requirements.md#fr-010)).
- **Concentration summary line** (`/concentration`): says which rate is in use
  ([FR-012](requirements.md#fr-012)).
- **Account menu** (every signed-in page): a Currency row, THB or USD
  ([FR-014](requirements.md#fr-014)).
- **Figures in the display currency** (`/concentration`, `/chains`, `/portfolios`,
  `/portfolios/:id`): same layouts, money in THB or USD ([FR-015](requirements.md#fr-015)).

## Lo-fi Wireframes

### Concentration settings dialog — daily rate available (default)

<pre>
┌ Concentration settings ───────────────────────────── ✕ ┐
│ Concentration threshold                                 │
│ [ 40   %]                                               │
│ Groups at or above this share are flagged.              │
│                                                         │
│ USD to THB rate                     ← fieldset legend   │
│ (●) Daily rate                                          │
│     1 USD = 32.4150 THB · 17 Dec 2026                   │
│     Frankfurter · European Central Bank, updated daily  │
│ ( ) My own rate                                         │
│     1 USD = [ 36.25      THB]   ← disabled until chosen │
│     Saved 23 Nov 2026            [Clear]                │
│                                                         │
│                               [Cancel]  [Save]          │
└─────────────────────────────────────────────────────────┘
</pre>

### Dialog — daily rate stale

<pre>
│ (●) Daily rate                                          │
│     1 USD = 32.4150 THB · 10 Dec 2026  [Stale]          │
│     The source has not sent a newer rate. The last one  │
│     is still used.                                      │
</pre>

### Dialog — no daily rate yet

<pre>
│ (●) Daily rate                                          │
│     No daily rate yet. USD holdings are left out of     │
│     value weights until one arrives or you choose My    │
│     own rate.                                           │
</pre>

### Dialog — My own rate chosen, empty, Save pressed (error)

<pre>
│ ( ) Daily rate                                          │
│     1 USD = 32.4150 THB · 17 Dec 2026                   │
│ (●) My own rate                                         │
│     1 USD = [            THB]  ← aria-invalid, focused  │
│     ⚠ Enter a rate, for example 36.25.                  │
</pre>

- **Layout notes** — the threshold field is unchanged. The rate field moves under the "My own
  rate" radio item. The daily rate line is the radio item's description, so it is announced with
  the option.
- **User flow** — open → (the radio group is checked from `rateSource`) → pick an option → Save →
  `PATCH /settings { rateSource, usdThbRate? }` → dialog closes, page re-reads (pattern 2, as
  today). Picking Daily and saving keeps the typed rate ([FR-011](requirements.md#fr-011)).
  Cancel or Escape discards.
- **Annotations** — "Set rate" (shown when no rate is in use) opens the dialog with focus on the
  **checked** radio item. With My own rate checked, focus goes to the rate input, as today.
  Clear empties the input only (same as today). Saving My own rate with an empty or invalid input
  is an error on the input, and nothing is sent.

### Concentration summary line

<pre>
Threshold 40% · 1 USD = 32.42 THB, daily rate of 17 Dec 2026
Threshold 40% · 1 USD = 32.42 THB, daily rate of 10 Dec 2026 (stale)
Threshold 40% · 1 USD = 36.25 THB, saved 23 Nov 2026           ← own rate, unchanged text
Threshold 40% · No exchange rate saved  [Set rate]             ← no rate in use, unchanged text
</pre>

### Account menu — Currency row

<pre>
┌──────────────────────────────┐
│ ana@example.test             │
├──────────────────────────────┤
│ 🌐 Language      [EN │ TH ]  │
│ 🎨 Theme         [☀ │ ☾ │ 🖥]│
│ 🪙 Currency      [THB│ USD]  │  ← new, same shape as Theme
├──────────────────────────────┤
│ Account                      │
│ Settings                     │
├──────────────────────────────┤
│ Sign out                     │
└──────────────────────────────┘
</pre>

- **User flow** — pick USD → the menu stays open (like Theme) → the page behind recalculates at
  once → `PATCH /settings { displayCurrency }` in the background. On a failed save the choice goes
  back to the earlier one and a toast "Couldn't save the currency" with Retry appears
  ([FR-020](requirements.md#fr-020)).

### Figures in USD (example: Portfolios overview Total)

<pre>
Total                        $41,230.55
Invested at cost $35,100.00 · Cash $6,130.55
at ฿32.42 per USD                                  ← rate line unchanged
⚠ THB amounts are left out (no USD→THB rate).  [Set rate]   ← only with no rate in use
</pre>

- **Layout notes** — no layout changes. Every money cell, header and note that names THB for a
  mixed-currency figure uses the display currency; single-currency amounts (trade, cost, cash per
  currency) stay as they are ([FR-016](requirements.md#fr-016)).

## Hi-fi Component Specs

### Concentration settings dialog

#### Layout

- **Wrapper** — unchanged: `Dialog` / `DialogContent className="sm:max-w-md"`, `form
  className="space-y-4"`.
- **Rate block** — `FieldSet` from `components/ui/field` (installed) with `FieldLegend
  variant="label"` "USD to THB rate", containing a shadcn `RadioGroup` (installed,
  `components/ui/radio-group`), `className="gap-3"`.
- **Responsive** — at 360 px the rate input row wraps under its label (`flex flex-wrap
  items-center gap-2`); dialog width as today.

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Rate source group | `RadioGroup` | — | `gap-3` | default, focus-visible ring (token `--ring`), disabled while saving |
| Option row | `Field orientation="horizontal"` + `RadioGroupItem` + `FieldContent` (`FieldLabel`, `FieldDescription`) | — | `items-start` | checked, unchecked, focus, disabled |
| Daily rate value | text in `FieldDescription` | — | `tabular-nums text-foreground` for the rate, `text-muted-foreground` for date and source | available, stale, none |
| Stale marker | `Badge` | `secondary` | `ml-2` | static |
| Own rate input | `InputGroup` + `InputGroupInput` + `InputGroupAddon` "THB" (existing) | — | `w-40 tabular-nums` | disabled until My own rate is checked, focus, error (`aria-invalid`), disabled while saving |
| Clear | `Button` (existing) | `ghost` / `sm` | — | disabled when empty, not chosen or saving |
| Error | `FieldError` (existing) | — | — | shown on save |

#### Accessibility

- **Contrast** — only existing tokens (`--foreground`, `--muted-foreground` 0.54,
  `--secondary` / `--secondary-foreground`, `--ring`), all already in the contrast suite; the Badge
  pair is added to `e2e/lib/contrast.ts` checks in light and dark.
- **ARIA roles** — `radiogroup` named by the legend; each radio is named by its label and described
  by its description (`aria-describedby`), so the daily rate, its date and "Stale" are read with
  the option. The own-rate input keeps `aria-label` "Exchange rate, THB per 1 USD" and gains
  `aria-describedby` to its help and error.
- **Keyboard navigation** — Tab: threshold → rate group (arrow keys move between options and
  check them) → own-rate input (when enabled) → Clear → Cancel → Save. Focus stays trapped in the
  dialog (Radix); on close, focus returns to the button that opened it (as today).

### Account menu — Currency row

#### Layout

- **Wrapper** — `CurrencyMenuItems` in `components/currency-switch.tsx`, placed after
  `<ThemeMenuItems />` in `nav-user.tsx`; the same markup as `ThemeMenuItems` (`flex items-center
  justify-between gap-3 px-1.5 py-1`) with text items instead of icons.
- **Responsive** — the menu is the same at every width (it is a sheet item on phones only through
  the sidebar; the menu itself does not change).

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Label | text + `CoinsIcon` (lucide) | — | `flex items-center gap-2 text-sm`, icon `size-4 text-muted-foreground` | static |
| Choice | `DropdownMenuRadioGroup` with two `DropdownMenuRadioItem` (`THB`, `USD`) | — | the `ThemeMenuItems` classes (`flex divide-x overflow-hidden rounded-md border`; checked `bg-primary text-primary-foreground`) | checked, unchecked, highlighted, focus |

#### Accessibility

- **Contrast** — the Theme row's tokens, already measured in light and dark.
- **ARIA roles** — `menuitemradio` items in a group labelled "Currency"; each item's
  `aria-label` is "Thai baht (THB)" / "US dollar (USD)". `onSelect` prevents the close, as Theme does.
- **Keyboard navigation** — arrow keys within the menu reach both items; Enter or Space picks;
  Escape closes.

### Figures in the display currency

- `formatMoney(value, 2, display)` gives `฿` or `$`; headers change from `Value (THB)` / `Cost ฿` to
  `Value ({{currency}})` / `Cost {{symbol}}`. With THB, the text is identical to today's
  ([ADR-009](design.md#key-decisions)).
- With USD and no rate in use, the "left out" notes name THB: new keys beside the existing ones,
  same `Alert` and the same "Set rate" link to `/concentration`.

### New texts (en / th)

| Key | English | Thai |
|---|---|---|
| `concentration:dialog.rateLegend` | USD to THB rate | อัตรา USD เป็น THB |
| `concentration:dialog.daily` | Daily rate | อัตราประจำวัน |
| `concentration:dialog.dailyValue` | 1 USD = {{rate}} THB · {{date}} | 1 USD = {{rate}} THB · {{date}} |
| `concentration:dialog.dailySource` | Frankfurter · European Central Bank, updated daily | Frankfurter · ธนาคารกลางยุโรป อัปเดตทุกวัน |
| `concentration:dialog.stale` | Stale | ไม่อัปเดต |
| `concentration:dialog.staleHelp` | The source has not sent a newer rate. The last one is still used. | แหล่งข้อมูลยังไม่ส่งอัตราใหม่ ระบบใช้อัตราล่าสุดไปก่อน |
| `concentration:dialog.noDaily` | No daily rate yet. USD holdings are left out of value weights until one arrives or you choose My own rate. | ยังไม่มีอัตราประจำวัน หุ้น USD จะไม่ถูกนับในน้ำหนักมูลค่าจนกว่าจะได้อัตรา หรือคุณเลือกใช้อัตราของคุณเอง |
| `concentration:dialog.own` | My own rate | อัตราของฉันเอง |
| `concentration:dialog.ownRequired` | Enter a rate, for example 36.25. | กรอกอัตรา เช่น 36.25 |
| `concentration:summary.rateDaily` | 1 USD = {{rate}} THB, daily rate of {{date}} | 1 USD = {{rate}} THB อัตราประจำวันที่ {{date}} |
| `concentration:summary.rateDailyStale` | 1 USD = {{rate}} THB, daily rate of {{date}} (stale) | 1 USD = {{rate}} THB อัตราประจำวันที่ {{date}} (ไม่อัปเดต) |
| `common:currency.label` | Currency | สกุลเงิน |
| `common:currency.THB` | Thai baht (THB) | บาท (THB) |
| `common:currency.USD` | US dollar (USD) | ดอลลาร์สหรัฐ (USD) |
| `common:currency.saveFailed` | Couldn't save the currency. | บันทึกสกุลเงินไม่สำเร็จ |
| `portfolios:*.noRateThb` (and the chains, concentration equivalents) | THB amounts are left out (no USD→THB rate). | ไม่นับยอด THB (ยังไม่มีอัตรา USD→THB) |

The full key list is fixed in the web task; every key has both languages (TC-C-1041 checks the
catalogue size; the English-leak allowlists get `THB`, `USD`, `Frankfurter`).

## Design Review

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| 1 | Visibility of system status | The investor might not know which rate a figure uses | 2 | Summary line names the source and date; Stale badge; dialog shows the daily value |
| 2 | Match with the real world | "Daily rate" could be read as live | 1 | Source line names ECB and "updated daily"; date always shown |
| 3 | User control and freedom | Switching to daily might seem to lose the typed rate | 2 | The own rate stays visible (disabled) under its option and comes back when chosen |
| 4 | Consistency and standards | Currency row must look like Language and Theme | 1 | Same component and classes as `ThemeMenuItems` |
| 5 | Error prevention | Own rate empty on save | 2 | Inline error, focus on the input, nothing sent |
| 6 | Recognition rather than recall | — | 0 | — |
| 7 | Flexibility | — | 0 | — |
| 8 | Minimalist design | Source attribution adds a line | 1 | One muted line inside the option description |
| 9 | Help users recover from errors | Failed currency save | 2 | Value rolls back, toast with Retry (same as Theme) |
| 10 | Help and documentation | — | 0 | — |

No issue scores 3 or 4.

### Accessibility Audit

- **WCAG AA** — every new element uses tokens already measured; the Badge `secondary` pair is
  added to the contrast checks; the dialog states `daily`, `stale`, `none`, `own-error` and the
  account menu with the Currency row join the a11y walkers (axe, 360 px).
- **Keyboard flow** — confirmed as above; the radio group follows the WAI-ARIA radio pattern
  (Radix).
