# Retrospectives: actions across features

One row per proposed action from every feature's `retrospective.md` (template:
`.claude/knowledges/retrospective.md`). Read it at the start of a retrospective: an action that comes back in a
second feature means the first fix did not reach the cause.

Status: `pending` (owner has not answered), `accepted`, `done` (applied, sha), `rejected` (reason).

| Id | Feature | Action (short) | Target | Status |
|---|---|---|---|---|
| AI-R1 | ai-providers v1.0 | Shared surfaces row in the design's Capacity section | solution-planner | pending |
| AI-R2 | ai-providers v1.0 | Automate-tests task owns the feature gate | solution-planner, test-gate.md | pending |
| AI-R3 | ai-providers v1.0 | Undecided behaviour goes to the owner as R-x before automating | software-tester-design | pending |
| AI-R4 | ai-providers v1.0 | Repeat new E2E specs on 4 workers; wall-clock checks in quiet passes | software-tester-automation | pending |
| AI-R5 | ai-providers v1.0 | Pre-commit lint and typecheck | scripts/git-hooks, package.json | done (`9913ace`) |
| AI-R6 | ai-providers v1.0 | test:quick repeats selected specs and changed test files to find races early | test-quick.mjs, test-gate.md | done (`e7572b1`) |
| AI-R7 | ai-providers v1.0 | Gate script warns or refuses on battery / lid sleep | gate script, test-gate.md | pending |

## Recurring themes

Filled when a theme shows up in two or more features (for example measured contrast, 360 px
overflow, thin wall-clock margins), with the features and the cause-level fix proposed.
