---
name: solution-planner
description: "Expert Solution Planner for software projects — runs a structured 4-phase pipeline (Requirements Gathering → System Design → UX/UI Design → Development Plan with TDD test cases) and produces machine-readable artifacts for downstream AI agents to consume. Use this skill whenever the user mentions: requirements, user stories, functional spec, system design, architecture, ERD, API design, task breakdown, development plan, sprint plan, WBS, test scenarios, test cases, test data, TDD, unit test design, API testing, integration testing, or asks to 'plan a feature', 'design a system', 'break down this project', 'create a dev plan', 'gather requirements', 'define scope', 'plan a sprint', 'design test cases', or 'prepare tasks for development'. Always trigger for any project planning, scoping, architecture, or test design task — even without the words 'solution planner'. Each phase produces a standalone artifact saved to docs/features/[feature-name]/v[version]/ so work can be paused and resumed at any phase boundary."
---

# Solution Planner

A 4-phase pipeline that takes a feature or project idea from raw input to a machine-readable development plan ready for an AI Orchestrator to distribute to developer agents.

## How to Use This Skill

Work through phases **sequentially**. Each phase ends with a saved artifact. You can stop after any phase and resume later by loading the artifact.

```
Phase 1: Requirements Gathering  →  docs/features/[feature-name]/v[version]/requirements.md
Phase 2: System Design           →  docs/features/[feature-name]/v[version]/design.md
Phase 3: UX/UI Design            →  docs/features/[feature-name]/v[version]/ux-design.md  ← skip for backend-only features
Phase 4: Development Plan        →  docs/features/[feature-name]/v[version]/dev-plan.md   ← Orchestrator entry point
```

**Artifact path rules:**
- `[feature-name]` — kebab-case name (e.g. `customer-health-claims`, `user-auth`)
- `[version]` — matches the `version:` field, prefixed with `v` (e.g. `v1.0`, `v1.1`)
- All artifacts share one directory: `docs/features/[feature-name]/v[version]/`
- New version = new directory — never overwrite a previous version
- The directory depth is **fixed** — every artifact is exactly three levels below `docs/` (`docs/features/[feature-name]/v[version]/`), which is what makes the relative asset path in the skeleton below work unchanged in every slice

Before starting, ask the user:
1. Greenfield or existing system?
2. Which phase to start from? (if resuming, ask for the artifact directory path)
3. What is the feature/project in one sentence?

---

## Artifact Format — Markdown

**All four phase artifacts are written as `.md`** (Markdown), kept in the project as version-controlled documentation.

### Conventions

| Convention | Why |
|---|---|
| Give every requirement identifier — `FR-001`, `UC-001`, `NFR-001`, `OQ-1` — its **own Markdown heading whose text is the id alone** (`#### FR-003`), with the statement as the paragraph below | The renderer generates the anchor from the heading text, so `requirements.md#fr-003` works with no extra markup. Later phases cite earlier requirements by anchor instead of restating them. |
| **Never write raw HTML anchors** — no `<a id="…"></a>`, no `<a name="…">`, anywhere in an artifact | They are noise in the source, invisible in review, and drift from the text they label. If an id has no heading, it gets one; it never gets an HTML tag |
| Link a task by its generated heading slug — `### T-003 — Repository layer` is `#t-003--repository-layer` (lower-case, punctuation dropped, spaces → `-`) | Task headings keep their title because the Orchestrator reads `### T-XXX — title` |
| Link an ADR to its section — `[ADR-012](design.md#key-decisions)` | ADRs live in a table row, which has no anchor of its own |
| Use consistent heading levels | `#` for title, `##` for major sections, `###` for subsections |
| Acceptance criteria use task list syntax `- [ ]` | Clear, readable, and can be checked off manually |
| Mermaid diagrams use fenced code blocks with `mermaid` language | Renders in most Markdown viewers (GitHub, VS Code, etc.) |
| Keep metadata at the top of each file | Front matter for version, status, date, and dependencies |

---

## Phase 1 — Requirements Gathering

**Goal:** Produce a complete, unambiguous requirements artifact.

**Steps:**
1. Run a structured elicitation session (see `refs/requirements-guide.md`)
2. Identify: actors, use cases, functional requirements, non-functional requirements, constraints, out-of-scope
3. **Performance NFRs start from the current limits.** Read `docs/overview/performance-baseline.md`.
   Every speed bar names a size taken from the feature's own limits ("regroup 1,000 stocks in under
   200 ms"), cites the pattern row it builds on, and says when the feature pushes a pattern past the
   size it was measured at. Raising a limit (more rows, more entities) is itself a requirement.
4. Surface and resolve ambiguities before moving on
4. Write `docs/features/[feature-name]/v[version]/requirements.md`

> **If the feature has an LLM in it**, an NFR like "answers must be accurate" is unbuildable. Pin
> the success signal here — the eval set, the metric, and the threshold that counts as passing —
> plus a token budget and a p95 latency target. The `ai-engineer` skill treats an unevaluated LLM
> feature as a liability rather than a feature, and Phase 2 cannot choose a mechanism without a
> bar to measure it against.

**Output contract**:

```markdown
---
version: 1.0
status: draft
date: YYYY-MM-DD
---

# Requirements: [Feature/Project Name]

## Actors

- **[Actor]** — [role description]

## Use Cases

### UC-001

**[title]** — [description]

## Functional Requirements

### FR-001

The system SHALL [behaviour] when [condition]

## Non-Functional Requirements

### NFR-001

**[type]** — [requirement with a measurable threshold]

## Constraints

- [constraint]

## Out of Scope

- [item]
```

✅ **Phase gate:** Confirm with user. Save to `docs/features/[feature-name]/v[version]/requirements.md`.

---

## Phase 2 — System Design

**Goal:** Translate requirements into a concrete technical design.

**Steps:**
1. Read `requirements.md` (or ask user for the path)
2. Select architecture and design patterns (see `refs/design-patterns.md`)
3. **If any part of the feature prompts a model, retrieves for one, calls tools on its behalf, or
   is judged by one** — invoke the `ai-engineer` skill for that part and record its output as ADRs
   here, not in the engineering task:
   - the mechanism chosen on the **prompt → RAG → fine-tune → agent** ladder, and the measured gap
     that justifies each escalation past the cheapest one that meets the bar
   - the token budget and the p95 latency target the design is held to
   - the eval strategy — golden set, metric, threshold — that proves it works
   - the provider abstraction, so the model can be swapped without reshaping the app
4. **Check the design against the current limits** (`docs/overview/performance-baseline.md`).
   For each screen and endpoint, name the pattern it uses (browser-side regroup, re-read after a
   save, canvas, list rendered whole, API transaction) and its headroom at the feature's maximum
   size. When that size is past what was measured, the headroom is under 20 %, or an open finding
   sits on the pattern: measure a spike before choosing, or design the next pattern in (paging,
   windowing, in-place update, server-side filtering). Record it in a `## Capacity` section.
   In the same section list the **shared surfaces** the feature touches: the entry chunk (a new
   route or catalogue), the account menu and sidebar, the static scans (URLs, literals, import
   fences) and other features' E2E walks. Each touched surface becomes a line in a task's
   description in Phase 4, so its failing test is planned work, not a surprise. (AI-R1)
   When the feature adds a block, column or heading to an existing page, search `apps/web/src` and
   `e2e/` for that page's route and visible texts and name its existing tests (header text, heading
   and table counts, English-leak allowlists) in the same list. (OV-R3)
   A design limit found at the feature gate costs a new plan version; found here it costs a spike.
5. Produce: component diagram, data model, API contracts, key decisions
6. Write `docs/features/[feature-name]/v[version]/design.md`

**Output contract**:

```markdown
---
version: 1.0
status: draft
date: YYYY-MM-DD
requires: requirements.md
---

# System Design: [Feature/Project Name]

## Architecture Overview

```mermaid
flowchart LR
  …
```

## Components

| Component | Responsibility |
|-----------|----------------|
| [Component] | [responsibility] |

## Data Model

```
[ERD or table definitions]
```

## API Contracts

### [Endpoint]

- **Method / Path** — `GET /path`
- **Request** — […]

```json
{ "response": "shape" }
```

- **Errors** — […]

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-001: … | … | … | … |

## Capacity

| Screen / endpoint | Pattern (performance-baseline) | Max size in this feature | Measured at | Headroom | Action |
|---|---|---|---|---|---|
| … | … | … | … | … | reuse / spike / new pattern |

| Shared surface | Touched by | What changes | Task |
|---|---|---|---|
| entry chunk / account menu and sidebar / static scans / other features' E2E walks | … | … | T-00N |

## Dependencies

- **[external service/library]** — [why needed]
```

Cite requirements by anchor — `[FR-003](requirements.md#fr-003)` — rather than restating them.
The anchor exists because `FR-003` is a heading in `requirements.md`; never add an HTML `<a id>`
to make a link resolve.

✅ **Phase gate:** Confirm with user. Save to `docs/features/[feature-name]/v[version]/design.md`.

---

## Phase 3 — UX/UI Design

**Goal:** Produce approved wireframes and developer-ready component specs before the dev plan is written. Engineering tasks in Phase 4 will reference these specs directly.

**When to run:** Run for any feature with user-facing screens, components, or UI flows. **Skip this phase for backend-only features** (no screens, no UI changes) and proceed directly to Phase 4.

**Design source of truth:** the app that is already built (there are no separate mockup files).
Do not invent new colors, radii or component conventions: this phase maps the requirements to what
exists and specifies only what is new. (PROC-R5)

- `apps/web/src/index.css` — the theme tokens (light and dark, `--chart-1..8`, sidebar tokens),
  tuned to WCAG AA; reuse a token rather than picking a value
- `apps/web/src/components/ui/` — the installed shadcn/ui components (nova preset); name a
  component to add with `shadcn add` when the set lacks it
- Shared building blocks: `components/data-table/` (every table), `components/page-header.tsx`,
  `components/date-picker.tsx`, `features/stock-filters/` (`FilterToolbar`, `ScopeSelect`), and
  the dialog, focus and Undo-toast patterns described in `CLAUDE.md`
- The `ux-design.md` of the nearest existing feature in `docs/features/`, for patterns to repeat
- The catalogues in `apps/web/src/i18n/locales/{en,th}/`: every new text needs both languages

**Steps:**
1. Read `requirements.md` + `design.md`
2. Find the existing screens and components the feature touches or resembles (run the app or read
   the views) and the earlier `ux-design.md` that covers them
3. Produce lo-fi wireframes and hi-fi component specs for new screens, states and variations;
   for anything an existing screen already does, name the component and file instead of
   re-specifying it
4. For critical or complex new flows, also invoke design review
5. Confirm with user that designs are approved before proceeding to Phase 4
6. Write `docs/features/[feature-name]/v[version]/ux-design.md`

**Lo-fi wireframe rules:**
- Structure and layout only — no colors, no typography styling
- Every **new** screen or state in scope must be wireframed (happy path + error + empty states);
  a screen an existing view already covers can be referenced by its file instead
- Annotate key interactions, user flow, and layout intent
- ASCII wireframes go inside `<pre>` so their alignment survives

**Hi-fi component spec rules:**
- **shadcn/ui first** (`.claude/rules/web-ui.md`, PROC-R13): an installed component, then one to add
  with `shadcn add`, then a composition of shadcn parts. An element that needs hand-written UI is
  listed as such with the reason, so the owner sees it at the design review.
- Map every element to a specific shadcn/ui component with exact `variant` and `size`, consistent
  with how the existing views in `apps/web/src/` use that component
- Specify Tailwind CSS v4 classes per element, using theme tokens from `apps/web/src/index.css`
  (e.g. `--primary`, `--chart-1..8`, `--sidebar-*`) rather than hardcoded colors
- Define all interactive states: default, hover, focus, disabled, error, loading
- Specify responsive breakpoints (mobile → tablet → desktop layout changes)
- Document accessibility requirements (WCAG AA contrast, aria roles, keyboard nav)

**Design review rules (optional — use for critical flows only):**
- Evaluate using Nielsen's 10 heuristics; score each issue 1–4
- Verify WCAG AA contrast on all text and interactive elements
- Confirm keyboard navigation flow
- Block Phase 4 if any critical (score 4) or major (score 3) issue is unresolved

**Output contract**:

```markdown
---
version: 1.0
status: approved
date: YYYY-MM-DD
requires: design.md
---

# UX/UI Design: [Feature/Project Name]

## Screens in Scope

- **[Screen name]** — [purpose and route]

## Lo-fi Wireframes

### [Screen name]

```
[ASCII wireframe layout]
```

- **Layout notes** — [key structural decisions]
- **User flow** — [happy path → error/empty transitions]
- **Annotations** — [interaction intent per element]

## Hi-fi Component Specs

### [Screen name]

#### Layout

- **Wrapper** — [shadcn/ui component, Tailwind classes]
- **Responsive** — [sm → md → lg layout changes]

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| … | … | … | … | default, hover, focus, disabled, error |

#### Accessibility

- **Contrast** — [ratio for each text/bg pair]
- **ARIA roles** — [roles assigned to interactive elements]
- **Keyboard navigation** — [tab order, focus trap if modal]

## Design Review

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| … | … | … | … | … |

### Accessibility Audit

- **WCAG AA** — [pass/fail per element]
- **Keyboard flow** — [confirmed/issues]
```

✅ **Phase gate:** Confirm designs are approved with user. Save to `docs/features/[feature-name]/v[version]/ux-design.md`. Do **not** proceed to Phase 4 until the user confirms approval.

---

## Phase 4 — Development Plan

**Goal:** Break design into concrete, assignable engineering tasks. UX/UI design is already complete (Phase 3 artifact). Engineering tasks embed unit-level TDD specs so the engineer can write code against a clear contract.

**Steps:**
1. Read `requirements.md` + `design.md` + `ux-design.md` (if it exists)
2. Decompose into tasks using WBS (see `refs/task-breakdown.md`)
3. For each engineering task, embed **unit-level** `test_cases` (given/when/then) as the TDD contract.
   When a task changes a shared rule, alias, type or set (a Zod schema alias such as `Backup`, a check that
   now runs on every write, the list of OpenAPI paths, the visible tabs), search `apps/`, `packages/`,
   `e2e/` and `scripts/` for what uses it, and list the tests, fakes and seeds that must change in a
   "Changed behaviour" paragraph of the plan. Each keeps its id and assertion. A search that skips `e2e/`
   or `scripts/` misses seeds and helpers (CASH-R1)
4. Add one `software-tester-design` task (runs in parallel with engineering — no implementation dependency).
   Give each slice one id scheme: the engineering tasks' contract ids use their own range (`TC-U-nn`), and the
   design task ends with a table that maps each contract id to the `TC-A` / `TC-C` / `TC-E` ids that automate
   it, so no extra test lacks an id (CASH-R3)
5. Add one `software-tester-automation` task (depends on all engineering tasks + the design task)
6. For an LLM feature, add one `ai-engineer` **eval** task — the harness, the golden set, and the
   regression threshold from `design.md`. It is a deliverable of its own, never a line item inside
   the feature task, and it gates the slice the way the test tasks do
7. Assign agent types, set dependencies, initialize all statuses to `backlog`
8. Write `docs/features/[feature-name]/v[version]/dev-plan.md`

> **No UX/UI tasks in the dev plan.** Lo-fi, hi-fi, and design review were completed in Phase 3. Do NOT add `ux-ui-designer` tasks to the dev plan. Frontend engineering tasks may reference `ux-design.md` in their description but do not `depends_on` any design task — the design is already approved.

**Agent type assignment:**

| Agent | When to assign |
|---|---|
| `software-engineer-backend` | Fastify routes, services, repositories (Drizzle), Zod schemas, migrations in `supabase/migrations/`, auth, logging, and the shared rules in `packages/domain` — lives under `apps/api/` and `packages/domain/` (PROC-R6) |
| `react-vite-developer` | Vite + React SPA: React Router v8 routes in data mode (loaders and actions; no TanStack Router, TanStack Query or Zustand in this repo), views, components, hooks, i18n catalogues, shadcn/ui components per the approved `ux-design.md` — lives under `apps/web/` (PROC-R6) |
| `ai-engineer` | The AI-specific work the Phase 2 ADRs settled: prompts and prompt templates, structured-output schemas and their validation, the RAG pipeline (chunking strategy, embedding choice, hybrid search, reranking), the agent loop and its tool definitions, guardrails, and the eval harness |
| `software-tester-design` | Designs all formal TC-xxx test cases (unit boundaries, API, E2E, integration) — runs in parallel with engineering tasks; depends only on requirements/design |
| `software-tester-automation` | Converts TC-xxx cases into runnable scripts — depends on ALL engineering tasks + the design task |

> Never assign a task that touches both `apps/api/` (or `packages/domain/`) and `apps/web/` to a single agent — split into a `software-engineer-backend` task and a `react-vite-developer` task. Backend tasks should follow the layered architecture and conventions in `.claude/skills/software-engineer-backend/SKILL.md` rather than being re-specified here.

> **Split an AI task along the same seam.** `ai-engineer` owns the retrieval *strategy*, the prompt,
> the agent loop, and the eval; `software-engineer-backend` owns the route that calls it, the vector
> database it queries, the queue it runs on, auth, and deployment. "Design the retrieval and stand
> up Qdrant behind an endpoint" is two tasks, not one.

### Task block format — read this before writing the plan

The Orchestrator **edits this file in place**, flipping `status:` as tasks move
`backlog → doing → test → review → done` and adding `blocked_reason:` when a task stalls.

Each task's fields are stored in a YAML-style code block in the same line-oriented format
the Orchestrator already edits — one field per line, `- key: value`. The heading above it carries
the task id, so its generated slug (`#t-001--short-title`) is the link target — no HTML anchor.

**Output contract**:

```markdown
---
version: 1.0
status: active
date: YYYY-MM-DD
requires: design.md
ux-design: ux-design.md  # omit if backend-only
---

# Development Plan: [Feature/Project Name]

## Summary

- **Total tasks** — N
- **Estimated effort** — X days
- **Critical path** — [T-001](#t-001) → [T-003](#t-003) → [T-007](#t-007)

## Tasks

### T-001 — [short title — engineering task]

```yaml
- title: [short title]
- description: >
  [what needs to be done and why. For frontend tasks, reference the approved
  ux-design.md component specs directly — e.g. "implement per ux-design.md §Screen Name".]
- agent: software-engineer-backend | react-vite-developer
- depends_on: []
- status: backlog
- size: S | M | L
```

#### Acceptance criteria

- [ ] [binary, testable criterion]

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-001
    scenario: [behaviour being tested]
    given: [precondition / input state]
    when: [action or function call]
    then: [expected output or side effect]
    test_data:
      input: [concrete value]
      expected: [concrete expected result]
  - id: TC-U-002
    scenario: [edge case or error path]
    given: [precondition]
    when: [action]
    then: [expected error or boundary behaviour]
    test_data:
      input: [value]
      expected: [error type or message]
```

**Notes** — [optional context, gotchas, known edge cases]

### T-002 — Design test cases — [feature]

```yaml
- title: Design test cases — [feature]
- description: >
  Using the software-tester-design skill, produce structured TC-xxx test cases covering
  all test levels: unit boundaries, API (happy path + error paths + auth), frontend
  component, and E2E flows. Run Steps 0–4 (SUT definition → business flow → field specs
  → scenarios → test data). Output must be in TC-xxx format for software-tester-automation, with a
  table mapping each engineering task's contract id to the TC ids that automate it.
- agent: software-tester-design
- depends_on: []
- status: backlog
- size: S | M | L
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-xxx cases cover happy path, boundaries, error paths, and business rules
- [ ] Each TC includes Level, Input, Expected Output, Preconditions, and Mock needed

**Notes** — Runs in parallel with engineering tasks; depends only on requirements/design, not on code.

### T-003 — Automate tests — [feature]

```yaml
- title: Automate tests — [feature]
- description: >
  Using the software-tester-automation skill, convert the TC-xxx cases from T-002 into
  runnable scripts at the appropriate levels (Unit, API, Frontend Component, E2E).
  This is the last task of the plan and it owns the feature gate: its gate is the full suite
  (all 7 steps, the whole E2E run with `final`) on HEAD, not the task gate.
- agent: software-tester-automation
- depends_on: [T-001, T-002]
- status: backlog
- size: S | M | L
```

#### Acceptance criteria

- [ ] All TC-* from T-002 automated and passing
- [ ] Coverage >= [threshold]%
- [ ] Test report produced with pass/fail per TC-id
- [ ] Full suite green on HEAD, unrelated failures included; the run (sha, numbers) is in the report

**Notes** — Report "T-XXX done" with the full test report when all TCs pass. Do not move this task
to `review` while any step of the full suite is red, whoever caused the failure. (AI-R2)

## Status Legend

| Status | Changed By | Meaning |
|--------|-----------|---------|
| `backlog` | Orchestrator | Ready, waiting to be picked up |
| `doing` | Orchestrator / Agent | Agent actively working |
| `blocked` | Agent | Stuck, needs human intervention |
| `test` | Agent | Dev done, needs testing |
| `review` | Agent / Tester | Human must review before advancing |
| `done` | Human | Approved and complete |
```

✅ **Phase gate:** Confirm with user. Then:
1. Save to `docs/features/[feature-name]/v[version]/dev-plan.md`
2. Append a row to the "Slices under development" table in `docs/todo.md` — the Orchestrator's
   index and the entry signal named in `CLAUDE.md`. Edit that table in place; **never regenerate
   `todo.md`**, which would discard the carried-work table below it:
   ```markdown
   | [Feature Display Name] | v[version] | [dev-plan.md](feature-name]/v[version]/dev-plan.md) | todo | [gate reached] | YYYY-MM-DD |
   ```

---

## General Guidelines

- Acceptance criteria must be binary and testable — flag any that are vague
- `blocked` tasks must include a `blocked_reason` field
- Greenfield: create setup/CI/environment tasks first
- Existing systems: include a discovery/audit task as the first engineering task before any implementation tasks
- Backend-only features: skip Phase 3 entirely; no ux-design.md is created
- LLM behaviour is **evaluated, not asserted**: the golden set, LLM-as-judge rubric, and regression
  thresholds belong to an `ai-engineer` task, while `software-tester-design` / `-automation` keep
  everything deterministic around it. Never write a non-deterministic model output as the `then:` of
  a `TC-U-xxx` — pin the schema, the guardrail, and the fallback instead, and leave quality to the eval
- Every artifact must be well-formed Markdown — valid syntax, no raw HTML anchors (`<a id>` / `<a name>`), no two headings with the same generated slug, and no internal link pointing at a heading slug that does not exist

## Reference Files

| File | When to Read |
|---|---|
| `refs/requirements-guide.md` | Phase 1 — elicitation techniques |
| `refs/design-patterns.md` | Phase 2 — architecture and design decision frameworks |
| `refs/task-breakdown.md` | Phase 4 — WBS, sizing, and task writing guide |
| `refs/test-design-guide.md` | Phase 4 — TC-xxx format and test data strategy |
