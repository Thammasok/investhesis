# E2E tests with Playwright (Investhesis)

The E2E suite of this repo is described once, in
`.claude/skills/software-tester-automation/references/e2e-playwright.md`: layout, the shape of a
test, the three projects (`parallel`, `serial`, `final`), the screen-state walkers and the waiting
rules. Read that file before writing or changing a spec.

What a web developer needs most often:

- Run the specs your change selects with `pnpm test:quick`; one file with `pnpm test:e2e <name>`.
  Never beside the unit suites (`.claude/rules/test-gate.md`).
- Specs find elements by role and accessible name in English. When you rename a label, an
  `aria-label` or a heading, search `e2e/` for the old text.
- A new screen state (a dialog, an empty or error state) is added to the feature's list in
  `e2e/lib/states.ts`, so the axe, contrast and 360 px walkers visit it.
- A new feature folder under `apps/web/src/features/` gets an entry in `e2e/quick-map.json`.
- A lazy chunk reached only with data on screen is imported once in `e2e/global-setup.ts`
  (`warmUpVite`), so Vite's dependency re-optimisation cannot reload a page under a test.
