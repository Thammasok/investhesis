---
version: 1.0
status: approved
date: 2026-12-12
source: owner request 2026-12-12 (set up AI with the investor's own key, BYOK: Claude, OpenAI, Gemini)
---

# Requirements: AI Providers (bring your own key)

The investor connects the app to an AI provider with their own API key: Anthropic (Claude), OpenAI
or Google (Gemini). They save a key and a model for each provider they use, test that the key
works, and choose which provider is active. This slice is **setup only**: no feature of the app
uses the connection yet. Later slices (AI help on notes, theses, relations or classifications)
read the active connection through the API and are held to the privacy rules recorded here.

## Decisions taken for this slice

- **Setup only** (owner, 2026-12-12). No prompt is sent to a model in v1.0, so there is no output
  to evaluate. The brief's "AI-generated classifications" stays out of scope until a later slice
  brings it in with its own eval.
- **The key is kept by the API, encrypted** (owner, 2026-12-12). The API makes every call to a
  provider; the key never comes back to the browser after it is saved.
- **One connection per provider, one active** (owner, 2026-12-12). An investor can have up to three
  saved connections (Claude, OpenAI, Gemini) and marks one as active.
- **Model from a curated list, or a custom id** (owner, 2026-12-12). The app ships a short list of
  current models per provider and accepts any other model id the investor types.
- **The page lives at Settings › AI** (`/settings/ai`), opened from the account menu ([OQ-1](#oq-1)).

## Actors

- **Investor (owner)** — the signed-in user. Connections are private to their account
  ([NFR-002](#nfr-002)).
- **AI provider** — Anthropic, OpenAI or Google. Receives the investor's key and, in this slice,
  only a request to list models.

## Use Cases

### UC-001

**Connect a provider** — The investor picks Claude, OpenAI or Gemini, pastes their API key, picks
a model, and saves. The app checks the key with the provider and says whether it works.

### UC-002

**Choose the active provider** — With more than one connection saved, the investor marks the one
AI features will use.

### UC-003

**Check a connection** — The investor tests a saved connection again (for example after rotating
the key at the provider) and sees the result and when it was last checked.

### UC-004

**Change or remove a connection** — The investor replaces a key, changes the model, or removes a
connection.

## Functional Requirements

### FR-001

The system SHALL show an **AI** settings page (`/settings/ai`) with one card per supported
provider, in this order: Claude (Anthropic), OpenAI, Gemini (Google). Each card shows whether it
is connected, the model, the last four characters of the saved key, the last check's result and
time, and whether it is the active provider.

### FR-002

The system SHALL let the investor connect a provider by entering an API key and a model:

| Field | Rule |
|---|---|
| API key | Required when connecting; 20 to 300 characters, no white space (leading and trailing white space is removed). Masked while typed, with a show/hide control. Never shown again after saving: only `••••` plus its last four characters. |
| Model | Required. One of the provider's curated models ([FR-003](#fr-003)) or a custom model id: 1 to 100 characters of letters, digits, `.`, `-`, `_`, `:` and `/`. |

### FR-003

The system SHALL keep a curated list of models per provider, each with an id and a display name,
and mark one as the default selected when connecting. The list is part of the app (updated by
release), not read from the provider.

### FR-004

The system SHALL check a key with the provider when a connection is saved and when the investor
presses **Test connection**, by listing the provider's models. No prompt is sent and no tokens are
used. The result is one of:

| Result | Meaning |
|---|---|
| Connected | The key was accepted. |
| Model not found | The key was accepted, but the provider's list does not include the chosen model (custom ids may still work; this is a warning). |
| Key refused | The provider refused the key (401 or 403). |
| Rate limited | The provider answered 429. |
| Provider unavailable | Time-out, network failure or a 5xx answer. |

The result and the time of the check are saved and shown on the card.

### FR-005

The system SHALL save a connection even when the check does not answer **Connected**, and show
the result, so an investor can save a key while the provider is down. A connection whose last
check was **Key refused** SHALL be marked as needing attention.

### FR-006

The system SHALL let the investor replace a saved key (entering a new one) or change the model
without re-entering the key. Changing the key re-checks it; changing only the model re-checks
the model.

### FR-007

The system SHALL let the investor mark one saved connection as **active**. The first connection
saved becomes active. When the active connection is removed, no connection is active until the
investor picks one (the app does not pick for them).

### FR-008

The system SHALL let the investor remove a connection after a confirmation. The key is deleted
from storage at once; there is no Undo, since the key cannot be shown again.

### FR-009

The system SHALL offer, for later slices, a server-side way to get the active connection (provider,
model, decrypted key) for the signed-in investor, and SHALL answer "no active AI provider" when
none is set. No route in this slice returns the key.

### FR-010

The system SHALL show on the AI page a short notice that requests go to the chosen provider
under the investor's own account and terms, that the provider may charge for use, and that the
app never sends share counts, prices or cost amounts to an AI provider.

### FR-011

The system SHALL show every text of the page in English and Thai.

## Non-Functional Requirements

### NFR-001

**Security of keys** — Keys are encrypted at rest with an authenticated cipher (AES-256-GCM)
under a server secret that is not in the database, with a fresh nonce per encryption and the
investor and provider bound as associated data, so a ciphertext copied to another row does not
decrypt. A database dump alone reveals no key. The encryption secret is required when the API
starts in production; without it the AI routes answer 503 and the rest of the app works.

### NFR-002

**Privacy** — Every connection carries the investor's user id; an investor reads and changes only
their own connections. No response, log line, error body, backup, export or page address ever
contains a key or any part of it beyond the last four characters. Provider error bodies are not
passed through to the investor or the log.

### NFR-003

**Outbound calls** — The API calls only the three providers' fixed hosts
(`api.anthropic.com`, `api.openai.com`, `generativelanguage.googleapis.com`) over HTTPS; the
investor cannot change the host. A check times out after 10 s. An investor can run at most 10
checks per minute (429 `too_many_checks` beyond that).

### NFR-004

**Performance** — The AI page shows within 1 s (p95). Saving or testing answers within 10.5 s in
the worst case (the time-out) and is not counted against the API's p95 budget for other routes.

### NFR-005

**Accessibility and responsiveness** — WCAG 2.2 AA in light and dark themes and in Thai, keyboard
operable, no sideways page scroll from 360 px.

## Constraints

- Stack as in `CLAUDE.md`. Third-party services go through a port with one adapter per vendor and
  a fake (`integrations/` pattern); the provider SDKs or HTTP calls live only in those adapters.
- The brief's privacy rule binds every later AI slice: shares and cost basis never go to a third
  party, the data provider and AI providers included.
- No new infrastructure (no secrets manager in v1.0); the encryption secret is an environment
  variable read in `src/config/env.ts`.

## Out of Scope

- Any AI feature (prompts, summaries, classifications, chat) and its eval.
- An app-provided key, usage metering, spending limits or cost display.
- Other providers (Azure OpenAI, Bedrock, Vertex, local or OpenAI-compatible servers), custom base
  URLs, organisation or project ids.
- Reading the model list live from the provider into the picker.
- Key rotation of the server encryption secret (the stored key version allows it later).
- Including connections in the backup or export.

## Open Questions

### OQ-1

Resolved (owner, 2026-12-12): `/settings/ai`, opened from a new **Settings** item in the account
menu.

### OQ-2

Resolved (owner, 2026-12-12): Claude `claude-sonnet-5-5` (default), `claude-opus-5-5`,
`claude-haiku-5-5`; the OpenAI and Gemini lists are filled from each provider's current docs when
the domain task starts, and recorded in the task's report.
