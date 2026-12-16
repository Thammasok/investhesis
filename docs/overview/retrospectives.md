# Retrospectives: open actions

The short list an agent reads. One row per action that still needs something: the owner's answer, the work,
or a check that it worked. Closed actions are in [`retrospectives-archive.md`](retrospectives-archive.md),
which is read only by a process review or when the history of one action is wanted.

Actions come from each feature's `retrospective.md` (template `.claude/knowledges/retrospective.md`, ids
`<FEAT>-Rn`) and from process reviews (`docs/overview/process-reviews/`, ids `PROC-Rn`). The
`process-improver` skill keeps both files.

## Open

Status: `pending` (the owner has not answered) or `accepted` (not applied yet). When an action is applied
or rejected its row moves to the archive.

| Id | Feature | Action (short) | Target | Verify by (next feature) | Status |
|---|---|---|---|---|---|
| CASH-R1 | portfolio-cash | Planner: a changed shared rule or alias needs a "who else uses it" search over `apps/`, `packages/`, `e2e/`, `scripts/` and a list of the tests and seeds it changes, written into the plan | `.claude/skills/solution-planner/` | no task `friction:` line about a test, seed or alias the plan did not list | accepted |
| CASH-R2 | portfolio-cash | `scripts/db-start.mjs` recovers from a leftover container (stop the project's stack, retry once); the gate docs say a gate script stops at the first failed step | `scripts/db-start.mjs`, `.claude/rules/test-gate.md` | no gate run lost to a half-stopped stack | accepted |
| CASH-R3 | portfolio-cash | One test-id scheme per slice: the planner lists the task contract ids and the tester's `test-cases.md` maps each to its TC-A/C/E ids | `.claude/skills/solution-planner/`, `.claude/skills/software-tester-design/` | no `friction:` line about two id schemes | accepted |
| CASH-R4 | portfolio-cash | Requirements checklist: scope of every limit (per portfolio or per investor), largest amount, blank text, time zone of "today", before design starts | `.claude/skills/requirements-engineering/` | test design lists fewer than 3 cases blocked by owner questions | accepted |
| CASH-R5 | portfolio-cash | `pnpm test:quick` with the default ref on a clean `main` falls back to the last commit instead of selecting nothing | `scripts/test-quick.mjs` | no `friction:` line about test:quick selecting nothing | accepted |

## To verify

Applied, but no later feature has shown yet whether it worked. The next feature retrospective answers each
line from its own evidence (`worked` or `came back`), and the line is then removed here and the answer
written in the archive. An action that came back did not reach the cause: propose a deeper fix.

| Id | Verify by | Applied |
|---|---|---|
| AI-R1 | no unplanned change to another feature's test or to a shared budget | `0e771e1` |
| AI-R2 | the automate-tests task reaches review with the full gate green on that sha | `93f580d` |
| AI-R3 | the test report has no "pinned as built" behaviour the owner has not seen | `d9eb0c2` |
| AI-R4 | no new E2E spec is fixed for a race after its task went to review | `b041209` |
| AI-R5 | no `fix` commit that only repairs lint or typing | `71af839` |
| AI-R6 | no test race first seen at the feature gate | `6500d4b` |
| AI-R7 | no gate run lost to sleep, or to Low Power Mode, without the warning having been printed | `51c28f7` |
| PROC-R2 | no task brief asks for a full-suite run before the task | `8e37c04` |
| PROC-R3 | no review stop after a single task of a dev plan | `8e37c04` |
| PROC-R4 | task reports name the E2E specs run, or `full` | `41709a0` |
| PROC-R5 | ux-design.md cites existing views and tokens, no missing file | `41709a0` |
| PROC-R6 | no task or code proposes TanStack Router, TanStack Query or Zustand | `41709a0` |
| PROC-R7 | no artifact names Cadence, Pacta or ADR-003 as this repo's | `41709a0` |
| PROC-R8 | no backend task proposes Express, NestJS or Prisma | `41709a0` |
| PROC-R13 | every hand-written UI component of a feature has a comment naming the shadcn parts considered; the owner finds none that shadcn covers; `native-allowlist.ts` gets no new "as built" entry | `ce05bd3` |
| PROC-R10 | no feature needs it back | `dc0cc33` |
| PROC-R11 | agents read the code-map section before changing an area; no convention is missed for lack of it | `5646be4` |

## Recurring themes

Filled when a theme shows up in two or more features (for example measured contrast, 360 px
overflow, thin wall-clock margins), with the features and the cause-level fix proposed.
