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
| ADS-R1 | ai-providers v1.1 | Match decimal sentinels in logs as whole numbers | software-tester-automation | no test fails because a sentinel matched a timing or id | pending |
| ADS-R2 | ai-providers v1.1 | Copy a failed spec's result folder before another Playwright run | test-gate.md | the next unexplained flake has a trace to read | pending |
| ADS-R3 | ai-providers v1.1 | Make the battery warning visible at the top of an E2E run's log | `scripts/lib/power.ts`, `e2e/global-setup.ts` | a gate run started on battery prints the warning in the first 20 lines | pending |

## To verify

Applied, but no later feature has shown yet whether it worked. The next feature retrospective answers each
line from its own evidence (`worked` or `came back`), and the line is then removed here and the answer
written in the archive. An action that came back did not reach the cause: propose a deeper fix.

| Id | Verify by | Applied |
|---|---|---|
| AI-R3 | the test report has no "pinned as built" behaviour the owner has not seen | `d9eb0c2` |
| AI-R4 | no new E2E spec is fixed for a race after its task went to review | `b041209` |
| AI-R5 | no `fix` commit that only repairs lint or typing | `71af839` |
| PROC-R5 | ux-design.md cites existing views and tokens, no missing file | `41709a0` |
| PROC-R6 | no task or code proposes TanStack Router, TanStack Query or Zustand | `41709a0` |
| PROC-R7 | no artifact names Cadence, Pacta or ADR-003 as this repo's | `41709a0` |
| PROC-R8 | no backend task proposes Express, NestJS or Prisma | `41709a0` |
| PROC-R13 | every hand-written UI component of a feature has a comment naming the shadcn parts considered; the owner finds none that shadcn covers; `native-allowlist.ts` gets no new "as built" entry | `ce05bd3` |
| PROC-R10 | no feature needs it back | `dc0cc33` |
| PROC-R11 | agents read the code-map section before changing an area; no convention is missed for lack of it | `5646be4` |
| CASH-R2 | no gate run lost to a half-stopped stack | `d79b098` |
| OV-R4 | no test race first seen at the feature gate | `2f404d2` |
| OV-R3 | no `friction:` line about another slice's test the plan did not list | `8dae1f6` |
| OV-R2 | no axe failure first found in the automate-tests task | `2624984` |
| OV-R1 | no case changed because the app or schema cannot do it | `f779aab` |

## Recurring themes

Filled when a theme shows up in two or more features (for example measured contrast, 360 px
overflow, thin wall-clock margins), with the features and the cause-level fix proposed.
