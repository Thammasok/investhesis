import { test as base, type Page } from '@playwright/test'

/**
 * One Playwright test per screen state (and per variant, such as light and dark), instead of one test that loops over
 * every state (test-speed design.md §Components, ADR-003). A failing state then names itself, and the states spread
 * over the workers.
 *
 * The seeded data is a worker-scoped fixture: `seed()` runs once per worker and every state of that worker reads it.
 * A state that writes data is marked `fresh: true` and gets its own `seed()` in a test-scoped fixture, so what it
 * writes is never seen by another test. Every test records the user it ran as in a `seed-user` annotation, so a run
 * can show that a fresh state's user differs from its worker's (test-cases.md TC-E-1211).
 */

export type PlannedState<S> = {
  /** `<state>` or `<state> (<variant>)`: the part of the title after the dash. */
  label: string
  state: S
  variant: string | undefined
  fresh: boolean
}

/** Every state × variant in list order (variants in their order within each state). Pure. */
export function planStateTests<S extends { name: string; fresh?: boolean }>(states: readonly S[], variants: readonly string[] | undefined): PlannedState<S>[] {
  refuseDuplicates('state', states.map((s) => s.name))
  const list = variants && variants.length > 0 ? variants : [undefined]
  refuseDuplicates('variant', list.map(String))
  const bracket = list.length > 1
  return states.flatMap((state) =>
    list.map((variant) => ({
      label: bracket ? `${state.name} (${variant})` : state.name,
      state,
      variant,
      fresh: state.fresh === true,
    })),
  )
}

/** `<id>: <title> — <label>`: the TC id first, so the report scripts match the test to its case. */
export const stateTestTitle = (id: string, title: string, planned: { label: string }) => `${id}: ${title} — ${planned.label}`

function refuseDuplicates(kind: string, names: string[]) {
  const seen = new Set<string>()
  for (const name of names) {
    if (seen.has(name)) throw new Error(`stateTests: the ${kind} name '${name}' is used twice; every test title must be unique`)
    seen.add(name)
  }
}

export type StateTestsOptions<S extends { name: string; fresh?: boolean }, C> = {
  /** The TC id every generated test carries, for example `TC-E-415`. */
  id: string
  title: string
  states: readonly S[]
  /** Builds the data the states read. Once per worker, plus once per test of a `fresh` state. */
  seed: () => Promise<C>
  /** The user id the seed signs in as, for the `seed-user` annotation. Defaults to `ctx.user.id`. */
  userOf?: (ctx: C) => string
  /** Puts the page in the state. */
  enter: (page: Page, state: S, ctx: C, variant: string | undefined) => Promise<void>
  /** The checks, run on the page once it is in the state. */
  check: (page: Page, state: S, ctx: C, variant: string | undefined) => Promise<void>
  variants?: readonly string[]
  /**
   * The states (and variants) a known finding makes fail: those tests are declared with `test.fail`, so the pin sits on
   * exactly the states it concerns and every other state must pass on its own. The finding id belongs in `id`.
   */
  fails?: (state: S, variant: string | undefined) => boolean
}

const defaultUser = (ctx: unknown) => {
  const id = (ctx as { user?: { id?: unknown } }).user?.id
  if (typeof id !== 'string') throw new Error('stateTests: the seed has no user.id; pass userOf')
  return id
}

/** Declares one test per state × variant in the current file or describe block. */
export function stateTests<S extends { name: string; fresh?: boolean }, C>(options: StateTestsOptions<S, C>) {
  const { id, title, states, seed, enter, check, variants, fails } = options
  const userOf = options.userOf ?? defaultUser
  const plan = planStateTests(states, variants)

  // Playwright reads a fixture's dependencies from its first parameter, which must be an object pattern, even an empty one.
  /* oxlint-disable no-empty-pattern */
  const test = base.extend<{ freshSeed: C }, { workerSeed: C }>({
    workerSeed: [async ({}, use) => use(await seed()), { scope: 'worker' }],
    freshSeed: async ({}, use) => use(await seed()),
  })
  /* oxlint-enable no-empty-pattern */

  const run = async (page: Page, entry: PlannedState<S>, ctx: C) => {
    test.info().annotations.push({ type: 'seed-user', description: `${entry.fresh ? 'fresh' : 'worker'} ${userOf(ctx)}` })
    await enter(page, entry.state, ctx, entry.variant)
    await check(page, entry.state, ctx, entry.variant)
  }

  for (const entry of plan) {
    const name = stateTestTitle(id, title, entry)
    const declare = fails?.(entry.state, entry.variant) ? test.fail : test
    // A test asks only for the fixture it reads, so a fresh state does not seed the worker and the reverse.
    if (entry.fresh) declare(name, async ({ page, freshSeed }) => run(page, entry, freshSeed))
    else declare(name, async ({ page, workerSeed }) => run(page, entry, workerSeed))
  }
}
