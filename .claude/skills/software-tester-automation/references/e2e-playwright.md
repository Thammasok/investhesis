# E2E tests with Playwright (Investhesis)

How the E2E suite of this repo is built and how to add to it. Written from `e2e/` on 2026-12-15. The
commands, ports and gate rules are in `CLAUDE.md` ("Tests and the Investhesis gate") and
`.claude/rules/test-gate.md`; a feature's test ids, helpers and pinned findings are in
`docs/overview/code-map/tests.md`. If this file disagrees with them or with the code in `e2e/`, they
are right: fix this file in the same commit.

## When a case is an E2E case

The suite is slow (about 28 minutes for 2,000 tests on 4 workers, 2026-12-15, against a target of 30;
every test added costs about 2.7 worker-seconds), so most cases stay in Vitest. Put a case here only
when it needs a real browser or the real stack:

- a journey through real sign-in, the real API and the real database;
- real layout: scrolling, pinned columns, 360 px overflow, focus order, measured contrast, axe;
- what leaves the browser: requests, storage, downloads, the clipboard;
- wall-clock timing in a real browser.

Logic, validation, a component's states and an API's status codes belong in the domain, API and web
Vitest suites.

## Layout

```
e2e/
  playwright.config.ts   three projects, workers, the two server pairs
  global-setup.ts        run lock, power guard, waits for the servers, warms up Vite
  <prefix>-<area>.spec.ts
  lib/
    kit.ts               users, sessions, sign-in helpers (re-exports scripts/lib/stack.ts)
    sl.ts                apiAs, newUser, us/th stock builders, toast, h1, settled (re-exports kit.ts)
    <prefix>.ts          one feature's seeds and locators (fs.ts, sr.ts, vcm.ts, ...)
    states.ts            the screen states the a11y and responsive walkers visit
    state-tests.ts       stateTests(): one test per state and variant
    projects.ts          FINAL_SPECS, the @serial tag, E2E_WORKERS
    quiet.ts             waitForQuietMachine, bestOf for timing specs
    axe.ts, contrast.ts  accessibility helpers
    *.test.ts            pure tests of these helpers (Vitest, `pnpm test:e2e-lib`)
  quick-map.json         app path prefix -> spec globs, read by `pnpm test:quick`
  .output/               reports, traces, server logs (git-ignored)
```

A spec file is named `<feature prefix>-<area>.spec.ts` (`sl-` stock lists, `hc-` holdings, `sr-` stock
relations, and so on) and is flat in `e2e/`. Common areas: the flows, `-keyboard`, `-a11y`,
`-responsive`, `-privacy`, `-thai`, `-perf`. There are no page objects: a feature's helper file exports
seed functions and locator functions.

## Running

```bash
pnpm test:e2e                      # everything (starts local Supabase and both server pairs)
pnpm test:e2e sr-entries           # one file
pnpm test:e2e -g "TC-E-1503"       # one test
pnpm test:e2e vc-perf --no-deps    # one final spec alone
pnpm test:e2e sr-entries --repeat-each=5   # a new spec, before its task goes to review
pnpm test:quick                    # the specs the current change selects, repeated 3 times
```

Never beside the unit suites or another E2E run: the run holds `e2e/.output/e2e-run.lock`. On a
failure read `e2e/.output/results/<test>/error-context.md` first (it has the page's accessibility tree),
then the trace. A machine on battery or in Low Power Mode prints a warning at the start; believe it.

## The shape of a test

```ts
import { expect, test } from '@playwright/test'
import { openFs, seedFsA, starOf } from './lib/fs.ts'

test.describe('favorite stars', () => {
  test('TC-E-1770: a press fills the star at once and it stays after a reload', async ({ page }) => {
    const { user, api, stocks } = await seedFsA()          // a fresh user, seeded through the real API
    await openFs(page, user)                               // signed in without the sign-in form
    await starOf(page, 'AAPL').click()
    await expect(starOf(page, 'AAPL')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(async () => (await api.getStock(stocks.AAPL.id))['favorite']).toBe(true)
    await page.reload()
    await expect(starOf(page, 'AAPL')).toHaveAttribute('aria-pressed', 'true')
  })
})
```

- **The title starts with the `TC-` id** from the feature's `test-cases.md`; the report scripts match on
  it. A case pinned to a known finding carries the finding id (`TC-E-2682 [F-FIN-1] ...`) and is
  declared with `test.fail`; remove the `test.fail` when the finding is fixed.
- **Every test makes its own user.** `newUser(prefix)` or `makeUser(prefix)` creates a confirmed
  `@example.test` user through the Admin API (sign-up is closed, the web has no sign-up form). Never
  share a user between tests, and never count rows across the database: other workers write at the
  same time, so every count is scoped to the test's own user.
- **Seed and read back through the real API.** `apiAs(user)` signs in from node and gives typed calls
  (`api.stock(...)`, `api.call(method, path, body)`). Assert what was saved by reading it back, with
  `expect.poll` when the save is still in flight.
- **Sign in without the form.** `openSignedIn(page, user, path)` stores a session before the app's
  scripts run and opens `path`. Use the form (`signInUI`) only in the auth specs.
- **A feature gets a helper file.** Seeds are named datasets (`seedFsA`), locators are functions of
  `page` (`starOf(page, 'AAPL')`). Put a helper in `e2e/lib/<prefix>.ts` once two specs need it.
- **Locators by role and accessible name**, in English (`locale: 'en-US'`). Scope sidebar queries to
  `page.getByRole('navigation', { name: 'Main' })`: the breadcrumb page also has `role="link"`. A
  `data-` attribute is used only where there is no role to ask for (`[data-sonner-toast]`,
  `[data-relations-section]`).
- **A failing server answer** is made with `page.route(...)` and `route.fulfill({ status: 500,
  contentType: 'application/problem+json', ... })`, then `route.continue()` for the retry.

## The three projects

| Project | Which tests | How they run |
|---|---|---|
| `parallel` | every test not in the two below | spread per test over `E2E_WORKERS` (default 4) |
| `serial` | tests tagged `@serial` | one worker, beside `parallel` |
| `final` | the files in `FINAL_SPECS` (`e2e/lib/projects.ts`) | one worker, after both; skipped when either failed |

**`@serial`.** The mock-mode pair (web :5273, API :3100, `MOCK_API_ORIGIN`, `E2E_MOCK_WEB_PORT`) serves
one fixed user, so any test that reaches it is tagged:

```ts
test('TC-E-422: mock-mode smoke: ...', { tag: '@serial' }, async ({ page }) => { ... })
```

`e2e/lib/serial-scan.test.ts` fails the unit suite when such a test is untagged.

**`final`.** A spec with a wall-clock assertion goes in `FINAL_SPECS` from the start, so it does not
measure the other workers' load. It waits for a quiet CPU in a `beforeAll` (`waitForQuietMachine`),
measures a median or p95 over several repeats, and may use `bestOf` for up to three rounds. It logs
its figures (`console.log('TC-E-126 ...')`); they go into `docs/overview/performance-baseline.md` at the
feature gate. `e2e/lib/quiet.test.ts` fails when a final timing spec does not wait. Never raise a budget
to get green: a missed budget on a quiet machine is a finding.

## Screen-state walkers (a11y and responsive)

The axe, contrast and 360 px checks visit every state of a feature's screens through
`stateTests({ id, title, states, seed, enter, check, variants?, fails? })`, which declares one test
per state and variant (`TC-E-124: ... — <state> (<variant>)`). To cover a new screen state, add an
entry to the feature's list in `e2e/lib/states.ts` (names are unique). The seed is shared by the states
of one worker, so mark a state `fresh: true` when entering it writes data. `fails(state, variant)`
pins only the states a known finding breaks. `E2E_AUDIT=1 pnpm test:e2e audit-states` finds states
that write without being marked.

## Waiting

`retries: 0`: a test that passes only sometimes is a failing test. Wait for the real signal.

- No `waitForTimeout` as a guess. The few uses in the suite wait for a fixed product time (a 5 s Undo
  toast, a colour transition) and say so in a comment.
- After a menu or picker closes, wait for its content to leave the page before typing or pressing a
  key: focus returns to the trigger only when the content unmounts.
- A toggle ignores a press on the pressed button: wait for the other button to be pressed before
  clicking back.
- Wait for the specific busy block, not any `aria-busy` element (the page skeleton is one).
- Before a full page load, wait for a save in flight to land (`expect.poll` on the API), or the load
  cancels it.
- `settled(page)` (`networkidle`) after opening a page keeps a late Vite reload from wiping typed input.

## Adding a spec

1. The case is in the feature's `test-cases.md` with a `TC-E-` id.
2. Write `e2e/<prefix>-<area>.spec.ts`; put shared seeds and locators in `e2e/lib/<prefix>.ts`.
3. A wall-clock spec: add the file to `FINAL_SPECS`. A mock-pair test: tag it `@serial`.
4. A new feature folder: add its path prefix and spec globs to `e2e/quick-map.json`.
5. Run it with `--repeat-each=5` on the default workers. One failure in the repeats is a race: fix the
   wait.
6. Add the ids, files and helpers to the feature's section of `docs/overview/code-map/tests.md`, and to
   its report script (`scripts/<feature>-report.mjs`).
