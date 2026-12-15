# Retrospectives: closed actions (archive)

Every action that was applied or rejected, with what it changed and whether it worked. Not read in a normal
feature: the open list is [`retrospectives.md`](retrospectives.md). Read this file in a process review, or
to see why a skill or rule says what it says (search for the id that ends the paragraph, such as `(AI-R3)`).

Result: `not yet verified` (the id is still under "To verify" in the open list), `worked` or `came back`,
each with its evidence.

| Id | Feature | Action (short) | Target | Verify by | Closed as | Result |
|---|---|---|---|---|---|---|
| AI-R1 | ai-providers v1.0 | Shared surfaces row in the design's Capacity section | solution-planner | no unplanned change to another feature's test or to a shared budget | done (`0e771e1`) | not yet verified |
| AI-R2 | ai-providers v1.0 | Automate-tests task owns the feature gate | solution-planner, test-gate.md | the automate-tests task reaches review with the full gate green on that sha | done (`93f580d`) | not yet verified |
| AI-R3 | ai-providers v1.0 | Undecided behaviour goes to the owner as R-x before automating | software-tester-design | the test report has no "pinned as built" behaviour the owner has not seen | done (`d9eb0c2`) | not yet verified |
| AI-R4 | ai-providers v1.0 | Repeat new E2E specs on 4 workers; wall-clock checks in quiet passes | software-tester-automation | no new E2E spec is fixed for a race after its task went to review | done (`b041209`) | not yet verified |
| AI-R5 | ai-providers v1.0 | Pre-commit lint and typecheck | scripts/git-hooks, package.json | no `fix` commit that only repairs lint or typing | done (`71af839`) | not yet verified |
| AI-R6 | ai-providers v1.0 | test:quick repeats selected specs and changed test files to find races early | test-quick.mjs, test-gate.md | no test race first seen at the feature gate | done (`6500d4b`) | not yet verified |
| AI-R7 | ai-providers v1.0 | Keep the machine awake during test runs; warn on battery and in Low Power Mode (warns, does not refuse) | `scripts/lib/power.ts`, `e2e/global-setup.ts`, `scripts/no-e2e-run.mjs`, test-gate.md | no gate run lost to sleep, or to Low Power Mode, without the warning having been printed | done (`65d43f7`, `7ef92a7`, `51c28f7`; full gate green on `51c28f7`, 2026-12-15) | not yet verified |
| PROC-R1 | process (known gaps, 2026-12-15) | Remove the Pacta rule files (api, web, testing, database-and-stack, data-and-compliance); rewrite architecture.md for Investhesis | `.claude/rules/`, CLAUDE.md | no session loads a rule about OCR, Liquibase or tenants | done (`40c3e0c`) | worked: only `architecture.md`, `git.md` and `test-gate.md` are left in `.claude/rules/` (2026-12-15) |
| PROC-R2 | process (known gaps, 2026-12-15) | Orchestrator: no baseline gate before a task | orchestrator | no task brief asks for a full-suite run before the task | done (`8e37c04`) | not yet verified |
| PROC-R3 | process (known gaps, 2026-12-15) | Orchestrator: task gate per task, one feature gate and review per feature | orchestrator, agent-protocols | no review stop after a single task of a dev plan | done (`8e37c04`) | not yet verified |
| PROC-R4 | process (known gaps, 2026-12-15) | Six skills: Test gate section says task gate, not full suite | ai-engineer, devops-engineer, react-vite-developer, software-engineer-backend, software-tester-automation, software-tester-execution, skill-orchestrator | task reports name the E2E specs run, or `full` | done (`41709a0`) | not yet verified |
| PROC-R5 | process (known gaps, 2026-12-15) | Planner Phase 3: design source is the built app, not missing `.claude/design/` mockups | solution-planner | ux-design.md cites existing views and tokens, no missing file | done (`41709a0`) | not yet verified |
| PROC-R6 | process (known gaps, 2026-12-15) | Planner Phase 4 and web skill: real web stack and paths (React Router data mode, `apps/web`) | solution-planner, react-vite-developer | no task or code proposes TanStack Router, TanStack Query or Zustand | done (`41709a0`) | not yet verified |
| PROC-R7 | process (known gaps, 2026-12-15) | Wrong project names: Cadence, ADR-003, Pacta E2E reference banner | 5 skills, 2 e2e-playwright references | no artifact names Cadence, Pacta or ADR-003 as this repo's | done (`41709a0`) | not yet verified |
| PROC-R8 | process (known gaps, 2026-12-15) | Backend skill: this repo's stack table before the generic sections | software-engineer-backend | no backend task proposes Express, NestJS or Prisma | done (`41709a0`) | not yet verified |
| PROC-R9 | process (known gaps, 2026-12-15) | Fix `agent: software-engineer-frontend` (no such skill) | value-chains v1.1 dev-plan, ai-engineer | every `agent:` names an existing skill | done (`535e00f`) | worked: every `agent:` in `docs/features/*/*/dev-plan.md` names a skill in `.claude/skills/` (2026-12-15) |
| PROC-R10 | process (known gaps, 2026-12-15) | Remove the unused `rust-backend-engineer` skill | `.claude/skills/` | no feature needs it back | done (`dc0cc33`) | not yet verified |
| PROC-R11 | process (known gaps, 2026-12-15) | Move per-feature notes out of CLAUDE.md into `docs/overview/code-map/` (text unchanged), leave an index | CLAUDE.md, docs/overview/code-map/ | agents read the code-map section before changing an area; no convention is missed for lack of it | done (`5646be4`) | not yet verified |
| PROC-R12 | process (known gaps, 2026-12-15) | Remove duplicate and foreign knowledge notes | `.claude/knowledges/` | no skill points at a removed note | done (`dc0cc33`) | worked: no skill, rule or `CLAUDE.md` names a removed note (grep, 2026-12-15) |
| PROC-R13 | process (owner request, 2026-12-15) | shadcn/ui before hand-written UI: installed component, then `shadcn add`, then compose, then own code with a stated reason | `.claude/rules/web-ui.md`, react-vite-developer, solution-planner, CLAUDE.md | every hand-written UI component of a feature has a comment naming the shadcn parts considered; the owner finds none that shadcn covers | done (`ce05bd3`) | not yet verified |
