# Retrospectives: actions across features

One row per proposed action from every feature's `retrospective.md` (template:
`.claude/knowledges/retrospective.md`). Read it at the start of a retrospective: an action that comes back in a
second feature means the first fix did not reach the cause.

The `process-improver` skill applies accepted actions and, in its review, answers each `Verify by`
from the features that came after (`worked`, `not yet tested`, `came back`). Reports of those reviews:
`docs/overview/process-reviews/`. Ids are `<FEAT>-Rn` from a feature retrospective and `PROC-Rn` from a
process review.

Status: `pending` (owner has not answered), `accepted`, `done` (applied, sha), `rejected` (reason).

| Id | Feature | Action (short) | Target | Verify by (next feature) | Status |
|---|---|---|---|---|---|
| AI-R1 | ai-providers v1.0 | Shared surfaces row in the design's Capacity section | solution-planner | no unplanned change to another feature's test or to a shared budget | done (`0e771e1`) |
| AI-R2 | ai-providers v1.0 | Automate-tests task owns the feature gate | solution-planner, test-gate.md | the automate-tests task reaches review with the full gate green on that sha | done (`93f580d`) |
| AI-R3 | ai-providers v1.0 | Undecided behaviour goes to the owner as R-x before automating | software-tester-design | the test report has no "pinned as built" behaviour the owner has not seen | done (`d9eb0c2`) |
| AI-R4 | ai-providers v1.0 | Repeat new E2E specs on 4 workers; wall-clock checks in quiet passes | software-tester-automation | no new E2E spec is fixed for a race after its task went to review | done (`b041209`) |
| AI-R5 | ai-providers v1.0 | Pre-commit lint and typecheck | scripts/git-hooks, package.json | no `fix` commit that only repairs lint or typing | done (`71af839`) |
| AI-R6 | ai-providers v1.0 | test:quick repeats selected specs and changed test files to find races early | test-quick.mjs, test-gate.md | no test race first seen at the feature gate | done (`6500d4b`) |
| AI-R7 | ai-providers v1.0 | Gate script warns or refuses on battery / lid sleep | gate script, test-gate.md | no gate run lost to sleep | accepted (owner 2026-12-15; a script change, so it needs a dev task under the test gate) |
| PROC-R1 | process (known gaps, 2026-12-15) | Remove the Pacta rule files (api, web, testing, database-and-stack, data-and-compliance); rewrite architecture.md for Investhesis | `.claude/rules/`, CLAUDE.md | no session loads a rule about OCR, Liquibase or tenants | done (`40c3e0c`) |
| PROC-R2 | process (known gaps, 2026-12-15) | Orchestrator: no baseline gate before a task | orchestrator | no task brief asks for a full-suite run before the task | done (`8e37c04`) |
| PROC-R3 | process (known gaps, 2026-12-15) | Orchestrator: task gate per task, one feature gate and review per feature | orchestrator, agent-protocols | no review stop after a single task of a dev plan | done (`8e37c04`) |
| PROC-R4 | process (known gaps, 2026-12-15) | Six skills: Test gate section says task gate, not full suite | ai-engineer, devops-engineer, react-vite-developer, software-engineer-backend, software-tester-automation, software-tester-execution, skill-orchestrator | task reports name the E2E specs run, or `full` | done (`41709a0`) |
| PROC-R5 | process (known gaps, 2026-12-15) | Planner Phase 3: design source is the built app, not missing `.claude/design/` mockups | solution-planner | ux-design.md cites existing views and tokens, no missing file | done (`41709a0`) |
| PROC-R6 | process (known gaps, 2026-12-15) | Planner Phase 4 and web skill: real web stack and paths (React Router data mode, `apps/web`) | solution-planner, react-vite-developer | no task or code proposes TanStack Router, TanStack Query or Zustand | done (`41709a0`) |
| PROC-R7 | process (known gaps, 2026-12-15) | Wrong project names: Cadence, ADR-003, Pacta E2E reference banner | 5 skills, 2 e2e-playwright references | no artifact names Cadence, Pacta or ADR-003 as this repo's | done (`41709a0`) |
| PROC-R8 | process (known gaps, 2026-12-15) | Backend skill: this repo's stack table before the generic sections | software-engineer-backend | no backend task proposes Express, NestJS or Prisma | done (`41709a0`) |
| PROC-R9 | process (known gaps, 2026-12-15) | Fix `agent: software-engineer-frontend` (no such skill) | value-chains v1.1 dev-plan, ai-engineer | every `agent:` names an existing skill | done (`535e00f`) |
| PROC-R10 | process (known gaps, 2026-12-15) | Remove the unused `rust-backend-engineer` skill | `.claude/skills/` | no feature needs it back | done (`dc0cc33`) |
| PROC-R11 | process (known gaps, 2026-12-15) | Move per-feature notes out of CLAUDE.md into `docs/overview/code-map/` (text unchanged), leave an index | CLAUDE.md, docs/overview/code-map/ | agents read the code-map section before changing an area; no convention is missed for lack of it | done (`5646be4`) |
| PROC-R12 | process (known gaps, 2026-12-15) | Remove duplicate and foreign knowledge notes | `.claude/knowledges/` | no skill points at a removed note | done (`dc0cc33`) |

## Recurring themes

Filled when a theme shows up in two or more features (for example measured contrast, 360 px
overflow, thin wall-clock margins), with the features and the cause-level fix proposed.
