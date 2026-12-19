# Test gate — green after each task, human review per feature

Loaded every session. Applies to every development task (a `dev-plan.md` task, a fix, a refactor,
any change to `apps/`, `packages/`, `db/` or `scripts/`). Docs-only or `.claude/`-only changes
skip it. Every development skill follows this flow; it overrides a skill's own workflow where they
differ.

## The flow

1. **Start without a baseline run.** Check you are on `main` with a clean tree, then start the
   task. The full suite is **not** run before a task (owner decision, 2026-11-30); the feature
   gate below is what proves `main` is green.
2. **Develop** the task (TDD per the skill and `dev-plan.md`).
3. **Task gate.** When the task is done, run steps 1-6 of the full suite (everything but the
   full E2E run), then `pnpm test:quick` for the E2E specs the change selects (owner decision,
   2026-12-13: the full E2E run per task took too long; it runs once per feature, at step 5).
   Run the whole suite with `pnpm test:e2e` instead of `test:quick` when:
   - `test:quick` prints `shared code changed: run the full gate before review`;
   - the task changes a final spec (`FINAL_SPECS`): also run it alone with
     `pnpm test:e2e <spec> --no-deps`;
   - the task is a one-off fix or refactor outside a dev plan (it is reviewed on its own, so its
     gate is the full suite);
   - the task is the plan's automate-tests task (the last one): it owns the feature gate of step 5,
     so its gate is the full suite with `final`, and it does not move to `review` until that is
     green on `HEAD`, unrelated failures included (retrospective action AI-R2).
   A task that adds a screen, table or card also adds its states to the a11y walker (`STATES` in
   `e2e/lib/states.ts`) and a `quick-map.json` entry that selects its `*-a11y` spec, so `test:quick`
   runs axe in that task and its failures are fixed there, not found at the automate-tests task. (OV-R2)
   Everything run must pass, including tests the task did not touch (a failure that was already
   there is fixed too, since no baseline caught it). How to fix a failure:
   - Find the root cause; fix the product or the test, whichever is wrong. Never skip, delete,
     `.only`/`.skip`, loosen an assertion or add `it.fails` just to get green.
   - A flaky test counts as failing: fix the flakiness, don't re-run until it passes.
   - Before running any other Playwright command, copy the failed specs' `e2e/.output/results/<spec>/`
     folders (trace, screenshot, `error-context.md`) out of the way: every Playwright run empties that
     folder, and TC-E-701's cause was found only because one trace survived. Read the trace first; a
     reproduction that passes alone proves load, not the cause. (ADS-R2)
   - Environment problems (Docker down, port taken, missing Playwright browser) are fixed in the
     environment, not in the code.
   - A failure unrelated to the task is committed on its own (`fix(...)` / `test(...)`).
   - Then re-run the whole task gate; a green subset of it is not a green gate.
4. **Move on, review per feature.** Commit (per `git.md`), record the task's gate result (say
   which E2E specs ran, or `full`), and move
   the task to `review` (never to `done`; only the owner approves). Don't stop: carry on with the
   next task. A task in `review` counts as finished for `depends_on`.
5. **Feature gate and review.** When every task of the `dev-plan.md` is in `review`, run the full
   suite (all 7 steps, the whole E2E run with `final`) on `HEAD`. The automate-tests task has run
   it as its own gate (step 3); run it again only if anything was committed since. This is the first full E2E run
   of the feature, so a regression from an earlier task can show up here: find the task that
   caused it (`git bisect` works, the commits are small), fix it in its own commit
   (`fix(...)` / `test(...)`), and run the full suite again. When it is all green, post the
   feature gate report below and stop until the owner answers. A task outside a dev plan (a
   one-off fix or refactor) is reviewed on its own, the same way.
   Before posting, update `docs/overview/performance-baseline.md` with the timing figures this
   feature measured (figure, size, date, test id), new patterns or design-limit findings, and fixed
   findings (owner decision, 2026-12-14: each design starts from the current system's limits).
   Then write the feature's `retrospective.md` from `.claude/knowledges/retrospective.md` (the
   tasks' `friction:` lines, the feature's commits, the test report) and add its actions to
   `docs/overview/retrospectives.md` (owner decision, 2026-12-14). Agents only propose actions; the
   owner accepts or rejects each one, and accepted actions are applied in their own commits by the
   `process-improver` skill, which also reviews the whole process after every third feature.
   These three files are the only commits allowed after the green run without running it again
   (they change no code); the report names the sha the suite ran on.

**Blockers stop the flow at once**, whatever step you are on: a failure that needs a product
decision or whose cause you can't find, a conflict with the requirements, missing information or
credentials, or an environment problem you can't fix. Mark the task `blocked` with a
`blocked_reason`, tell the owner what you tried, and wait.

Known findings pinned with `it.fails` / `test.fail` (listed in a test report) are expected and
pass the suite; leave them unless the task is about that finding.

## Quick check while developing

During step 2, `pnpm test:quick [ref]` (default `main`) runs only the Vitest files related to the
changed files and the E2E specs they select, on the `parallel` and `serial` projects. It is a fast
first tier: it never runs `final`, `test:supabase`, lint, typecheck or build, and when it prints
`shared code changed: run the full gate before review` it has not covered everything. At the end
of a task it is the E2E part of the task gate (step 3); the full suite below is still required
before any review. It is also a race finder (retrospective action AI-R6, owner decision 2026-12-14): the
selected E2E specs run with `--repeat-each=3` and the changed Vitest files run twice more on their own, so a
test that passes only sometimes fails here instead of in the full gate; `TEST_QUICK_REPEAT=1` turns the repeat
off, another positive integer changes the count. What it selects, its exit codes, the
E2E projects and `E2E_WORKERS` are in `CLAUDE.md` ("Commands" and "Tests and the Investhesis gate").

## Never beside an E2E run

Never run the unit suites (`pnpm test`, `pnpm test:report:unit`, a package's `vitest`) or `pnpm test:quick` while
an E2E run (`pnpm test:e2e`, test:quick's own E2E step, any `playwright test`) is active on the machine, and never
start an E2E run beside them. Its four browser workers, their servers and the shared Postgres made the Vitest suites
5-8x slower (2026-12-04): form tests hit the 5 s timeout, `findBy` gave up on the skeleton, wall-clock checks broke.
That is an environment problem, not flakiness to fix in the tests. Every Playwright run holds
`e2e/.output/e2e-run.lock` (written in `e2e/global-setup.ts`, removed at its end or on Ctrl+C; a lock whose PID is gone
or is not Playwright counts as stale), and test:quick, `pnpm test` and `pnpm test:report:unit` refuse to start with
exit code 3 while it is held. Wait for the run to finish; delete the file only when no E2E run is going.

## Keep the machine awake

A Mac that sleeps mid-run loses the run (30-50 min on 2026-12-14; retrospective action AI-R7). Every Playwright run and
`scripts/gate-timing.mjs` hold a `caffeinate` assertion for as long as they last (`scripts/lib/power.ts`), so the
machine does not idle to sleep. On battery they, `pnpm test` and `pnpm test:report:unit` also print a warning: closing the lid on battery sleeps whatever is
held. They warn too when Low Power Mode is on: it slows the CPU several times over, so the run crawls and the
wall-clock specs of `final` miss their budgets; turn it off before a gate run. Plug in the charger or keep the lid open; a run lost to sleep is an environment problem, so run it again.

## The full suite (Investhesis gate)

Run from the repo root, in this order (stop at the first failing step, fix, restart the list). A script or
loop that runs the steps checks each exit code and stops at the first failure (`set -e` around `bash -c` did
not stop it), and a Supabase stack that is half up (`db:start` fails with a container name conflict) is
stopped with `pnpm db:stop` and started again before any test result is believed (CASH-R2):

| # | Command | Needs |
|---|---|---|
| 1 | `pnpm db:start && pnpm db:reset` | Docker |
| 2 | `pnpm test:supabase` | local Supabase |
| 3 | `pnpm lint` | |
| 4 | `pnpm typecheck` | |
| 5 | `pnpm test` (domain, API and web Vitest) | local Supabase |
| 6 | `pnpm build` | |
| 7 | `pnpm test:e2e` (Playwright) | Playwright chromium (`pnpm exec playwright install chromium`) |

New suites join this table in the task that adds them.

## Rule: no approval request without a green full suite

Before posting **any** request for approval (the feature review, a one-off task's review, or
`review now`):

1. The tree is clean and every change is committed; note the `HEAD` sha.
2. All 7 steps above ran **on that sha, in this run** (an earlier task's result does not count)
   and every one passed: 0 failures, 0 skipped steps. Only the known `it.fails` / `test.fail`
   findings listed in a test report may fail.
3. Nothing was committed after the run. If anything was (a fix, a docs tweak), run the whole
   suite again.
4. The report quotes the real numbers from that run.

If any step fails and can't be fixed, or can't run at all (Docker down, browser missing), do
**not** send an approval request: send a blocker instead (`🚧 BLOCKED`, what failed, what was
tried). A blocker never asks for approval, so it may arrive with a red suite.

## Gate report (posted with the feature review request)

```
⏸ HUMAN REVIEW REQUIRED — <feature> v<plan version> (T-001 … T-00N)

Per task: T-XXX <title> — <commits> — task gate green at <sha>, e2e <specs run, or full> (unrelated failures fixed: <what + sha, or none>)
Full suite on HEAD <sha> (clean tree, run at <time>): ALL GREEN
  db:start+reset ✅  test:supabase <pass>/<total>  lint ✅  typecheck ✅
  vitest  domain <pass>/<total>  api <pass>/<total>  web <pass>/<total>
  build ✅  e2e <pass>/<total>
  expected failures (it.fails / test.fail): <ids or none>

What changed: <summary per task>
Retrospective (docs/features/<feature>/v<version>/retrospective.md):
  1. <most important lesson>  2. <decision wanted>  3. <risk carried forward>
  actions: <FEAT>-R1 … <FEAT>-Rn, pending your decision
Please check: acceptance criteria, code, security, docs.
Reply "approve" (all tasks), "approve T-XXX" or "reject T-XXX: <notes>",
and "accept <FEAT>-Rn" / "reject <FEAT>-Rn: <reason>" for the retrospective actions.
```

Report real numbers from the runs. If a step could not run, the gate is not green: say which and
why, and treat it as a blocker instead of sending it to review as passed.
