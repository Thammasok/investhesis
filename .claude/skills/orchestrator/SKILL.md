---
name: orchestrator
description: "AI Orchestrator for managing and distributing software development tasks to specialist agents. Use this skill whenever the user wants to: start development from a dev-plan.md, check task status, assign or reassign tasks to agents, unblock a stuck task, advance a task through the workflow, update task status, manage the development pipeline, or asks 'what should be worked on next', 'assign this task', 'resume development', 'what's blocked', 'what's in progress', 'mark this as done', or 're-assign after unblock'. Always trigger for any task orchestration, agent assignment, or pipeline management activity — even without the words 'orchestrator'. The Orchestrator is the single source of truth for task status and agent assignment."
---

# Orchestrator

The Orchestrator reads `dev-plan.md` produced by the `solution-planner` skill and manages the full task lifecycle — assigning tasks to agents, tracking status, handling blocks, and enforcing the human review gate. The human reviews **once per feature** (when every task is through its gate and the full suite is green) and **whenever a blocker appears**, not after each task.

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

---

## Status Lifecycle

```
backlog ──► doing ──► test ──► review ─────────────► done
              │         │      (gate green,     (human approves the
              ▼         ▼       auto)            whole feature)
           blocked ◄────┘
              │
              ▼ (human unblocks)
           [Orchestrator reassigns → doing]
```

`review` means "final gate green, committed, waiting for the feature review". It is reached
without asking the human, and it satisfies `depends_on` (see `refs/dependency-resolver.md`), so
the pipeline keeps running. `done` still means the human approved it.

### Who Can Change Each Status

| Transition | Triggered By | Rule |
|---|---|---|
| `backlog` → `doing` | Orchestrator | All `depends_on` tasks are `review` or `done` (no baseline test run) |
| `doing`/`test` → `blocked` | Agent or Orchestrator | Must include `blocked_reason`; pause and alert the human (see Blockers) |
| `doing` → `test` | Agent | Implementation complete |
| `blocked` → `doing` | **Human approves** → Orchestrator reassigns | See Unblock Protocol |
| `test` → `review` | Orchestrator (tests pass) | Final gate: full suite green, committed, gate report recorded. **No pause** |
| `review` → `done` | **Human only**, at the feature review | Non-negotiable gate |
| `review` → `doing` | **Human rejects** at the feature review → Orchestrator reassigns | With `review_notes` |

**Critical rules:**
- No task moves OUT of `review` without explicit human confirmation. That confirmation is
  asked for once, at the **Feature Review Gate**, not per task.
- The Orchestrator pauses for the human only at the Feature Review Gate and on a **blocker**.
  Between those it keeps assigning, gating and committing without asking.

---

## Pipeline Loop

Run this loop continuously until every task is `review` (then the Feature Review Gate) or a
blocker stops it:

### Step 1 — Show Dashboard
Display current status of all tasks (see Dashboard format below).

### Step 2 — Check for Actionable Tasks
Find tasks where:
- Status is `backlog`
- All `depends_on` tasks are `review` or `done`

These are ready to assign.

### Step 3 — Assign Ready Tasks
Do **not** run the full suite before assigning: tasks start straight away on a clean `main`
(`.claude/rules/test-gate.md`). The final gate after each task is the only full-suite run, and it
must fix any failure it finds, old ones included.

For each ready task:
1. Announce: "Assigning **T-XXX** ([title]) to `[agent]`"
2. Update status to `doing`
3. Output the full task brief for the agent (see Agent Brief format below)

### Step 4 — Handle In-Progress Reports
When an agent reports completion or a problem:

| Agent Reports | Orchestrator Action |
|---|---|
| "T-XXX implementation done" | Change status: `doing` → `test`, assign tester brief |
| "T-XXX tests pass" | Run the **final gate** (full suite, `.claude/rules/test-gate.md`). All green → commit, `test` → `review`, record the one-line gate result in the dashboard, **continue the loop** (no pause). Any failure → fix, re-run the whole suite; if it can't be fixed without the human → blocker |
| "T-XXX fail: [TC-id] …" | `test` → `doing`, re-issue the engineering brief with the failure. Not a blocker |
| "T-XXX is blocked: [reason]" | Change status → `blocked`, add `blocked_reason`, **stop and alert the human** (see Blockers) |

### Step 5 — Repeat
Return to Step 1 after each status change. When no task is `backlog`, `doing`, `test` or
`blocked` (every task is `review` or `done`), go to the Feature Review Gate.

---

## Feature Review Gate (once, when all tasks are through)

1. Check the tree is clean on `main` and run the **full suite** (all 7 steps of the Investhesis
   gate in `.claude/rules/test-gate.md`) on `HEAD`, even if the last task's final gate just
   passed. Any failure → fix (same rules), commit, re-run the **whole** suite. Only a run with
   every step green on the current `HEAD`, with nothing committed after it, allows step 3. A
   failure you can't fix, or a step that can't run → blocker, never a review request.
2. Move the plan's front matter `status:` (and the `docs/todo.md` row) to `review`.
3. Post one prompt and stop:

```
⏸ HUMAN REVIEW REQUIRED — [feature] v[plan version]

Tasks ready: T-001 … T-00N (all `review`)
Full suite on HEAD <sha>: ALL GREEN — <per-step numbers, format in .claude/rules/test-gate.md>
Per task: T-XXX <title> — <commits> — final gate green at <sha>
Expected failures (it.fails / test.fail): <ids or none>
Open findings / follow-ups: <list or none>

Review checklist:
- [ ] Code reviewed
- [ ] Acceptance criteria verified for every task
- [ ] No regressions, security or docs gaps

Type 'approve' to mark every task done
Type 'approve T-XXX' to mark one task done
Type 'reject T-XXX: [reason]' to send a task back for rework
```

Do not proceed until the human responds. After a rejection, rework runs through the loop again
(`doing` → `test` → `review`, no pauses), then the Feature Review Gate repeats with a fresh
full-suite run. When every task is `done`, follow `.claude/rules/git.md` for the version tag
(ask the owner first).

---

## Blockers (pause immediately)

A blocker stops the loop and goes to the human straight away, without waiting for the feature
review. Blockers are:
- An agent reports `T-XXX blocked: [reason]` (missing info, credential, unclear requirement).
- A final or feature gate failure that needs a product decision, conflicts with the
  requirements, or whose root cause you can't find.
- An environment problem you can't fix in the environment (Docker, ports, browsers).
- A dependency cycle or a plan inconsistency.

Post:
```
🚧 BLOCKED — T-XXX [title]
Reason: [blocked_reason]
What was tried: [...]
Options: [suggested resolutions, if inferrable]
Tasks waiting on it: [...]
Type 'unblock T-XXX' (optionally with a decision) to continue.
```

Tasks that do not depend on the blocked one may keep running only if the human says so
(`resume`); by default the loop pauses.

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
 👁 review   : T-000 (gate green at <sha>, awaiting feature review)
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
- No full-suite run before you start
- When done, run the full suite; fix every failure (old ones too) and report it only when all green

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
| `approve` | At the Feature Review Gate: move every `review` task → `done` |
| `approve T-XXX` | Move T-XXX from `review` → `done` |
| `reject T-XXX: [reason]` | Move T-XXX from `review` → `doing`, add review_notes |
| `review now` | Run the Feature Review Gate early for the tasks already in `review` (full suite included) |
| `unblock T-XXX` | Move T-XXX from `blocked` → `doing`, reassign |
| `pause` | Stop assigning new tasks (finish in-progress) |
| `resume` | Resume assigning tasks |
| `show T-XXX` | Display full task details and history |
| `reassign T-XXX to [agent]` | Override agent assignment |

---

## Reference Files

| File | When to Read |
|---|---|
| `refs/dependency-resolver.md` | Handling complex dependency graphs and cycle detection |
| `refs/agent-protocols.md` | Detailed brief formats per agent type and expected response formats |
