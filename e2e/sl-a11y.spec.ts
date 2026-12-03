import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { measureContrast } from './lib/contrast.ts'
import { newUser } from './lib/sl.ts'
import { enter, seedForScreens, STATES, type Ctx } from './lib/states.ts'
import { stateTests } from './lib/state-tests.ts'

const SCHEMES = ['light', 'dark'] as const
type Scheme = (typeof SCHEMES)[number]

/** The app has no theme switch yet: dark tokens apply through the `.dark` class, so set it with the media preference. */
async function applyScheme(page: Page, scheme: Scheme) {
  await page.emulateMedia({ colorScheme: scheme })
  await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), scheme === 'dark')
  await page.waitForTimeout(350) // transitions settle before colours are measured
  expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(scheme === 'dark')
}

const stateNamed = (name: string) => STATES.find((s) => s.name === name)!

/** The data every state reads: once per worker, plus once per test of a state that writes (`fresh`). */
const seedScreens = async (): Promise<Ctx> => ({ ...(await seedForScreens()), empty: await newUser('e2e-sl-empty') })

/**
 * Findings F-2 (light) and F-3 (dark): the delete confirm buttons are the one place axe reports a
 * contrast failure, so they are pinned below and left out of the general scan. Anything else fails it.
 */
const isDeleteConfirm = (html: string) => html.includes('data-slot="alert-dialog-action"')

test.describe('axe on every screen and state', () => {
  stateTests({
    id: 'TC-E-124',
    title: 'no axe violations on a stock-lists screen or state',
    states: STATES,
    variants: SCHEMES,
    seed: seedScreens,
    enter: async (page, state, ctx, scheme) => {
      // The Add stock and import dialogs scroll inside; axe cannot decide contrast for text clipped by that
      // scroll area, so those states are taken in a viewport tall enough to show the whole dialog.
      await page.setViewportSize(/^(stock-new-|import-step)/.test(state.name) ? { width: 1280, height: 2600 } : { width: 1280, height: 720 })
      await enter(page, state, ctx)
      await applyScheme(page, scheme as Scheme)
    },
    check: async (page, state) => {
      const findings: string[] = []
      const unresolved: string[] = []
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
      for (const v of result.violations) {
        const nodes = v.nodes.filter((n) => !(v.id === 'color-contrast' && isDeleteConfirm(n.html)))
        if (nodes.length > 0) findings.push(`${state.name}: ${v.id} (${nodes.length}): ${nodes[0]?.target.join(' ')} ${JSON.stringify(nodes[0]?.any[0]?.data ?? {})}`)
      }
      // A contrast result axe could not decide must not hide a tinted control. Behind a dialog scrim axe cannot
      // decide for the page, so for overlay states only the overlay itself is checked (and must be decided).
      const overlay = /dialog|popover|^stock-new-|^import-step/.test(state.name)
      const undecided = overlay
        ? (await new AxeBuilder({ page }).withTags(['wcag2aa']).include('[data-slot="alert-dialog-content"], [data-slot="dialog-content"], [data-slot="popover-content"]').analyze()).incomplete
        : result.incomplete
      for (const v of undecided.filter((i) => i.id === 'color-contrast')) {
        for (const n of v.nodes) unresolved.push(`${state.name}: ${n.target.join(' ')}`)
      }

      expect(findings).toEqual([])
      expect(unresolved).toEqual([])
    },
  })

  // Findings F-2 (light) and F-3 (dark); the matching TC-E-125 cases hold the measured ratios.
  // F-3 is fixed for the resting and focused buttons by the dark theme tokens (their pins are gone); only
  // the hover state is still pinned, in TC-E-125 below. F-2 is pinned on each delete dialog in light mode.
  for (const scheme of SCHEMES) {
    stateTests({
      id: `TC-E-124 [${scheme === 'light' ? 'F-2' : 'F-3'}]`,
      title: `the delete confirm button has no axe contrast violation in ${scheme} mode`,
      states: ['stock-delete-dialog', 'list-delete-dialog'].map(stateNamed),
      seed: seedScreens,
      fails: () => scheme === 'light',
      enter: async (page, state, ctx) => {
        await enter(page, state, ctx)
        await applyScheme(page, scheme)
      },
      check: async (page, state) => {
        const violations: string[] = []
        const result = await new AxeBuilder({ page }).withTags(['wcag2aa']).include('[data-slot="alert-dialog-content"]').analyze()
        violations.push(...result.violations.map((v) => `${state.name}: ${v.id}`))

        expect(violations).toEqual([])
      },
    })
  }
})

type Probe = {
  label: string
  state: string
  find: (page: Page) => Locator
  /** Extra steps before measuring: hover, focus. */
  act?: (page: Page, target: Locator) => Promise<void>
  /** Expected-failure finding and the ratio measured when it was pinned, per theme. */
  known?: Partial<Record<Scheme, string>>
}

const dialogDelete = (page: Page) => page.getByRole('alertdialog').getByRole('button', { name: 'Delete' })
const hover = async (_page: Page, target: Locator) => target.hover()
const focusVisible = async (page: Page, target: Locator) => {
  await page.mouse.move(0, 0)
  for (let i = 0; i < 5 && !(await target.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
}

const PROBES: Probe[] = [
  { label: 'delete-stock confirm button (rest)', state: 'stock-delete-dialog', find: dialogDelete, known: { light: 'F-2: 1.25:1' } },
  { label: 'delete-stock confirm button (hover)', state: 'stock-delete-dialog', find: dialogDelete, act: hover, known: { dark: 'F-3: 3.55:1' } },
  {
    label: 'delete-stock confirm button (focus-visible)',
    state: 'stock-delete-dialog',
    find: dialogDelete,
    act: focusVisible,
    known: { light: 'F-2: 1.25:1' },
  },
  { label: 'delete-list confirm button (rest)', state: 'list-delete-dialog', find: dialogDelete, known: { light: 'F-2: 1.25:1' } },
  { label: 'delete-list confirm button (hover)', state: 'list-delete-dialog', find: dialogDelete, act: hover, known: { dark: 'F-3: 3.55:1' } },
  {
    label: 'delete-list confirm button (focus-visible)',
    state: 'list-delete-dialog',
    find: dialogDelete,
    act: focusVisible,
    known: { light: 'F-2: 1.25:1' },
  },
  {
    label: 'destructive menu item (highlighted)',
    state: 'stock-detail-default-badge',
    find: (page) => page.getByRole('menuitem', { name: 'Delete' }),
    act: async (page) => {
      await page.getByRole('button', { name: 'More actions' }).focus()
      await page.keyboard.press('Enter')
      await page.getByRole('menuitem', { name: 'Delete' }).focus()
    },
    known: { light: 'F-4: 4.28:1' },
  },
  { label: 'error status badge in a preview row', state: 'import-step2-all-statuses', find: (p) => p.locator('tbody [data-slot="badge"]', { hasText: 'Error' }).first() },
  { label: 'error count badge in the preview', state: 'import-step2-all-statuses', find: (p) => p.locator('[data-slot="badge"]', { hasText: /^1 error$/ }) },
  { label: 'error row text on its tint', state: 'import-step2-all-statuses', find: (p) => p.locator('tbody tr', { hasText: 'BAD' }).locator('td').nth(1) },
  { label: 'error row detail on its tint', state: 'import-step2-all-statuses', find: (p) => p.locator('tbody tr', { hasText: 'BAD' }).locator('td').last().locator('li').first() },
  { label: 'destructive Alert text (duplicate stock)', state: 'stock-new-409-alert', find: (p) => p.getByRole('alert') },
  { label: 'destructive Alert text (file error)', state: 'import-step1-file-error', find: (p) => p.getByRole('alert').locator('[data-slot="alert-description"]') },
  { label: 'field error text on a card', state: 'stock-new-field-errors', find: (p) => p.locator('#stock-ticker-error') },
  { label: 'muted-foreground hint on a card (import limits)', state: 'import-step1-clean', find: (p) => p.locator('#import-limits') },
  { label: 'muted-foreground hint on a card (index membership)', state: 'stock-new-clean', find: (p) => p.getByText('Choose a market to see its indexes.') },
]

test.describe('measured contrast of tinted destructive controls', () => {
  let ctx: Ctx
  test.beforeAll(async () => {
    ctx = await seedScreens()
  })

  for (const probe of PROBES) {
    for (const scheme of SCHEMES) {
      const known = probe.known?.[scheme]
      const run = known ? test.fail : test
      const tag = known ? ` [${known.split(':')[0]}]` : ''
      const note = known ? ` (measured ${known.split(': ')[1]})` : ''
      run(`TC-E-125${tag}: ${probe.label} is at least 4.5:1 in ${scheme} mode${note}`, async ({ page }) => {
        // Arrange
        await enter(page, stateNamed(probe.state), ctx)
        await applyScheme(page, scheme)
        const target = probe.find(page).first()

        // Act
        await probe.act?.(page, target)
        await expect(target).toBeVisible()
        await page.waitForTimeout(350)
        const measured = await measureContrast(target)
        console.log(`TC-E-125 ${scheme} ${probe.label}: ${measured.ratio}:1 (${measured.fg} on ${measured.bg}) "${measured.text}"`)

        // Assert
        expect(measured.ratio).toBeGreaterThanOrEqual(4.5)
      })
    }
  }
})
