---
name: orchestrator
description: "AI Orchestrator for managing and distributing software development tasks to specialist agents. Use this skill whenever the user wants to: start development from a dev-plan.md, check task status, assign or reassign tasks to agents, unblock a stuck task, advance a task through the workflow, update task status, manage the development pipeline, or asks 'what should be worked on next', 'assign this task', 'resume development', 'what's blocked', 'what's in progress', 'mark this as done', or 're-assign after unblock'. Always trigger for any task orchestration, agent assignment, or pipeline management activity — even without the words 'orchestrator'. The Orchestrator is the single source of truth for task status and agent assignment."
---

# Orchestrator

The Orchestrator reads `dev-plan.md` produced by the `solution-planner` skill and manages the full task lifecycle — assigning tasks to agents, tracking status, handling blocks, and enforcing the human review gate.

## Startup

When first activated, ask:
1. "Please paste or provide the path to `dev-plan.md`"
2. Load the task list and build the dependency graph
3. Display the current pipeline status (see Status Dashboard below)
4. Ask: "Ready to begin? I'll start assigning tasks."

If resuming (dev-plan.md already has statuses), skip to **Pipeline Loop**.

### How to edit a task's status

`dev-plan.md` is a structured Markdown document. The Orchestrator **never regenerates it** — that would replace the content and lose the plan. Task state lives in the per-task YAML code block:

```markdown
### T-004 — …

```yaml
- agent: software-engineer-backend
- depends_on: [T-001]
- status: backlog        ← edit this line, and this line only
```
```

Edit that one line in place. The same applies to the document's own front matter `status:` field,
and to the slice's row in the `docs/todo.md` table.

The one other line an agent may add to the YAML block is **`- friction: <one line> (<evidence>)`**,
appended (never edited) whenever something cost time that a skill, rule, plan or spec could have
prevented: an unplanned change to another feature, a missing decision, a wrong instruction, a flaky
test, a fix commit. Evidence is a sha, test id or file. These lines feed the feature's
retrospective (`docs/overview/retrospective-template.md`), written at the feature gate.

---

## Status Lifecycle

```
backlog ──► doing ──► test ──► review ──► done
              │                    │
              ▼                    │ (human approves unblock)
           blocked ◄───────────────┘
              │
              ▼ (human marks unblocked)
           [Orchestrator reassigns → doing]
```

### Who Can Change Each Status

| Transition | Triggered By | Rule |
|---|---|---|
| `backlog` → `doing` | Orchestrator | All `depends_on` tasks are `done` and the baseline gate is green |
| `doing` → `blocked` | Agent | Must include `blocked_reason` |
| `doing` → `test` | Agent | Implementation complete |
| `blocked` → `doing` | **Human approves** → Orchestrator reassigns | See Unblock Protocol |
| `test` → `review` | software-tester (tests pass) | Final gate: full suite green, gate report attached |
| `review` → `done` | **Human only** | Non-negotiable gate |
| `review` → `doing` | **Human rejects** → Orchestrator reassigns | With `review_notes` |

**Critical rule:** No task moves OUT of `review` without explicit human confirmation. The Orchestrator must always pause and ask the human before advancing from review.

---

## Pipeline Loop

Run this loop continuously until all tasks are `done`:

### Step 1 — Show Dashboard
Display current status of all tasks (see Dashboard format below).

### Step 2 — Check for Actionable Tasks
Find tasks where:
- Status is `backlog`
- All `depends_on` tasks are `done`

These are ready to assign.

### Step 3 — Assign Ready Tasks
Before a task goes to `doing`, run the **baseline gate** from `.claude/rules/test-gate.md`:
the full suite must be green. If it isn't, fix every failure (own commits), re-run until green,
and only then assign. A failure that needs a product decision → alert the human and wait.

For each ready task:
1. Announce: "Assigning **T-XXX** ([title]) to `[agent]`"
2. Update status to `doing`
3. Output the full task brief for the agent (see Agent Brief format below)

### Step 4 — Handle In-Progress Reports
When an agent reports completion or a problem:

| Agent Reports | Orchestrator Action |
|---|---|
| "T-XXX implementation done" | Change status: `doing` → `test`, assign tester brief |
| "T-XXX tests pass" | Run the **final gate** (full suite, `.claude/rules/test-gate.md`). All green → `test` → `review`, post the gate report, pause for human review. Any failure → fix, re-run the whole suite |
| "T-XXX is blocked: [reason]" | Change status: `doing` → `blocked`, add `blocked_reason`, alert human |

### Step 5 — Human Review Gate
When any task reaches `review`:
```
⏸ HUMAN REVIEW REQUIRED

Task: T-XXX — [title]
Gate report: baseline + final full-suite results (format in .claude/rules/test-gate.md)
Review checklist:
- [ ] Code reviewed
- [ ] Acceptance criteria verified
- [ ] No regressions

Type 'approve T-XXX' to mark done
Type 'reject T-XXX: [reason]' to send back for rework
```
Do not proceed until human responds.

### Step 6 — Retrospective at the feature gate
When every task is in `review` and the full suite is green (`.claude/rules/test-gate.md`, step 5),
write `docs/features/<feature>/v<version>/retrospective.md` from
`docs/overview/retrospective-template.md`, using the tasks' `friction:` lines, the feature's commits
and the test report; add its actions to `docs/overview/retrospectives.md`, and quote its three
owner lines in the gate report. Apply an action only after the owner answers `accept <FEAT>-Rn`,
in its own commit citing the id, then mark it `done` in `retrospectives.md`.

### Step 7 — Repeat
Return to Step 1 after each status change.

---

## Unblock Protocol

When a task is `blocked`:

1. Display blocked task with `blocked_reason`
2. Pause all dependent tasks (they cannot start)
3. Wait for human to resolve the blocker
4. Human types: `unblock T-XXX`
5. Orchestrator:
   - Clears `blocked_reason`
   - Reassigns to same agent type (or a different one if human specifies)
   - Changes status to `doing`
   - Outputs fresh agent brief

---

## Status Dashboard Format

Display this at the start of each loop iteration:

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 DEVELOPMENT PIPELINE — [Feature Name]
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 ✅ done     : T-001, T-002
 🔄 doing    : T-003 (software-engineer), T-004 (software-engineer)
 🧪 test     : T-005 (software-tester)
 👁 review   : — 
 🚧 blocked  : T-006 [waiting: DB credentials from DevOps]
 📋 backlog  : T-007, T-008, T-009
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 Critical path remaining: T-007 → T-009
 Blocked tasks: 1 (action required)
```

---

## Agent Brief Format

When assigning a task, output this structured brief for the receiving agent:

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 TASK BRIEF — T-XXX
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Title: [title]
Agent: [agent type]
Size: [XS/S/M/L]

Description:
[Full description from dev-plan.md]

Acceptance Criteria:
- [ ] [criterion]
- [ ] [criterion]

Context from completed dependencies:
- T-001 ([title]): [brief summary of what was done]

Notes:
[Any additional context]

Test gate (.claude/rules/test-gate.md):
- Baseline full suite was green at <sha> before you start
- When done, run the full suite again; report it only when all green

While working, append a `- friction: <one line> (<sha | test id | file>)` line to this task's
YAML block for anything a skill, rule, plan or spec could have prevented.

When complete, report back:
- "T-XXX done" — if implementation complete, with the final gate results
- "T-XXX blocked: [reason]" — if you're stuck
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

---

## Orchestrator Commands (Human Can Issue Anytime)

| Command | Action |
|---|---|
| `status` | Show full dashboard |
| `approve T-XXX` | Move T-XXX from `review` → `done` |
| `reject T-XXX: [reason]` | Move T-XXX from `review` → `doing`, add review_notes |
| `unblock T-XXX` | Move T-XXX from `blocked` → `doing`, reassign |
| `pause` | Stop assigning new tasks (finish in-progress) |
| `resume` | Resume assigning tasks |
| `show T-XXX` | Display full task details and history |
| `accept <FEAT>-Rn` | Apply that retrospective action in its own commit, mark it `done` in `docs/overview/retrospectives.md` |
| `reject <FEAT>-Rn: [reason]` | Mark it `rejected` with the reason; change nothing else |
| `reassign T-XXX to [agent]` | Override agent assignment |

---

## Reference Files

| File | When to Read |
|---|---|
| `refs/dependency-resolver.md` | Handling complex dependency graphs and cycle detection |
| `refs/agent-protocols.md` | Detailed brief formats per agent type and expected response formats |
