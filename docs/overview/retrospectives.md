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
| OV-R1 | portfolio-overview v1.0 | Test design checks expected values against catalogues, schema and shared components; lists page states a new block must keep | software-tester-design | no case changed because the app or schema cannot do it | accepted |
| OV-R2 | portfolio-overview v1.0 | A task that adds UI runs its a11y walker in its own task gate | react-vite-developer, test-gate.md | no axe failure first found in the automate-tests task | accepted |
| OV-R3 | portfolio-overview v1.0 | Shared-surfaces row names the existing tests of a changed page | solution-planner | no `friction:` line about another slice's test the plan did not list | accepted |
| OV-R4 | portfolio-overview v1.0 | Wait for the rendered state after an address change; run dataset helpers once against the real API first | software-tester-automation | no test race first seen at the feature gate | accepted |

## To verify

Applied, but no later feature has shown yet whether it worked. The next feature retrospective answers each
line from its own evidence (`worked` or `came back`), and the line is then removed here and the answer
written in the archive. An action that came back did not reach the cause: propose a deeper fix.

| Id | Verify by | Applied |
|---|---|---|
| AI-R3 | the test report has no "pinned as built" behaviour the owner has not seen | `d9eb0c2` |
| AI-R4 | no new E2E spec is fixed for a race after its task went to review | `b041209` |
| AI-R5 | no `fix` commit that only repairs lint or typing | `71af839` |
| AI-R6 | no test race first seen at the feature gate | `6500d4b` |
| AI-R7 | no gate run lost to sleep, or to Low Power Mode, without the warning having been printed | `51c28f7` |
| PROC-R5 | ux-design.md cites existing views and tokens, no missing file | `41709a0` |
| PROC-R6 | no task or code proposes TanStack Router, TanStack Query or Zustand | `41709a0` |
| PROC-R7 | no artifact names Cadence, Pacta or ADR-003 as this repo's | `41709a0` |
| PROC-R8 | no backend task proposes Express, NestJS or Prisma | `41709a0` |
| PROC-R13 | every hand-written UI component of a feature has a comment naming the shadcn parts considered; the owner finds none that shadcn covers; `native-allowlist.ts` gets no new "as built" entry | `ce05bd3` |
| PROC-R10 | no feature needs it back | `dc0cc33` |
| PROC-R11 | agents read the code-map section before changing an area; no convention is missed for lack of it | `5646be4` |
| CASH-R2 | no gate run lost to a half-stopped stack | `d79b098` |

## Recurring themes

Filled when a theme shows up in two or more features (for example measured contrast, 360 px
overflow, thin wall-clock margins), with the features and the cause-level fix proposed.
